// O que o assistente sabe: a documentação que a pessoa pode ver na Central, montada a cada pergunta.
// O filtro de acesso acontece aqui, antes do modelo, e não nas instruções: o processo com cadeado
// entra só com o que a Central já mostra dele (código, título, setor e resumo), e o oculto que a
// pessoa não vê nem aparece. Arquivados e exemplos ficam de fora; dos anexos, só o nome; das versões
// antigas, só o que mudou em cada uma.
// A ordem é sempre a mesma (por código, posição e nome), para o começo da chamada se repetir byte a
// byte entre uma pergunta e outra e aproveitar o cache da API.
import type { Prisma } from "@prisma/client";
import { listarAplicacoes } from "../aplicacoes";
import { numerar, prefixoGalho } from "../arvore";
import { db } from "../db";
import { mesAno } from "../formatos";
import { TIPO_IMAGEM } from "../imagens";
import { aplicacoesDaEtapa } from "../montar-arvore";
import { filtroConhecidos, filtroVisiveis, podeSaberQueExiste, podeVer, type QuemAcessa } from "../permissoes";
import { selectVinculos } from "../processos";
import { textoDoPrazo } from "../revisoes";
import { tituloOculto } from "../texto";
import { ROTULO_ANEXO, type TipoAnexo } from "../tipos";

type QuemPergunta = QuemAcessa & { setor: { nome: string } };

const selectAnexo = { nome: true, tipo: true } satisfies Prisma.AnexoSelect;

const selectEtapa = {
  ordem: true,
  tipo: true,
  titulo: true,
  descricao: true,
  responsavel: true,
  prazo: true,
  ferramentas: true,
  galhoId: true,
  subprocessoId: true,
  setor: { select: { nome: true } },
  galhos: { select: { id: true, titulo: true, descricao: true, ordem: true } },
  aplicacoes: selectVinculos,
  anexos: { where: { tipo: { not: TIPO_IMAGEM } }, orderBy: { criadoEm: "asc" }, select: selectAnexo },
} satisfies Prisma.EtapaSelect;

// A versão de maior número é a vigente.
const selectProcesso = {
  id: true,
  codigo: true,
  titulo: true,
  resumo: true,
  tags: true,
  visibilidade: true,
  setorId: true,
  revisadoEm: true,
  revisarACadaMeses: true,
  setor: { select: { nome: true } },
  responsavel: { select: { nome: true } },
  compartilhamentos: { select: { setorId: true, setor: { select: { nome: true } } } },
  versoes: {
    orderBy: { numero: "desc" },
    take: 1,
    select: {
      numero: true,
      criadoEm: true,
      objetivo: true,
      gatilho: true,
      resultado: true,
      instrucoes: true,
      aplicacoes: selectVinculos,
      anexos: { where: { etapaId: null, tipo: { not: TIPO_IMAGEM } }, orderBy: { criadoEm: "asc" }, select: selectAnexo },
      etapas: { orderBy: { ordem: "asc" }, select: selectEtapa },
    },
  },
} satisfies Prisma.ProcessoSelect;

const selectSubprocesso = {
  id: true,
  codigo: true,
  titulo: true,
  setorId: true,
  visibilidade: true,
  arquivado: true,
  exemplo: true,
  setor: { select: { nome: true } },
  compartilhamentos: { select: { setorId: true } },
} satisfies Prisma.ProcessoSelect;

type ProcessoAcervo = Prisma.ProcessoGetPayload<{ select: typeof selectProcesso }>;
type VersaoNoHistorico = { numero: number; criadoEm: Date; mudancas: string; autor: { nome: string } };
type EtapaAcervo = Prisma.EtapaGetPayload<{ select: typeof selectEtapa }>;
type Subprocesso = Prisma.ProcessoGetPayload<{ select: typeof selectSubprocesso }>;

// Os nomes das marcações que separam as partes do acervo; nenhum texto escrito na Central as fecha.
const MARCACOES = /<(\/?)(acervo|setores|aplicacoes|processo|processos_com_cadeado|quem_pergunta)\b/gi;

// Print vira só a menção: o modelo não vê imagens.
function limpar(texto: string) {
  return texto
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, legenda: string) => (legenda.trim() ? `[imagem: ${legenda.trim()}]` : "[imagem]"))
    .replace(MARCACOES, "‹$1$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const recuar = (texto: string, recuo: string) =>
  texto
    .split("\n")
    .map((linha) => (linha ? recuo + linha : linha))
    .join("\n");

const anexos = (lista: { nome: string; tipo: string }[]) =>
  lista.map((a) => `${limpar(a.nome)} (${ROTULO_ANEXO[a.tipo as TipoAnexo] ?? a.tipo})`).join("; ");

const aplicacao = (a: { nome: string; url: string | null }) =>
  a.url ? `${limpar(a.nome)} (${a.url})` : `${limpar(a.nome)} (com cadeado: sem acesso ao link)`;

function quemVe(p: ProcessoAcervo) {
  const outros = p.compartilhamentos.map((c) => c.setor.nome).sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (p.visibilidade === "PUBLICO") return "toda a Galwan";
  const base = p.visibilidade === "OCULTO" ? `só o setor ${p.setor.nome} (oculto para os outros setores)` : `o setor ${p.setor.nome}`;
  return outros.length ? `${base} e os setores com quem foi compartilhado: ${outros.join(", ")}` : base;
}

type Contexto = {
  u: QuemAcessa;
  setorDoProcesso: string;
  etapas: EtapaAcervo[];
  subprocessos: Map<string, Subprocesso>;
  detalhados: Set<string>;
};

function subprocesso(id: string | null, ctx: Contexto) {
  const s = id ? ctx.subprocessos.get(id) : undefined;
  if (!s) return "subprocesso não definido";
  if (!podeVer(ctx.u, s)) {
    return podeSaberQueExiste(ctx.u, s)
      ? `${s.codigo} — ${limpar(s.titulo)} (setor ${s.setor.nome}), com cadeado: quem pergunta não tem acesso ao detalhamento`
      : tituloOculto(s.setor.nome);
  }
  const onde = s.arquivado ? "arquivado, fora de uso" : ctx.detalhados.has(s.id) ? `detalhado no processo ${s.codigo}` : "não detalhado aqui";
  return `${s.codigo} — ${limpar(s.titulo)} (setor ${s.setor.nome}; ${onde})`;
}

function linhasDaEtapa(e: EtapaAcervo, numero: string, recuo: string, ctx: Contexto): string[] {
  if (e.tipo === "SUBPROCESSO") return [`${recuo}${numero}. Subprocesso: ${subprocesso(e.subprocessoId, ctx)}`];

  const decisao = e.tipo === "DECISAO";
  const d = `${recuo}   `;
  const linhas = [`${recuo}${numero}. ${decisao ? "Bifurcação: " : ""}${limpar(e.titulo)}`];
  linhas.push(`${d}${decisao ? "Quem decide" : "Quem faz"}: ${limpar(e.responsavel) || "não preenchido"}`);
  if (e.prazo.trim()) linhas.push(`${d}Prazo: ${limpar(e.prazo)}`);
  if (e.setor && e.setor.nome !== ctx.setorDoProcesso) linhas.push(`${d}Setor que executa: ${e.setor.nome}`);
  if (e.ferramentas.trim()) linhas.push(`${d}Ferramentas e apoio: ${limpar(e.ferramentas)}`);
  const apps = aplicacoesDaEtapa(ctx.u, e.aplicacoes);
  if (apps.length) linhas.push(`${d}Aplicações: ${apps.map(aplicacao).join("; ")}`);
  if (e.descricao.trim()) linhas.push(`${d}Como fazer:`, recuar(limpar(e.descricao), `${d}  `));
  if (e.anexos.length) linhas.push(`${d}Anexos: ${anexos(e.anexos)}`);

  if (decisao) {
    [...e.galhos]
      .sort((a, b) => a.ordem - b.ordem)
      .forEach((g, i) => {
        const prefixo = prefixoGalho(numero, i);
        const quando = g.descricao.trim() ? ` (quando: ${limpar(g.descricao)})` : "";
        linhas.push(`${d}Caminho ${prefixo}: ${limpar(g.titulo)}${quando}`);
        const doGalho = ctx.etapas.filter((x) => x.galhoId === g.id);
        if (!doGalho.length) linhas.push(`${d}  (sem etapas neste caminho)`);
        doGalho.forEach((x, j) => linhas.push(...linhasDaEtapa(x, numerar(prefixo, j), `${d}  `, ctx)));
      });
  }
  return linhas;
}

function blocoDoProcesso(
  p: ProcessoAcervo,
  u: QuemAcessa,
  subprocessos: Map<string, Subprocesso>,
  detalhados: Set<string>,
  historico: VersaoNoHistorico[],
) {
  const v = p.versoes[0];
  const linhas = [
    `<processo codigo="${p.codigo}">`,
    `Título: ${limpar(p.titulo)}`,
    `Setor dono: ${p.setor.nome}`,
    `Quem vê: ${quemVe(p)}`,
    `Responsável pela documentação: ${p.responsavel.nome}`,
  ];
  const tags = p.tags.split(",").map((x) => x.trim()).filter(Boolean);
  if (tags.length) linhas.push(`Tags: ${limpar(tags.join(", "))}`);
  if (v) linhas.push(`Versão vigente: ${v.numero}, registrada em ${mesAno(v.criadoEm)}`);
  linhas.push(`Revisão: revisado em ${mesAno(p.revisadoEm)}, ${textoDoPrazo(p.revisarACadaMeses)}`);
  const campos: [string, string][] = [
    ["Resumo", p.resumo],
    ["Objetivo", v?.objetivo ?? ""],
    ["Quando começa", v?.gatilho ?? ""],
    ["O que entrega", v?.resultado ?? ""],
  ];
  for (const [rotulo, texto] of campos) if (texto.trim()) linhas.push(`${rotulo}: ${limpar(texto)}`);
  if (!v) return [...linhas, "</processo>"].join("\n");

  const apps = aplicacoesDaEtapa(u, v.aplicacoes);
  if (apps.length) linhas.push(`Aplicações em que o processo inteiro acontece: ${apps.map(aplicacao).join("; ")}`);
  if (v.instrucoes.trim()) linhas.push("Instruções gerais:", recuar(limpar(v.instrucoes), "  "));
  if (v.anexos.length) linhas.push(`Anexos gerais: ${anexos(v.anexos)}`);

  const ctx: Contexto = { u, setorDoProcesso: p.setor.nome, etapas: v.etapas, subprocessos, detalhados };
  const tronco = v.etapas.filter((e) => e.galhoId === null);
  linhas.push(tronco.length ? "Etapas:" : "Etapas: nenhuma registrada");
  tronco.forEach((e, i) => linhas.push(...linhasDaEtapa(e, numerar("", i), "", ctx)));
  if (historico.length) {
    linhas.push("Histórico de versões (o que mudou em cada uma; o conteúdo das versões antigas não está aqui):");
    for (const h of historico) {
      const mudou = limpar(h.mudancas).replace(/\s*\n+\s*/g, " ") || (h.numero === 1 ? "primeira versão" : "sem descrição do que mudou");
      linhas.push(`- Versão ${h.numero}, ${mesAno(h.criadoEm)}, por ${h.autor.nome}: ${mudou}`);
    }
  }
  linhas.push("</processo>");
  return linhas.join("\n");
}

export async function montarAcervo(u: QuemPergunta): Promise<string> {
  const ativos = { arquivado: false, exemplo: false } satisfies Prisma.ProcessoWhereInput;
  const [setores, aplicacoes, visiveis, conhecidos] = await Promise.all([
    db.setor.findMany({ orderBy: [{ ordem: "asc" }, { nome: "asc" }], select: { nome: true, sigla: true, descricao: true } }),
    listarAplicacoes(u),
    db.processo.findMany({ where: { AND: [filtroVisiveis(u), ativos] }, orderBy: { codigo: "asc" }, select: selectProcesso }),
    db.processo.findMany({
      where: { AND: [filtroConhecidos(u), ativos] },
      orderBy: { codigo: "asc" },
      select: { codigo: true, titulo: true, resumo: true, setorId: true, visibilidade: true, setor: { select: { nome: true } }, compartilhamentos: { select: { setorId: true } } },
    }),
  ]);

  const idsSub = [...new Set(visiveis.flatMap((p) => p.versoes[0]?.etapas.flatMap((e) => (e.subprocessoId ? [e.subprocessoId] : [])) ?? []))];
  const [subs, versoes] = await Promise.all([
    idsSub.length ? db.processo.findMany({ where: { id: { in: idsSub } }, select: selectSubprocesso }) : [],
    visiveis.length
      ? db.versao.findMany({
          where: { processoId: { in: visiveis.map((p) => p.id) } },
          orderBy: [{ processoId: "asc" }, { numero: "asc" }],
          select: { processoId: true, numero: true, criadoEm: true, mudancas: true, autor: { select: { nome: true } } },
        })
      : [],
  ]);
  const subprocessos = new Map(subs.map((s) => [s.id, s]));
  const historicos = new Map<string, VersaoNoHistorico[]>();
  for (const { processoId, ...h } of versoes) historicos.set(processoId, [...(historicos.get(processoId) ?? []), h]);
  const detalhados = new Set(visiveis.map((p) => p.id));
  const comCadeado = conhecidos.filter((p) => !podeVer(u, p));

  const partes = ["<acervo>", "<setores>"];
  for (const s of setores) partes.push(`- ${s.nome} (${s.sigla})${s.descricao.trim() ? `: ${limpar(s.descricao)}` : ""}`);
  partes.push("</setores>", "<aplicacoes>");
  if (!aplicacoes.length) partes.push("Nenhuma aplicação cadastrada que esta pessoa conheça.");
  for (const a of aplicacoes) {
    const mantida = [a.mantidaPor.nome, a.observacaoManutencao.trim()].filter(Boolean).join(", com ");
    partes.push(`- ${aplicacao(a)}${a.descricao.trim() ? `: ${limpar(a.descricao)}` : ""}`);
    partes.push(`  Usada por: ${a.usadaPor.map((s) => s.nome).join(", ")}. Mantida por: ${limpar(mantida)}.`);
    if (a.usadaEm.length) partes.push(`  Usada nos processos: ${a.usadaEm.map((p) => p.codigo).join(", ")}`);
  }
  partes.push("</aplicacoes>");

  if (!visiveis.length) partes.push("Nenhum processo documentado que esta pessoa possa ver.");
  for (const p of visiveis) partes.push(blocoDoProcesso(p, u, subprocessos, detalhados, historicos.get(p.id) ?? []));

  if (comCadeado.length) {
    partes.push("<processos_com_cadeado>");
    for (const p of comCadeado) {
      partes.push(`- ${p.codigo} — ${limpar(p.titulo)} (setor ${p.setor.nome})${p.resumo.trim() ? `: ${limpar(p.resumo)}` : ""}`);
    }
    partes.push("</processos_com_cadeado>");
  }
  partes.push("</acervo>");
  return partes.join("\n");
}
