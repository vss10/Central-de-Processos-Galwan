// Integração: aplicações dos setores (cadastro, link só para quem vê e pedidos de acesso), num banco
// SQLite temporário criado do zero pelas migrações.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { AplicacaoEntrada, Visibilidade } from "@/lib/tipos";

const pasta = mkdtempSync(path.join(tmpdir(), "central-aplicacoes-"));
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
  salvarAplicacao: typeof import("@/lib/acoes/aplicacoes").salvarAplicacao;
  removerAplicacao: typeof import("@/lib/acoes/aplicacoes").removerAplicacao;
  pedirAcessoAplicacao: typeof import("@/lib/acoes/pedidos").pedirAcessoAplicacao;
  responderPedidoAplicacao: typeof import("@/lib/acoes/pedidos").responderPedidoAplicacao;
  listarAplicacoes: typeof import("@/lib/aplicacoes").listarAplicacoes;
  pedidosPendentes: typeof import("@/lib/pedidos").pedidosPendentes;
};
let m: Modulos;
const setores: Record<string, { id: string; nome: string }> = {};
const gente: Record<string, Pessoa> = {};
let n = 0;

const entrada = (setor: string, visibilidade: Visibilidade, extra: Partial<AplicacaoEntrada> = {}): AplicacaoEntrada => ({
  aplicacaoId: null,
  setorId: setores[setor].id,
  nome: `Aplicação ${++n}`,
  descricao: "Para que serve e quem usa",
  url: `https://app${n}.galwan.com.br`,
  visibilidade,
  setoresIds: [],
  ...extra,
});

// Cadastra como o gestor do setor e devolve o id.
async function cadastrar(setor: string, visibilidade: Visibilidade, extra: Partial<AplicacaoEntrada> = {}) {
  const antes = atual;
  atual = gente[`gestor${setor}`];
  const r = await m.salvarAplicacao(entrada(setor, visibilidade, extra));
  atual = antes;
  if (!r.ok) throw new Error(r.erro);
  return r.id;
}

const vista = async (u: Pessoa, id: string) => (await m.listarAplicacoes(u)).find((a) => a.id === id);

beforeAll(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
  m = {
    db: (await import("@/lib/db")).db,
    salvarAplicacao: (await import("@/lib/acoes/aplicacoes")).salvarAplicacao,
    removerAplicacao: (await import("@/lib/acoes/aplicacoes")).removerAplicacao,
    pedirAcessoAplicacao: (await import("@/lib/acoes/pedidos")).pedirAcessoAplicacao,
    responderPedidoAplicacao: (await import("@/lib/acoes/pedidos")).responderPedidoAplicacao,
    listarAplicacoes: (await import("@/lib/aplicacoes")).listarAplicacoes,
    pedidosPendentes: (await import("@/lib/pedidos")).pedidosPendentes,
  };
  for (const [sigla, nome] of [["FIN", "Financeiro"], ["SUP", "Suprimentos"], ["OBR", "Obra"]]) {
    setores[sigla] = await m.db.setor.create({ data: { nome, slug: sigla.toLowerCase(), sigla, cor: "#4a6fa5" } });
  }
  const pessoa = async (chave: string, nome: string, papel: string, setor: string) => {
    const u = await m.db.usuario.create({ data: { nome, email: `${chave}@teste`, senhaHash: "x", papel, setorId: setores[setor].id } });
    gente[chave] = { id: u.id, nome, papel, setorId: u.setorId, setor: { nome: setores[setor].nome } };
  };
  await pessoa("gestorFIN", "Fábio", "GESTOR", "FIN");
  await pessoa("membroFIN", "Flora", "MEMBRO", "FIN");
  await pessoa("gestorSUP", "Sara", "GESTOR", "SUP");
  await pessoa("ana", "Ana", "MEMBRO", "SUP");
  await pessoa("bia", "Bia", "MEMBRO", "SUP");
  await pessoa("gestorOBR", "Otto", "GESTOR", "OBR");
  await pessoa("admin", "Adm", "ADMIN", "OBR");
}, 60_000);

afterAll(async () => {
  await m?.db.$disconnect();
  rmSync(pasta, { recursive: true, force: true });
});

describe("cadastro de aplicações", () => {
  it("o gestor do setor cadastra, com o acesso e os setores escolhidos", async () => {
    atual = gente.gestorFIN;
    const r = await m.salvarAplicacao(entrada("FIN", "OCULTO", { setoresIds: [setores.SUP.id, setores.FIN.id, "nao-existe"] }));
    if (!r.ok) throw new Error(r.erro);
    const a = await m.db.aplicacao.findUniqueOrThrow({ where: { id: r.id }, include: { compartilhamentos: true } });
    expect(a).toMatchObject({ visibilidade: "OCULTO", setorId: setores.FIN.id, criadoPorId: gente.gestorFIN.id });
    // O próprio setor dono e o setor que não existe ficam de fora.
    expect(a.compartilhamentos.map((c) => c.setorId)).toEqual([setores.SUP.id]);
    expect(await m.db.evento.count({ where: { tipo: "APLICACAO_CRIADA", usuarioId: gente.gestorFIN.id } })).toBeGreaterThan(0);
  });

  it("membro do setor e gestor de outro setor não cadastram; o administrador cadastra em qualquer setor", async () => {
    const erro = { ok: false, erro: expect.stringContaining("administrador e o gestor do setor") };
    atual = gente.membroFIN;
    expect(await m.salvarAplicacao(entrada("FIN", "SETOR"))).toEqual(erro);
    atual = gente.gestorSUP;
    expect(await m.salvarAplicacao(entrada("FIN", "SETOR"))).toEqual(erro);
    atual = gente.admin;
    expect((await m.salvarAplicacao(entrada("FIN", "SETOR"))).ok).toBe(true);
  });

  it("recusa link que não é http nem https", async () => {
    atual = gente.gestorFIN;
    for (const url of ["javascript:alert(1)", "ftp://arquivos", "www.sem-protocolo.com"]) {
      expect(await m.salvarAplicacao(entrada("FIN", "SETOR", { url }))).toEqual({ ok: false, erro: expect.stringContaining("http") });
    }
  });

  it("editar não troca o setor dono; abrir para toda a Galwan tira os setores escolhidos", async () => {
    const id = await cadastrar("FIN", "SETOR", { setoresIds: [setores.SUP.id] });
    atual = gente.gestorFIN;
    const r = await m.salvarAplicacao(entrada("FIN", "PUBLICO", { aplicacaoId: id, setorId: setores.OBR.id, nome: "Nome novo", setoresIds: [setores.SUP.id] }));
    expect(r.ok).toBe(true);
    const a = await m.db.aplicacao.findUniqueOrThrow({ where: { id }, include: { compartilhamentos: true } });
    expect(a).toMatchObject({ setorId: setores.FIN.id, nome: "Nome novo", visibilidade: "PUBLICO" });
    expect(a.compartilhamentos).toEqual([]);
  });

  it("só quem cuida remove", async () => {
    const id = await cadastrar("FIN", "SETOR");
    atual = gente.membroFIN;
    expect((await m.removerAplicacao(id)).ok).toBe(false);
    atual = gente.gestorFIN;
    expect(await m.removerAplicacao(id)).toEqual({ ok: true });
    expect(await m.db.aplicacao.findUnique({ where: { id } })).toBeNull();
  });
});

describe("o link só chega a quem vê", () => {
  it("só o setor: os outros veem nome e descrição, sem o link; o setor dono recebe o link", async () => {
    const id = await cadastrar("FIN", "SETOR");
    expect(await vista(gente.ana, id)).toMatchObject({ restrita: true, url: null, descricao: "Para que serve e quem usa", editavel: false });
    expect(await vista(gente.membroFIN, id)).toMatchObject({ restrita: false, url: expect.stringMatching(/^https:/), editavel: false });
    expect(await vista(gente.gestorFIN, id)).toMatchObject({ editavel: true });
  });

  it("oculta: os outros nem sabem; o setor escolhido abre", async () => {
    const id = await cadastrar("FIN", "OCULTO", { setoresIds: [setores.SUP.id] });
    expect(await vista(gente.gestorOBR, id)).toBeUndefined();
    expect(await vista(gente.ana, id)).toMatchObject({ restrita: false, url: expect.stringMatching(/^https:/) });
  });

  it("toda a Galwan: todos abrem", async () => {
    const id = await cadastrar("FIN", "PUBLICO");
    expect(await vista(gente.gestorOBR, id)).toMatchObject({ restrita: false, url: expect.stringMatching(/^https:/) });
  });

  it("quem não cuida não recebe a lista de setores com quem ela foi compartilhada", async () => {
    const id = await cadastrar("FIN", "SETOR", { setoresIds: [setores.OBR.id] });
    expect((await vista(gente.membroFIN, id))?.compartilhadoCom).toEqual([]);
    expect((await vista(gente.gestorFIN, id))?.compartilhadoCom).toEqual([setores.OBR.id]);
  });
});

describe("pedidos de acesso a aplicações", () => {
  it("o primeiro pedido do setor é registrado; o colega só fica sabendo dele", async () => {
    const id = await cadastrar("FIN", "SETOR");
    atual = gente.ana;
    expect(await m.pedirAcessoAplicacao(id)).toEqual({ ok: true, mensagem: expect.stringContaining("gestor do setor Financeiro") });
    atual = gente.bia;
    expect(await m.pedirAcessoAplicacao(id)).toEqual({ ok: true, mensagem: expect.stringContaining("Ana já pediu acesso para o setor Suprimentos") });
    expect((await vista(gente.bia, id))?.jaPedido).toContain("Ana já pediu");
    expect(await m.db.pedidoAplicacao.count({ where: { aplicacaoId: id } })).toBe(1);
  });

  it("oculta responde como inexistente; quem já abre não pede", async () => {
    const oculta = await cadastrar("FIN", "OCULTO");
    atual = gente.ana;
    expect(await m.pedirAcessoAplicacao(oculta)).toEqual({ ok: false, erro: "Aplicação não encontrada." });
    const aberta = await cadastrar("FIN", "SETOR");
    atual = gente.membroFIN;
    expect(await m.pedirAcessoAplicacao(aberta)).toEqual({ ok: false, erro: "Você já tem acesso a esta aplicação." });
  });

  it("o pedido aparece para o gestor do setor dono e o administrador, e só eles respondem", async () => {
    const id = await cadastrar("FIN", "SETOR");
    atual = gente.ana;
    await m.pedirAcessoAplicacao(id);
    const pedido = await m.db.pedidoAplicacao.findFirstOrThrow({ where: { aplicacaoId: id } });

    const ids = async (u: Pessoa) => (await m.pedidosPendentes(u)).filter((x) => x.tipo === "APLICACAO").map((x) => x.id);
    expect(await ids(gente.gestorFIN)).toContain(pedido.id);
    expect(await ids(gente.admin)).toContain(pedido.id);
    expect(await ids(gente.membroFIN)).not.toContain(pedido.id);
    expect(await ids(gente.gestorOBR)).not.toContain(pedido.id);

    atual = gente.membroFIN;
    expect(await m.responderPedidoAplicacao(pedido.id, true)).toEqual({ ok: false, erro: "Você não pode liberar o acesso desta aplicação." });
  });

  it("liberar mostra o link ao setor inteiro de quem pediu e tira o pedido da lista", async () => {
    const id = await cadastrar("FIN", "SETOR");
    atual = gente.ana;
    await m.pedirAcessoAplicacao(id);
    const pedido = await m.db.pedidoAplicacao.findFirstOrThrow({ where: { aplicacaoId: id } });

    atual = gente.gestorFIN;
    expect(await m.responderPedidoAplicacao(pedido.id, true)).toEqual({ ok: true });
    expect(await vista(gente.bia, id)).toMatchObject({ restrita: false, url: expect.stringMatching(/^https:/) });
    expect((await m.pedidosPendentes(gente.gestorFIN)).map((x) => x.id)).not.toContain(pedido.id);
    expect(await m.responderPedidoAplicacao(pedido.id, true)).toEqual({ ok: false, erro: "Este pedido já foi respondido." });
    const evento = await m.db.evento.findFirstOrThrow({ where: { tipo: "APLICACAO_ACESSO" }, orderBy: { criadoEm: "desc" } });
    expect(evento.descricao).toContain("para o setor Suprimentos, a pedido de Ana");
  });

  it("recusar não libera, e o setor pode pedir de novo", async () => {
    const id = await cadastrar("FIN", "SETOR");
    atual = gente.gestorOBR;
    await m.pedirAcessoAplicacao(id);
    const pedido = await m.db.pedidoAplicacao.findFirstOrThrow({ where: { aplicacaoId: id } });
    atual = gente.gestorFIN;
    expect(await m.responderPedidoAplicacao(pedido.id, false)).toEqual({ ok: true });
    expect(await vista(gente.gestorOBR, id)).toMatchObject({ restrita: true, url: null });
    atual = gente.gestorOBR;
    expect(await m.pedirAcessoAplicacao(id)).toEqual({ ok: true, mensagem: expect.stringContaining("Pedido enviado") });
  });
});
