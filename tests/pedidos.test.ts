// Integração: pedidos de acesso e processos com cadeado, num banco SQLite temporário criado do zero
// pelas migrações.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const pasta = mkdtempSync(path.join(tmpdir(), "central-pedidos-"));
process.env.DATABASE_URL = `file:${path.join(pasta, "teste.db").replace(/\\/g, "/")}`;

type Pessoa = { id: string; nome: string; papel: string; setorId: string; setor: { nome: string } };
let atual: Pessoa | null = null;
vi.mock("@/lib/auth", () => ({
  exigirUsuario: async () => atual,
  exigirAdmin: async () => atual,
  getUsuarioAtual: async () => atual,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

type Modulos = {
  db: typeof import("@/lib/db").db;
  pedirAcesso: typeof import("@/lib/acoes/pedidos").pedirAcesso;
  responderPedido: typeof import("@/lib/acoes/pedidos").responderPedido;
  pedidosPendentes: typeof import("@/lib/pedidos").pedidosPendentes;
  listarProcessos: typeof import("@/lib/processos").listarProcessos;
  carregarProcesso: typeof import("@/lib/processos").carregarProcesso;
  podeVer: typeof import("@/lib/permissoes").podeVer;
};
let m: Modulos;
const setores: Record<string, { id: string; nome: string }> = {};
const gente: Record<string, Pessoa> = {};
let n = 0;

async function processo(setor: string, visibilidade: string, responsavel: Pessoa) {
  n++;
  return m.db.processo.create({
    data: {
      codigo: `${setor}-${String(n).padStart(3, "0")}`,
      titulo: `Processo ${n}`,
      resumo: "Resumo do processo",
      tags: "contrato,assinatura",
      visibilidade,
      setorId: setores[setor].id,
      responsavelId: responsavel.id,
    },
  });
}

const comAcesso = (processoId: string) =>
  m.db.processo.findUniqueOrThrow({ where: { id: processoId }, include: { compartilhamentos: { select: { setorId: true } } } });

beforeAll(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
  m = {
    db: (await import("@/lib/db")).db,
    pedirAcesso: (await import("@/lib/acoes/pedidos")).pedirAcesso,
    responderPedido: (await import("@/lib/acoes/pedidos")).responderPedido,
    pedidosPendentes: (await import("@/lib/pedidos")).pedidosPendentes,
    listarProcessos: (await import("@/lib/processos")).listarProcessos,
    carregarProcesso: (await import("@/lib/processos")).carregarProcesso,
    podeVer: (await import("@/lib/permissoes")).podeVer,
  };
  for (const [sigla, nome] of [["JUR", "Jurídico"], ["FIN", "Financeiro"], ["OBR", "Obra"]]) {
    setores[sigla] = await m.db.setor.create({ data: { nome, slug: sigla.toLowerCase(), sigla, cor: "#4a6fa5" } });
  }
  const pessoa = async (chave: string, nome: string, papel: string, setor: string) => {
    const u = await m.db.usuario.create({ data: { nome, email: `${chave}@teste`, senhaHash: "x", papel, setorId: setores[setor].id } });
    gente[chave] = { id: u.id, nome, papel, setorId: u.setorId, setor: { nome: setores[setor].nome } };
  };
  await pessoa("gestorJur", "Gil", "GESTOR", "JUR");
  await pessoa("respJur", "Rui", "MEMBRO", "JUR");
  await pessoa("membroJur", "Mia", "MEMBRO", "JUR");
  await pessoa("ana", "Ana", "MEMBRO", "FIN");
  await pessoa("bia", "Bia", "MEMBRO", "FIN");
  await pessoa("gestorObr", "Gus", "GESTOR", "OBR");
  await pessoa("membroObr", "Otto", "MEMBRO", "OBR");
}, 60_000);

afterAll(async () => {
  await m?.db.$disconnect();
  rmSync(pasta, { recursive: true, force: true });
});

describe("pedir acesso", () => {
  it("o primeiro pedido do setor é registrado; o segundo só fica sabendo do primeiro", async () => {
    const p = await processo("JUR", "SETOR", gente.respJur);
    atual = gente.ana;
    const primeiro = await m.pedirAcesso(p.id);
    expect(primeiro).toEqual({ ok: true, mensagem: expect.stringContaining("Pedido enviado") });

    atual = gente.bia;
    const segundo = await m.pedirAcesso(p.id);
    expect(segundo).toEqual({ ok: true, mensagem: expect.stringContaining("Ana já pediu acesso para o setor Financeiro") });

    expect(await m.db.pedidoAcesso.count({ where: { processoId: p.id } })).toBe(1);
    expect(await m.db.evento.count({ where: { processoId: p.id, tipo: "PEDIU_ACESSO" } })).toBe(1);
  });

  it("processo oculto responde como inexistente e não gera pedido", async () => {
    const p = await processo("JUR", "OCULTO", gente.respJur);
    atual = gente.ana;
    expect(await m.pedirAcesso(p.id)).toEqual({ ok: false, erro: "Processo não encontrado." });
    expect(await m.db.pedidoAcesso.count({ where: { processoId: p.id } })).toBe(0);
  });

  it("quem já vê não pede", async () => {
    const p = await processo("JUR", "SETOR", gente.respJur);
    atual = gente.membroJur;
    expect(await m.pedirAcesso(p.id)).toEqual({ ok: false, erro: "Você já tem acesso a este processo." });
  });
});

describe("responder pedido", () => {
  it("só o administrador, o responsável e o gestor do setor dono veem e respondem o pedido", async () => {
    const p = await processo("JUR", "SETOR", gente.respJur);
    atual = gente.ana;
    await m.pedirAcesso(p.id);
    const pedido = await m.db.pedidoAcesso.findFirstOrThrow({ where: { processoId: p.id } });

    const ids = async (u: Pessoa) => (await m.pedidosPendentes(u)).map((x) => x.id);
    expect(await ids(gente.gestorJur)).toContain(pedido.id);
    expect(await ids(gente.respJur)).toContain(pedido.id);
    expect(await ids(gente.membroJur)).not.toContain(pedido.id);
    expect(await ids(gente.gestorObr)).not.toContain(pedido.id);

    atual = gente.gestorObr;
    expect(await m.responderPedido(pedido.id, true)).toEqual({ ok: false, erro: "Você não pode liberar o acesso deste processo." });
    expect((await m.db.pedidoAcesso.findUniqueOrThrow({ where: { id: pedido.id } })).status).toBe("PENDENTE");
  });

  it("aprovar compartilha com o setor de quem pediu e tira o pedido da lista", async () => {
    const p = await processo("JUR", "SETOR", gente.respJur);
    atual = gente.ana;
    await m.pedirAcesso(p.id);
    const pedido = await m.db.pedidoAcesso.findFirstOrThrow({ where: { processoId: p.id } });

    atual = gente.gestorJur;
    expect(await m.responderPedido(pedido.id, true)).toEqual({ ok: true });
    expect(await m.db.pedidoAcesso.findUniqueOrThrow({ where: { id: pedido.id } })).toMatchObject({
      status: "APROVADO",
      respondidoPorId: gente.gestorJur.id,
    });
    // Liberado para o setor: quem não pediu, do mesmo setor, também passa a ver.
    expect(m.podeVer(gente.bia, await comAcesso(p.id))).toBe(true);
    expect((await m.pedidosPendentes(gente.gestorJur)).map((x) => x.id)).not.toContain(pedido.id);
    expect(await m.responderPedido(pedido.id, true)).toEqual({ ok: false, erro: "Este pedido já foi respondido." });
    const evento = await m.db.evento.findFirstOrThrow({ where: { processoId: p.id, tipo: "ACESSO" } });
    expect(evento.descricao).toBe("liberou o acesso ao setor Financeiro, a pedido de Ana");
  });

  it("recusar não compartilha, e o setor pode pedir de novo", async () => {
    const p = await processo("JUR", "SETOR", gente.respJur);
    atual = gente.membroObr;
    await m.pedirAcesso(p.id);
    const pedido = await m.db.pedidoAcesso.findFirstOrThrow({ where: { processoId: p.id } });

    atual = gente.respJur;
    expect(await m.responderPedido(pedido.id, false)).toEqual({ ok: true });
    expect((await m.db.pedidoAcesso.findUniqueOrThrow({ where: { id: pedido.id } })).status).toBe("RECUSADO");
    expect(m.podeVer(gente.membroObr, await comAcesso(p.id))).toBe(false);

    atual = gente.membroObr;
    expect(await m.pedirAcesso(p.id)).toEqual({ ok: true, mensagem: expect.stringContaining("Pedido enviado") });
    expect(await m.db.pedidoAcesso.count({ where: { processoId: p.id, status: "PENDENTE" } })).toBe(1);
  });

  it("duas respostas ao mesmo tempo: uma vale, a outra é avisada", async () => {
    const p = await processo("JUR", "SETOR", gente.respJur);
    atual = gente.ana;
    await m.pedirAcesso(p.id);
    const pedido = await m.db.pedidoAcesso.findFirstOrThrow({ where: { processoId: p.id } });

    atual = gente.gestorJur;
    const respostas = await Promise.all([m.responderPedido(pedido.id, true), m.responderPedido(pedido.id, true)]);
    expect(respostas.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(await m.db.evento.count({ where: { processoId: p.id, tipo: "ACESSO" } })).toBe(1);
    expect(await m.db.compartilhamento.count({ where: { processoId: p.id } })).toBe(1);
  });
});

describe("processos com cadeado nas listas", () => {
  it("quem não vê recebe nome, código, setor e resumo; o oculto não aparece", async () => {
    const restrito = await processo("JUR", "SETOR", gente.respJur);
    const oculto = await processo("JUR", "OCULTO", gente.respJur);
    const aberto = await processo("JUR", "PUBLICO", gente.respJur);

    const lista = await m.listarProcessos(gente.membroObr, {}, { comRestritos: true });
    const porId = new Map(lista.map((p) => [p.id, p]));
    expect(porId.get(restrito.id)).toMatchObject({
      restrito: true,
      codigo: restrito.codigo,
      titulo: restrito.titulo,
      resumo: "Resumo do processo",
      tags: [],
      responsavel: { id: "", nome: "" },
      compartilhadoCom: [],
    });
    expect(porId.has(oculto.id)).toBe(false);
    expect(porId.get(aberto.id)).toMatchObject({ restrito: false, tags: ["contrato", "assinatura"] });

    const soOsVistos = (await m.listarProcessos(gente.membroObr)).map((p) => p.id);
    expect(soOsVistos).not.toContain(restrito.id);
    expect(soOsVistos).toContain(aberto.id);
  });

  it("a página do oculto responde como inexistente; a do restrito, bloqueada com o código e o resumo", async () => {
    const restrito = await processo("JUR", "SETOR", gente.respJur);
    const oculto = await processo("JUR", "OCULTO", gente.respJur);
    expect(await m.carregarProcesso(gente.membroObr, oculto.id)).toBeNull();
    expect(await m.carregarProcesso(gente.membroObr, restrito.id)).toMatchObject({
      proibido: true,
      processo: { id: restrito.id, codigo: restrito.codigo, titulo: restrito.titulo, resumo: "Resumo do processo" },
    });
  });
});
