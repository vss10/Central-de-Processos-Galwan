// Integração: o limite de tentativas de login num SQLite temporário, inclusive com requisições
// em paralelo, que era o jeito de passar do limite antes da contagem atômica.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const pasta = mkdtempSync(path.join(tmpdir(), "central-limite-"));
process.env.DATABASE_URL = `file:${path.join(pasta, "teste.db").replace(/\\/g, "/")}`;

type Modulos = { db: typeof import("@/lib/db").db; limite: typeof import("@/lib/limite-login") };
let m: Modulos;

beforeAll(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
  m = { db: (await import("@/lib/db")).db, limite: await import("@/lib/limite-login") };
}, 60_000);

beforeEach(async () => {
  await m.db.tentativaLogin.deleteMany();
});

afterAll(async () => {
  await m?.db.$disconnect();
  rmSync(pasta, { recursive: true, force: true });
});

const tentativa = (email: string, ip: string | null) => m.limite.registrarTentativaDeLogin(email, ip);
const contador = async (chave: string) => (await m.db.tentativaLogin.findUnique({ where: { chave } }))?.tentativas ?? 0;

describe("limite de tentativas de login", () => {
  it("20 tentativas em paralelo: todas contadas, só as 6 primeiras passam", async () => {
    const resultados = await Promise.all(Array.from({ length: 20 }, () => tentativa("ana@teste", "200.1.2.3")));
    expect(resultados.filter((bloqueado) => !bloqueado)).toHaveLength(6);
    expect(await contador("conta-ip:ana@teste|200.1.2.3")).toBe(20);
  });

  it("travar a conta de alguém de um IP só não impede a pessoa de entrar de outro", async () => {
    for (let i = 0; i < 10; i++) await tentativa("ana@teste", "200.1.2.3");
    expect(await tentativa("ana@teste", "200.1.2.3")).toBe(true);
    expect(await tentativa("ana@teste", "189.9.9.9")).toBe(false);
  });

  it("de muitos IPs, a conta trava ao passar de 50 tentativas", async () => {
    for (let i = 0; i < m.limite.LIMITES.conta; i++) await tentativa("ana@teste", `10.0.${Math.floor(i / 5)}.${i % 5}`);
    expect(await tentativa("ana@teste", "189.9.9.9")).toBe(true);
  });

  it("um IP que testa muitos e-mails trava ao passar de 30", async () => {
    for (let i = 0; i < m.limite.LIMITES.ip; i++) await tentativa(`pessoa${i}@teste`, "200.1.2.3");
    expect(await tentativa("outra@teste", "200.1.2.3")).toBe(true);
  });

  it("o login certo zera o e-mail e devolve a tentativa ao IP", async () => {
    for (let i = 0; i < 3; i++) await tentativa("ana@teste", "200.1.2.3");
    await m.limite.liberarLogin("ana@teste", "200.1.2.3");
    expect(await contador("conta-ip:ana@teste|200.1.2.3")).toBe(0);
    expect(await contador("conta:ana@teste")).toBe(0);
    expect(await contador("ip:200.1.2.3")).toBe(2);
  });

  it("a janela vencida recomeça do zero", async () => {
    for (let i = 0; i < 7; i++) await tentativa("ana@teste", "200.1.2.3");
    await m.db.tentativaLogin.updateMany({ data: { desde: new Date(Date.now() - m.limite.JANELA_MS - 1000) } });
    expect(await tentativa("ana@teste", "200.1.2.3")).toBe(false);
    expect(await contador("conta-ip:ana@teste|200.1.2.3")).toBe(1);
  });

  it("a troca de senha também tem limite por pessoa", async () => {
    const resultados = await Promise.all(Array.from({ length: 8 }, () => m.limite.registrarTentativaDeTroca("pessoa-1")));
    expect(resultados.filter((bloqueado) => !bloqueado)).toHaveLength(6);
    await m.limite.liberarTroca("pessoa-1");
    expect(await m.limite.registrarTentativaDeTroca("pessoa-1")).toBe(false);
  });
});
