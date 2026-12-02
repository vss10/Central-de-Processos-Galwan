// Integração: aplicações vinculadas às etapas de um processo (o que se grava, o que cada pessoa vê
// no fluxo e onde a aplicação é usada), num banco SQLite temporário criado pelas migrações.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { EtapaEntrada, ProcessoEntrada, Visibilidade } from "@/lib/tipos";

const pasta = mkdtempSync(path.join(tmpdir(), "central-aplicacoes-etapas-"));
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
  salvarProcesso: typeof import("@/lib/acoes/processos").salvarProcesso;
  carregarProcesso: typeof import("@/lib/processos").carregarProcesso;
  listarAplicacoes: typeof import("@/lib/aplicacoes").listarAplicacoes;
};
let m: Modulos;
const setores: Record<string, { id: string; nome: string }> = {};
const gente: Record<string, Pessoa> = {};
const apps: Record<string, string> = {};

const tarefa = (chave: string, aplicacoes: string[], extra: Partial<EtapaEntrada> = {}): EtapaEntrada => ({
  chave,
  tipo: "TAREFA",
  titulo: `Etapa ${chave}`,
  descricao: "",
  responsavel: "",
  prazo: "",
  ferramentas: "",
  aplicacoes,
  setorId: null,
  subprocessoId: null,
  galhoChave: null,
  galhos: [],
  ...extra,
});

const processo = (etapas: EtapaEntrada[], extra: Partial<ProcessoEntrada> = {}): ProcessoEntrada => ({
  processoId: null,
  versaoBase: null,
  setorId: null,
  visibilidade: "PUBLICO",
  titulo: "Conciliação bancária",
  resumo: "",
  tags: [],
  objetivo: "",
  gatilho: "",
  resultado: "",
  instrucoes: "",
  mudancas: "",
  aplicacoes: [],
  etapas,
  anexos: [],
  ...extra,
});

async function salvar(quem: Pessoa, entrada: ProcessoEntrada) {
  atual = quem;
  const r = await m.salvarProcesso(entrada);
  if (!r.ok) throw new Error(r.erro);
  return r.id;
}

// Aplicações da etapa `titulo` na versão vigente, como `quem` as vê.
async function noFluxo(quem: Pessoa, processoId: string, titulo: string) {
  const dados = await m.carregarProcesso(quem, processoId);
  if (!dados || dados.proibido) throw new Error("processo não abriu");
  return dados.etapas.find((e) => e.titulo === titulo)?.aplicacoes;
}

const vinculadas = async (processoId: string, titulo: string) => {
  const p = await m.db.processo.findUniqueOrThrow({ where: { id: processoId } });
  const etapa = await m.db.etapa.findFirstOrThrow({
    where: { titulo, versao: { processoId, numero: p.versaoAtual } },
    include: { aplicacoes: { include: { aplicacao: { select: { nome: true } } } } },
  });
  return etapa.aplicacoes.map((x) => x.aplicacao.nome).sort();
};

beforeAll(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
  m = {
    db: (await import("@/lib/db")).db,
    salvarProcesso: (await import("@/lib/acoes/processos")).salvarProcesso,
    carregarProcesso: (await import("@/lib/processos")).carregarProcesso,
    listarAplicacoes: (await import("@/lib/aplicacoes")).listarAplicacoes,
  };
  for (const [sigla, nome] of [["FIN", "Financeiro"], ["OBR", "Obra"], ["TI", "TI"]]) {
    setores[sigla] = await m.db.setor.create({ data: { nome, slug: sigla.toLowerCase(), sigla, cor: "#4a6fa5" } });
  }
  const pessoa = async (chave: string, nome: string, papel: string, setor: string) => {
    const u = await m.db.usuario.create({ data: { nome, email: `${chave}@teste`, senhaHash: "x", papel, setorId: setores[setor].id } });
    gente[chave] = { id: u.id, nome, papel, setorId: u.setorId, setor: { nome: setores[setor].nome } };
  };
  await pessoa("gestorFIN", "Fábio", "GESTOR", "FIN");
  await pessoa("membroOBR", "Olga", "MEMBRO", "OBR");
  // Os nomes começam por letras em ordem: a etapa lista as aplicações por nome.
  const aplicacao = async (chave: string, nome: string, visibilidade: Visibilidade) => {
    const a = await m.db.aplicacao.create({
      data: {
        nome,
        url: `https://${chave}.galwan.com.br`,
        visibilidade,
        usadaPor: { create: [{ setorId: setores.FIN.id }] },
        mantidaPorId: setores.TI.id,
        criadoPorId: gente.gestorFIN.id,
      },
    });
    apps[chave] = a.id;
  };
  await aplicacao("publica", "A Pública", "PUBLICO");
  await aplicacao("restrita", "B Restrita", "SETOR");
  await aplicacao("oculta", "C Oculta", "OCULTO");
}, 60_000);

afterAll(async () => {
  await m?.db.$disconnect();
  rmSync(pasta, { recursive: true, force: true });
});

describe("aplicações nas etapas", () => {
  it("grava só as que existem e só em tarefas", async () => {
    const decisao = tarefa("d", [apps.publica], {
      tipo: "DECISAO",
      titulo: "Tem extrato?",
      galhos: [
        { chave: "sim", titulo: "Sim", descricao: "" },
        { chave: "nao", titulo: "Não", descricao: "" },
      ],
    });
    const id = await salvar(gente.gestorFIN, processo([tarefa("e1", [apps.publica, apps.restrita, apps.oculta, "nao-existe", apps.publica]), decisao]));
    expect(await vinculadas(id, "Etapa e1")).toEqual(["A Pública", "B Restrita", "C Oculta"]);
    expect(await vinculadas(id, "Tem extrato?")).toEqual([]);
  });

  it("no fluxo, cada um vê o que pode: a oculta some e a restrita vem sem o link", async () => {
    const id = await salvar(gente.gestorFIN, processo([tarefa("e1", [apps.publica, apps.restrita, apps.oculta])]));
    expect(await noFluxo(gente.gestorFIN, id, "Etapa e1")).toEqual([
      { id: apps.publica, nome: "A Pública", url: "https://publica.galwan.com.br" },
      { id: apps.restrita, nome: "B Restrita", url: "https://restrita.galwan.com.br" },
      { id: apps.oculta, nome: "C Oculta", url: "https://oculta.galwan.com.br" },
    ]);
    expect(await noFluxo(gente.membroOBR, id, "Etapa e1")).toEqual([
      { id: apps.publica, nome: "A Pública", url: "https://publica.galwan.com.br" },
      { id: apps.restrita, nome: "B Restrita", url: null },
    ]);
  });

  it("quem não sabe da oculta não a vincula", async () => {
    const id = await salvar(gente.membroOBR, processo([tarefa("e1", [apps.oculta, apps.publica])]));
    expect(await vinculadas(id, "Etapa e1")).toEqual(["A Pública"]);
  });

  it("nova versão feita por quem não vê a oculta: ela continua na etapa, o resto segue o que foi salvo", async () => {
    const id = await salvar(gente.gestorFIN, processo([tarefa("e1", [apps.publica, apps.restrita, apps.oculta])]));
    // A Olga, da Obra, passa a ser a responsável: edita o processo público sem ver a aplicação oculta.
    await m.db.processo.update({ where: { id }, data: { responsavelId: gente.membroOBR.id } });
    const etapa = await m.db.etapa.findFirstOrThrow({ where: { titulo: "Etapa e1", versao: { processoId: id } } });
    await salvar(
      gente.membroOBR,
      processo([tarefa(etapa.id, [apps.publica], { titulo: "Etapa e1" })], { processoId: id, versaoBase: 1, mudancas: "Tirei a B" }),
    );
    expect(await vinculadas(id, "Etapa e1")).toEqual(["A Pública", "C Oculta"]);
  });
});

describe("onde a aplicação é usada", () => {
  it("lista os processos ativos cuja versão vigente usa a aplicação", async () => {
    await m.db.etapaAplicacao.deleteMany();
    const usa = await salvar(gente.gestorFIN, processo([tarefa("e1", [apps.publica, apps.restrita])], { titulo: "Fechamento do mês" }));
    const usadaEm = async (chave: string) =>
      (await m.listarAplicacoes(gente.gestorFIN)).find((a) => a.id === apps[chave])?.usadaEm.map((p) => p.titulo);
    expect(await usadaEm("publica")).toEqual(["Fechamento do mês"]);

    // Na v2 a etapa deixa de usar a restrita: a v1 vira histórico e não conta mais.
    const etapa = await m.db.etapa.findFirstOrThrow({ where: { versao: { processoId: usa } } });
    await salvar(
      gente.gestorFIN,
      processo([tarefa(etapa.id, [apps.publica], { titulo: "Etapa e1" })], { processoId: usa, versaoBase: 1, mudancas: "Sem a B" }),
    );
    expect(await usadaEm("restrita")).toEqual([]);

    await m.db.processo.update({ where: { id: usa }, data: { arquivado: true } });
    expect(await usadaEm("publica")).toEqual([]);
  });
});

describe("aplicação do processo inteiro", () => {
  const doProcesso = async (processoId: string) => {
    const p = await m.db.processo.findUniqueOrThrow({ where: { id: processoId } });
    const v = await m.db.versao.findFirstOrThrow({
      where: { processoId, numero: p.versaoAtual },
      include: { aplicacoes: { include: { aplicacao: { select: { nome: true } } } } },
    });
    return v.aplicacoes.map((x) => x.aplicacao.nome).sort();
  };
  const vistas = async (quem: Pessoa, processoId: string) => {
    const dados = await m.carregarProcesso(quem, processoId);
    if (!dados || dados.proibido) throw new Error("processo não abriu");
    return dados.aplicacoesDoProcesso;
  };

  it("grava só as que existem; cada um vê o que pode; o cartão diz onde é usada", async () => {
    const id = await salvar(
      gente.gestorFIN,
      processo([tarefa("e1", [])], { titulo: "Atendimento no sistema", aplicacoes: [apps.publica, apps.restrita, apps.oculta, "nao-existe"] }),
    );
    expect(await doProcesso(id)).toEqual(["A Pública", "B Restrita", "C Oculta"]);
    expect(await vistas(gente.membroOBR, id)).toEqual([
      { id: apps.publica, nome: "A Pública", url: "https://publica.galwan.com.br" },
      { id: apps.restrita, nome: "B Restrita", url: null },
    ]);
    const usadaEm = (await m.listarAplicacoes(gente.gestorFIN)).find((a) => a.id === apps.restrita)?.usadaEm.map((p) => p.titulo);
    expect(usadaEm).toContain("Atendimento no sistema");
  });

  it("nova versão feita por quem não vê a oculta: ela continua no processo", async () => {
    const id = await salvar(gente.gestorFIN, processo([tarefa("e1", [])], { aplicacoes: [apps.publica, apps.oculta] }));
    await m.db.processo.update({ where: { id }, data: { responsavelId: gente.membroOBR.id } });
    const etapa = await m.db.etapa.findFirstOrThrow({ where: { versao: { processoId: id } } });
    await salvar(
      gente.membroOBR,
      processo([tarefa(etapa.id, [], { titulo: "Etapa e1" })], { processoId: id, versaoBase: 1, mudancas: "Tirei a A", aplicacoes: [] }),
    );
    expect(await doProcesso(id)).toEqual(["C Oculta"]);
  });
});
