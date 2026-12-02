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
  usadaPorIds: [setores[setor].id],
  mantidaPorId: setores[setor].id,
  observacaoManutencao: "",
  nome: `Aplicação ${++n}`,
  descricao: "Para que serve e quem usa",
  url: `https://app${n}.galwan.com.br`,
  visibilidade,
  setoresIds: [],
  ...extra,
});

// Cadastra como o gestor do setor (ou `quem`) e devolve o id.
async function cadastrar(setor: string, visibilidade: Visibilidade, extra: Partial<AplicacaoEntrada> = {}, quem?: Pessoa) {
  const antes = atual;
  atual = quem ?? gente[`gestor${setor}`];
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
  for (const [sigla, nome] of [["FIN", "Financeiro"], ["SUP", "Suprimentos"], ["OBR", "Obra"], ["TI", "TI"]]) {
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
  await pessoa("gestorTI", "Tito", "GESTOR", "TI");
  await pessoa("membroTI", "Téo", "MEMBRO", "TI");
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
    const a = await m.db.aplicacao.findUniqueOrThrow({ where: { id: r.id }, include: { compartilhamentos: true, usadaPor: true } });
    expect(a).toMatchObject({ visibilidade: "OCULTO", criadoPorId: gente.gestorFIN.id });
    expect(a.usadaPor.map((s) => s.setorId)).toEqual([setores.FIN.id]);
    // O próprio setor dono e o setor que não existe ficam de fora.
    expect(a.compartilhamentos.map((c) => c.setorId)).toEqual([setores.SUP.id]);
    expect(await m.db.evento.count({ where: { tipo: "APLICACAO_CRIADA", usuarioId: gente.gestorFIN.id } })).toBeGreaterThan(0);
  });

  it("membro não cadastra; gestor só com o próprio setor usando ou mantendo; o administrador em qualquer setor", async () => {
    atual = gente.membroFIN;
    expect(await m.salvarAplicacao(entrada("FIN", "SETOR"))).toEqual({ ok: false, erro: expect.stringContaining("gestores de setor cadastram") });
    atual = gente.gestorSUP;
    expect(await m.salvarAplicacao(entrada("FIN", "SETOR"))).toEqual({ ok: false, erro: expect.stringContaining("entre os que usam") });
    atual = gente.admin;
    expect((await m.salvarAplicacao(entrada("FIN", "SETOR"))).ok).toBe(true);
  });

  it("recusa link que não é http nem https", async () => {
    atual = gente.gestorFIN;
    for (const url of ["javascript:alert(1)", "ftp://arquivos", "www.sem-protocolo.com"]) {
      expect(await m.salvarAplicacao(entrada("FIN", "SETOR", { url }))).toEqual({ ok: false, erro: expect.stringContaining("http") });
    }
  });

  it("editar troca os setores que usam, se quem edita continua cuidando dela; toda a Galwan tira os setores escolhidos", async () => {
    const id = await cadastrar("FIN", "SETOR", { setoresIds: [setores.SUP.id] });
    atual = gente.gestorFIN;
    const longe = entrada("FIN", "SETOR", { aplicacaoId: id, usadaPorIds: [setores.OBR.id], mantidaPorId: setores.OBR.id });
    expect(await m.salvarAplicacao(longe)).toEqual({ ok: false, erro: expect.stringContaining("entre os que usam") });
    const r = await m.salvarAplicacao(
      entrada("FIN", "PUBLICO", { aplicacaoId: id, usadaPorIds: [setores.OBR.id], nome: "Nome novo", setoresIds: [setores.SUP.id] }),
    );
    expect(r.ok).toBe(true);
    const a = await m.db.aplicacao.findUniqueOrThrow({ where: { id }, include: { compartilhamentos: true, usadaPor: true } });
    expect(a).toMatchObject({ mantidaPorId: setores.FIN.id, nome: "Nome novo", visibilidade: "PUBLICO" });
    expect(a.usadaPor.map((s) => s.setorId)).toEqual([setores.OBR.id]);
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

describe("aplicação usada por um setor e mantida por outro", () => {
  const doTiParaFinanceiro = (extra: Partial<AplicacaoEntrada> = {}) =>
    cadastrar("FIN", "SETOR", { mantidaPorId: setores.TI.id, ...extra }, gente.gestorTI);

  it("o gestor do TI cadastra para o Financeiro; ela fica no Financeiro, mantida pelo TI", async () => {
    const id = await doTiParaFinanceiro();
    const salvo = await m.db.aplicacao.findUniqueOrThrow({ where: { id }, include: { usadaPor: true } });
    expect(salvo).toMatchObject({ mantidaPorId: setores.TI.id });
    expect(salvo.usadaPor.map((s) => s.setorId)).toEqual([setores.FIN.id]);
    expect(await vista(gente.membroFIN, id)).toMatchObject({
      usadaPor: [{ id: setores.FIN.id }],
      mantidaPor: { id: setores.TI.id },
      editavel: false,
    });
  });

  it("guarda a observação de quem mais mantém, sem espaços nas pontas, e todos a leem", async () => {
    const id = await doTiParaFinanceiro({ observacaoManutencao: "  Opus (empresa externa) " });
    expect(await vista(gente.ana, id)).toMatchObject({ observacaoManutencao: "Opus (empresa externa)", restrita: true });
    const { nome } = await m.db.aplicacao.findUniqueOrThrow({ where: { id } });
    const evento = await m.db.evento.findFirstOrThrow({ where: { tipo: "APLICACAO_CRIADA", descricao: { contains: `${nome},` } } });
    expect(evento.descricao).toContain("mantida pelo setor TI / Opus (empresa externa)");
    atual = gente.gestorTI;
    expect(await m.salvarAplicacao(entrada("FIN", "SETOR", { aplicacaoId: id, mantidaPorId: setores.TI.id, observacaoManutencao: "x".repeat(81) }))).toEqual({
      ok: false,
      erro: "A observação sobre quem mantém passa de 80 caracteres.",
    });
  });

  it("os gestores dos dois setores editam; o TI sempre abre, mesmo sem ser escolhido", async () => {
    const id = await doTiParaFinanceiro();
    expect(await vista(gente.gestorTI, id)).toMatchObject({ editavel: true, restrita: false });
    expect(await vista(gente.gestorFIN, id)).toMatchObject({ editavel: true, restrita: false });
    expect(await vista(gente.membroTI, id)).toMatchObject({ editavel: false, restrita: false, url: expect.stringMatching(/^https:/) });
    expect(await vista(gente.ana, id)).toMatchObject({ restrita: true, url: null });
  });

  it("oculta: o TI sabe dela; os outros setores, não", async () => {
    const id = await doTiParaFinanceiro({ visibilidade: "OCULTO" });
    expect(await vista(gente.membroTI, id)).toMatchObject({ restrita: false });
    expect(await vista(gente.ana, id)).toBeUndefined();
  });

  it("não guarda compartilhamento com o setor que já abre por manter a aplicação", async () => {
    const id = await doTiParaFinanceiro({ setoresIds: [setores.TI.id, setores.OBR.id] });
    const a = await m.db.aplicacao.findUniqueOrThrow({ where: { id }, include: { compartilhamentos: true } });
    expect(a.compartilhamentos.map((c) => c.setorId)).toEqual([setores.OBR.id]);
  });

  it("o pedido de acesso aparece também para o gestor do TI, que pode liberar", async () => {
    const id = await doTiParaFinanceiro();
    atual = gente.ana;
    await m.pedirAcessoAplicacao(id);
    const pedido = await m.db.pedidoAplicacao.findFirstOrThrow({ where: { aplicacaoId: id } });
    expect((await m.pedidosPendentes(gente.gestorTI)).map((x) => x.id)).toContain(pedido.id);
    expect((await m.pedidosPendentes(gente.membroTI)).map((x) => x.id)).not.toContain(pedido.id);
    atual = gente.gestorTI;
    expect(await m.responderPedidoAplicacao(pedido.id, true)).toEqual({ ok: true });
    expect(await vista(gente.bia, id)).toMatchObject({ restrita: false });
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

describe("aplicação usada por mais de um setor", () => {
  const deDois = () => cadastrar("FIN", "SETOR", { usadaPorIds: [setores.FIN.id, setores.SUP.id], mantidaPorId: setores.TI.id }, gente.gestorTI);

  it("grava os dois setores; os dois abrem, e os gestores dos dois editam", async () => {
    const id = await deDois();
    const salvo = await m.db.aplicacao.findUniqueOrThrow({ where: { id }, include: { usadaPor: true } });
    expect(salvo.usadaPor.map((s) => s.setorId).sort()).toEqual([setores.FIN.id, setores.SUP.id].sort());
    expect(await vista(gente.ana, id)).toMatchObject({ restrita: false, editavel: false, url: expect.stringMatching(/^https:/) });
    expect(await vista(gente.gestorSUP, id)).toMatchObject({ editavel: true });
    expect(await vista(gente.gestorFIN, id)).toMatchObject({ editavel: true });
    expect(await vista(gente.gestorOBR, id)).toMatchObject({ restrita: true, editavel: false, url: null });
    const evento = await m.db.evento.findFirstOrThrow({ where: { tipo: "APLICACAO_CRIADA", descricao: { contains: `${salvo.nome},` } } });
    expect(evento.descricao).toMatch(/usada por Financeiro e Suprimentos, mantida pelo setor TI$/);
  });

  it("recusa sem nenhum setor que usa", async () => {
    atual = gente.gestorTI;
    expect(await m.salvarAplicacao(entrada("FIN", "SETOR", { usadaPorIds: [], mantidaPorId: setores.TI.id }))).toEqual({
      ok: false,
      erro: "Escolha pelo menos um setor que usa a aplicação.",
    });
  });

  it("o pedido de acesso diz que vai para os gestores dos dois setores e aparece para os dois", async () => {
    const id = await deDois();
    atual = gente.gestorOBR;
    expect(await m.pedirAcessoAplicacao(id)).toEqual({
      ok: true,
      mensagem: "Pedido enviado. Ele aparece para os gestores dos setores Financeiro e Suprimentos na Central.",
    });
    const pedido = await m.db.pedidoAplicacao.findFirstOrThrow({ where: { aplicacaoId: id } });
    expect((await m.pedidosPendentes(gente.gestorSUP)).map((x) => x.id)).toContain(pedido.id);
    expect((await m.pedidosPendentes(gente.gestorFIN)).map((x) => x.id)).toContain(pedido.id);
  });
});
