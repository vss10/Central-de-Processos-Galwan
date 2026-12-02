// Revisão periódica e painel da documentação: o cálculo da situação e, num banco SQLite temporário
// criado pelas migrações, o que conta como revisão, quem pode revisar e o que cada pessoa vê.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prazoDaRevisao, situacaoDaRevisao, textoDoPrazo, vencimentoDaRevisao } from "@/lib/revisoes";
import { fraseDoEvento } from "@/lib/texto";
import type { EtapaEntrada, ProcessoEntrada } from "@/lib/tipos";

const pasta = mkdtempSync(path.join(tmpdir(), "central-revisoes-"));
process.env.DATABASE_URL = `file:${path.join(pasta, "teste.db").replace(/\\/g, "/")}`;

type Pessoa = { id: string; nome: string; papel: string; setorId: string; setor: { nome: string } };
let atual: Pessoa | null = null;
vi.mock("@/lib/auth", () => ({
  exigirUsuario: async () => atual,
  exigirAdmin: async () => atual,
  getUsuarioAtual: async () => atual,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const dia = (texto: string) => new Date(`${texto}T12:00:00`);

describe("quando vence e em que situação está", () => {
  it("vence no mesmo dia do mês; num mês mais curto, no último dia dele", () => {
    expect(vencimentoDaRevisao(dia("2026-03-15"), 12)).toEqual(dia("2027-03-15"));
    expect(vencimentoDaRevisao(dia("2026-01-31"), 1)).toEqual(dia("2026-02-28"));
    expect(vencimentoDaRevisao(dia("2027-08-31"), 6)).toEqual(dia("2028-02-29"));
    expect(vencimentoDaRevisao(dia("2026-05-10"), 7)).toEqual(dia("2026-12-10"));
    expect(vencimentoDaRevisao(dia("2026-05-10"), null)).toBeNull();
  });

  it("em dia, vence em até 30 dias, vencida e sem revisão periódica", () => {
    const hoje = dia("2026-12-02");
    expect(situacaoDaRevisao(dia("2026-06-02"), 12, hoje)).toBe("EM_DIA");
    expect(situacaoDaRevisao(dia("2025-12-20"), 12, hoje)).toBe("VENCE_LOGO");
    expect(situacaoDaRevisao(dia("2025-12-02"), 12, hoje)).toBe("VENCIDA");
    expect(situacaoDaRevisao(dia("2026-10-01"), 2, hoje)).toBe("VENCIDA");
    expect(situacaoDaRevisao(dia("2020-01-01"), null, hoje)).toBe("SEM_REVISAO");
  });

  it("diz o prazo em dias de calendário", () => {
    const hoje = dia("2026-12-02");
    expect(prazoDaRevisao(dia("2026-12-02"), hoje)).toBe("vence hoje");
    expect(prazoDaRevisao(dia("2026-12-03"), hoje)).toBe("vence amanhã");
    expect(prazoDaRevisao(dia("2026-12-12"), hoje)).toBe("vence em 10 dias");
    expect(prazoDaRevisao(dia("2026-12-01"), hoje)).toBe("venceu ontem");
    expect(prazoDaRevisao(dia("2026-11-20"), hoje)).toBe("venceu há 12 dias");
  });

  it("descreve o prazo e os eventos no registro", () => {
    expect(textoDoPrazo(1)).toBe("a cada mês");
    expect(textoDoPrazo(18)).toBe("a cada 18 meses");
    expect(textoDoPrazo(null)).toBe("sem revisão periódica");
    expect(fraseDoEvento("REVISOU", "confirmou que o processo continua igual")).toMatchObject({ verbo: "confirmou que", complemento: " continua igual" });
    expect(fraseDoEvento("PRAZO_REVISAO", "passou a pedir revisão a cada 7 meses")).toMatchObject({
      verbo: "passou a pedir revisão de",
      complemento: " a cada 7 meses",
    });
    expect(fraseDoEvento("PRAZO_REVISAO", "deixou de pedir revisão periódica")).toMatchObject({ verbo: "deixou de pedir revisão periódica de" });
  });
});

type Modulos = {
  db: typeof import("@/lib/db").db;
  salvarProcesso: typeof import("@/lib/acoes/processos").salvarProcesso;
  arquivarProcesso: typeof import("@/lib/acoes/processos").arquivarProcesso;
  confirmarRevisao: typeof import("@/lib/acoes/revisoes").confirmarRevisao;
  mudarPrazoRevisao: typeof import("@/lib/acoes/revisoes").mudarPrazoRevisao;
  painel: typeof import("@/lib/painel");
};
let m: Modulos;
const setores: Record<string, { id: string; nome: string }> = {};
const gente: Record<string, Pessoa> = {};

const tarefa = (chave: string, responsavel: string): EtapaEntrada => ({
  chave,
  tipo: "TAREFA",
  titulo: `Etapa ${chave}`,
  descricao: "",
  responsavel,
  prazo: "",
  ferramentas: "",
  aplicacoes: [],
  setorId: null,
  subprocessoId: null,
  galhoChave: null,
  galhos: [],
});

const entrada = (titulo: string, etapas: EtapaEntrada[], extra: Partial<ProcessoEntrada> = {}): ProcessoEntrada => ({
  processoId: null,
  versaoBase: null,
  setorId: null,
  visibilidade: "SETOR",
  titulo,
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

async function documentar(quem: Pessoa, titulo: string, etapas: EtapaEntrada[] = [tarefa("a", "Analista")]) {
  atual = quem;
  const r = await m.salvarProcesso(entrada(titulo, etapas));
  if (!r.ok) throw new Error(r.erro);
  return r.id;
}

const mesesAtras = (meses: number) => {
  const d = new Date();
  d.setMonth(d.getMonth() - meses);
  return d;
};
const revisadoHa = (id: string, meses: number) => m.db.processo.update({ where: { id }, data: { revisadoEm: mesesAtras(meses) } });
const codigos = (lista: { codigo: string }[]) => lista.map((x) => x.codigo).sort();

beforeAll(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
  m = {
    db: (await import("@/lib/db")).db,
    salvarProcesso: (await import("@/lib/acoes/processos")).salvarProcesso,
    arquivarProcesso: (await import("@/lib/acoes/processos")).arquivarProcesso,
    confirmarRevisao: (await import("@/lib/acoes/revisoes")).confirmarRevisao,
    mudarPrazoRevisao: (await import("@/lib/acoes/revisoes")).mudarPrazoRevisao,
    painel: await import("@/lib/painel"),
  };
  for (const [sigla, nome] of [["FIN", "Financeiro"], ["OBR", "Obra"], ["JUR", "Jurídico"]]) {
    setores[sigla] = await m.db.setor.create({ data: { nome, slug: sigla.toLowerCase(), sigla, cor: "#4a6fa5" } });
  }
  const pessoa = async (chave: string, nome: string, papel: string, setor: string) => {
    const u = await m.db.usuario.create({ data: { nome, email: `${chave}@teste`, senhaHash: "x", papel, setorId: setores[setor].id } });
    gente[chave] = { id: u.id, nome, papel, setorId: u.setorId, setor: { nome: setores[setor].nome } };
  };
  await pessoa("admin", "Ana", "ADMIN", "JUR");
  await pessoa("gestorFIN", "Fábio", "GESTOR", "FIN");
  await pessoa("membroFIN", "Flávia", "MEMBRO", "FIN");
  await pessoa("colegaFIN", "Félix", "MEMBRO", "FIN");
  await pessoa("gestorOBR", "Otávio", "GESTOR", "OBR");
  await pessoa("gestorJUR", "Júlia", "GESTOR", "JUR");
}, 60_000);

afterAll(async () => {
  await m?.db.$disconnect();
  rmSync(pasta, { recursive: true, force: true });
});

describe("o que conta como revisão", () => {
  it("o processo novo nasce revisado, com prazo de 12 meses", async () => {
    const antes = Date.now();
    const id = await documentar(gente.membroFIN, "Conciliação bancária");
    const p = await m.db.processo.findUniqueOrThrow({ where: { id } });
    expect(p.revisarACadaMeses).toBe(12);
    expect(p.revisadoEm.getTime()).toBeGreaterThanOrEqual(antes - 1000);
  });

  it("confirmar que continua igual reinicia o prazo, sem criar versão", async () => {
    const id = await documentar(gente.membroFIN, "Pagamento a fornecedor");
    await revisadoHa(id, 13);
    atual = gente.membroFIN;
    expect(await m.confirmarRevisao(id)).toEqual({ ok: true });
    const p = await m.db.processo.findUniqueOrThrow({ where: { id } });
    expect(Date.now() - p.revisadoEm.getTime()).toBeLessThan(60_000);
    expect(p.versaoAtual).toBe(1);
    expect(await m.db.evento.count({ where: { processoId: id, tipo: "REVISOU" } })).toBe(1);
  });

  it("registrar uma nova versão também reinicia o prazo", async () => {
    const id = await documentar(gente.membroFIN, "Fechamento do mês");
    await revisadoHa(id, 13);
    atual = gente.membroFIN;
    const r = await m.salvarProcesso(entrada("Fechamento do mês", [tarefa("a", "Analista")], { processoId: id, versaoBase: 1, mudancas: "Revisado." }));
    expect(r.ok).toBe(true);
    const p = await m.db.processo.findUniqueOrThrow({ where: { id } });
    expect(Date.now() - p.revisadoEm.getTime()).toBeLessThan(60_000);
  });

  it("só quem edita revisa, e o arquivado não revisa", async () => {
    const id = await documentar(gente.membroFIN, "Reembolso de despesas");
    atual = gente.colegaFIN;
    expect(await m.confirmarRevisao(id)).toMatchObject({ ok: false, erro: expect.stringContaining("Só o responsável") });
    atual = gente.gestorOBR;
    expect((await m.confirmarRevisao(id)).ok).toBe(false);
    atual = gente.gestorFIN;
    expect((await m.confirmarRevisao(id)).ok).toBe(true);
    await m.arquivarProcesso(id, true);
    expect(await m.confirmarRevisao(id)).toMatchObject({ ok: false, erro: expect.stringContaining("arquivado") });
  });
});

describe("prazo da revisão", () => {
  it("aceita qualquer número inteiro de 1 a 120 meses, ou não revisar", async () => {
    const id = await documentar(gente.membroFIN, "Cobrança de condôminos");
    atual = gente.membroFIN;
    expect(await m.mudarPrazoRevisao(id, 7)).toEqual({ ok: true });
    expect((await m.db.processo.findUniqueOrThrow({ where: { id } })).revisarACadaMeses).toBe(7);
    expect(await m.mudarPrazoRevisao(id, 120)).toEqual({ ok: true });
    expect(await m.mudarPrazoRevisao(id, null)).toEqual({ ok: true });
    expect((await m.db.processo.findUniqueOrThrow({ where: { id } })).revisarACadaMeses).toBeNull();
    const eventos = await m.db.evento.findMany({ where: { processoId: id, tipo: "PRAZO_REVISAO" }, orderBy: { criadoEm: "asc" } });
    expect(eventos.map((e) => e.descricao)).toEqual([
      "passou a pedir revisão a cada 7 meses",
      "passou a pedir revisão a cada 120 meses",
      "deixou de pedir revisão periódica",
    ]);
  });

  it("recusa zero, fração e mais de 120 meses", async () => {
    const id = await documentar(gente.membroFIN, "Repasse de taxa de administração");
    atual = gente.membroFIN;
    expect(await m.mudarPrazoRevisao(id, 0)).toMatchObject({ ok: false, erro: "O prazo é de pelo menos 1 mês." });
    expect(await m.mudarPrazoRevisao(id, 2.5)).toMatchObject({ ok: false, erro: "Use um número inteiro de meses." });
    expect(await m.mudarPrazoRevisao(id, 121)).toMatchObject({ ok: false, erro: "O prazo vai até 120 meses (10 anos)." });
    atual = gente.colegaFIN;
    expect((await m.mudarPrazoRevisao(id, 6)).ok).toBe(false);
    expect((await m.db.processo.findUniqueOrThrow({ where: { id } })).revisarACadaMeses).toBe(12);
  });
});

describe("painel", () => {
  let vencido: string;
  let venceLogo: string;
  let juridico: string;

  beforeAll(async () => {
    vencido = await documentar(gente.membroFIN, "Conferência de notas");
    await revisadoHa(vencido, 13);
    venceLogo = await documentar(gente.gestorFIN, "Previsão de caixa");
    await m.db.processo.update({ where: { id: venceLogo }, data: { revisadoEm: new Date(mesesAtras(12).getTime() + 10 * 24 * 60 * 60 * 1000) } });
    const semPrazo = await documentar(gente.membroFIN, "Arquivo morto");
    await m.db.processo.update({ where: { id: semPrazo }, data: { revisadoEm: mesesAtras(40), revisarACadaMeses: null } });
    const exemplo = await documentar(gente.membroFIN, "Exemplo de processo");
    await m.db.processo.update({ where: { id: exemplo }, data: { revisadoEm: mesesAtras(40), exemplo: true } });
    juridico = await documentar(gente.gestorJUR, "Análise de contrato", [tarefa("a", ""), tarefa("b", "Advogado"), tarefa("c", "")]);
    await revisadoHa(juridico, 13);
  });

  it("revisões: vencidas e as que vencem logo, da mais atrasada para a mais folgada", async () => {
    const doAdmin = await m.painel.revisoesPendentes(gente.admin);
    const nossas = doAdmin.filter((r) => [vencido, venceLogo, juridico].includes(r.id));
    expect(nossas.map((r) => [r.titulo, r.situacao])).toEqual([
      ["Conferência de notas", "VENCIDA"],
      ["Análise de contrato", "VENCIDA"],
      ["Previsão de caixa", "VENCE_LOGO"],
    ]);
    expect(doAdmin.some((r) => r.titulo === "Arquivo morto" || r.titulo === "Exemplo de processo")).toBe(false);
  });

  it("cada um vê só as revisões dos processos que cuida", async () => {
    const titulos = async (quem: Pessoa) => (await m.painel.revisoesPendentes(quem)).map((r) => r.titulo).sort();
    expect(await titulos(gente.membroFIN)).toEqual(["Conferência de notas"]);
    expect(await titulos(gente.gestorFIN)).toEqual(["Conferência de notas", "Previsão de caixa"]);
    expect(await titulos(gente.colegaFIN)).toEqual([]);
    expect(await titulos(gente.gestorOBR)).toEqual([]);
    expect(await titulos(gente.gestorJUR)).toEqual(["Análise de contrato"]);
  });

  it("etapas sem quem faz: conta na versão vigente e leva à primeira", async () => {
    const lacunas = await m.painel.processosComLacuna(gente.gestorJUR);
    expect(lacunas).toHaveLength(1);
    expect(lacunas[0]).toMatchObject({ titulo: "Análise de contrato", semQuem: 2, etapas: 3 });
    const primeira = await m.db.etapa.findUniqueOrThrow({ where: { id: lacunas[0].primeiraEtapaId } });
    expect(primeira.titulo).toBe("Etapa a");
    expect(codigos(await m.painel.processosComLacuna(gente.gestorOBR))).toEqual([]);
    expect((await m.painel.processosComLacuna(gente.admin)).some((p) => p.id === juridico)).toBe(true);
  });

  it("setores sem processo: só os que não têm nenhum ativo, e exemplo não conta", async () => {
    const nomes = (await m.painel.setoresSemProcesso()).map((s) => s.setor.nome);
    expect(nomes).toEqual(["Obra"]);
    const obra = (await m.painel.setoresSemProcesso())[0];
    expect(obra).toMatchObject({ pessoas: 1, gestores: ["Otávio"] });
  });
});
