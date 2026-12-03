// Consultas de leitura dos processos, já filtradas pelas permissões de quem acessa.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { TIPO_IMAGEM } from "./imagens";
import { filtroConhecidos, filtroVisiveis, podeSaberQueExiste, podeVer, type QuemAcessa } from "./permissoes";
import { tituloOculto } from "./texto";
import {
  PROFUNDIDADE_MAXIMA,
  aplicacoesDaEtapa,
  chaveVersao,
  mini,
  montarNos,
  paraAnexoView,
  versoesPendentes,
  estruturar,
  type Acervo,
  type EtapaPlana,
  type ModoArvore,
} from "./montar-arvore";
import { numerosDoProcesso, numerosRestrito } from "./arvore";
import type { NumerosProcesso, ProcessoResumo, SetorMini, Visibilidade } from "./tipos";

export { mini, paraAnexoView };

const selectSetor = { id: true, nome: true, slug: true, sigla: true, cor: true } satisfies Prisma.SetorSelect;

const includeResumo = {
  setor: { select: selectSetor },
  responsavel: { select: { id: true, nome: true } },
  compartilhamentos: { select: { setorId: true } },
} satisfies Prisma.ProcessoInclude;

type ProcessoComResumo = Prisma.ProcessoGetPayload<{ include: typeof includeResumo }>;

// Quem não vê o processo recebe o nome, o código, o setor e o resumo, para saber do que se trata
// antes de pedir acesso; o oculto chega aqui só pelo editor de um processo que já o encaixava, e
// então vem sem nome, código nem resumo, como na árvore.
function paraResumo(u: QuemAcessa, p: ProcessoComResumo, numeros: NumerosProcesso): ProcessoResumo {
  const restrito = !podeVer(u, p);
  const oculto = restrito && !podeSaberQueExiste(u, p);
  return {
    id: p.id,
    codigo: oculto ? "" : p.codigo,
    titulo: oculto ? tituloOculto(p.setor.nome) : p.titulo,
    resumo: oculto ? "" : p.resumo,
    tags: !restrito && p.tags ? p.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
    visibilidade: p.visibilidade as Visibilidade,
    arquivado: p.arquivado,
    exemplo: p.exemplo,
    setor: mini(p.setor),
    responsavel: restrito ? { id: "", nome: "" } : p.responsavel,
    versao: p.versaoAtual,
    atualizadoEm: p.atualizadoEm.toISOString(),
    compartilhadoCom: restrito ? [] : p.compartilhamentos.map((c) => c.setorId),
    numeros,
    restrito,
  };
}

// Os números de cada resumo saem da árvore vigente montada como na página do processo
// (carregarAcervo e montarNos), para o cartão nunca divergir do cabeçalho. As árvores da lista
// inteira dividem um acervo só: uma consulta para as versões da lista e depois uma por nível.
async function resumir(u: QuemAcessa, lista: ProcessoComResumo[]): Promise<ProcessoResumo[]> {
  const visiveis = lista.filter((p) => podeVer(u, p));
  const acervo: Acervo = { processos: new Map(lista.map((p) => [p.id, p])), versoes: new Map() };
  const versoes = await versoesResumidas(visiveis.map((p) => ({ processoId: p.id, numero: p.versaoAtual })));
  for (const v of versoes) acervo.versoes.set(chaveVersao(v.processoId, v.numero), estruturar(v.etapas));
  await carregarAcervo(u, versoes.flatMap((v) => v.etapas), "vigente", acervo, versoesResumidas);
  return lista.map((p) => {
    if (!podeVer(u, p)) return paraResumo(u, p, numerosRestrito(mini(p.setor)));
    const raiz = acervo.versoes.get(chaveVersao(p.id, p.versaoAtual)) ?? [];
    return paraResumo(u, p, numerosDoProcesso(montarNos(u, raiz, mini(p.setor), [p.id], "vigente", acervo)));
  });
}

// `comRestritos`: inclui, com cadeado, os processos de outros setores que a pessoa não vê mas sabe
// que existem (a biblioteca, a página do setor e a busca); sem ele, só os que ela abre.
export async function listarProcessos(
  u: QuemAcessa,
  where: Prisma.ProcessoWhereInput = {},
  opcoes: { take?: number; orderBy?: Prisma.ProcessoOrderByWithRelationInput; comRestritos?: boolean } = {},
): Promise<ProcessoResumo[]> {
  const lista = await db.processo.findMany({
    where: { AND: [opcoes.comRestritos ? filtroConhecidos(u) : filtroVisiveis(u), where] },
    include: includeResumo,
    orderBy: opcoes.orderBy ?? { atualizadoEm: "desc" },
    take: opcoes.take,
  });
  return resumir(u, lista);
}

// Os subprocessos já encaixados no processo que o editor abriu. A lista não passa pelo filtro de
// acesso, porque o editor precisa de todos eles; o que a pessoa não pode ver vem como restrito.
export async function resumosPorIds(u: QuemAcessa, ids: string[]) {
  if (!ids.length) return new Map<string, ProcessoResumo>();
  const lista = await db.processo.findMany({ where: { id: { in: ids } }, include: includeResumo });
  return new Map((await resumir(u, lista)).map((p) => [p.id, p]));
}

export async function listarSetores(): Promise<SetorMini[]> {
  return db.setor.findMany({ select: selectSetor, orderBy: [{ ordem: "asc" }, { nome: "asc" }] });
}

// ---------------------------------------------------------------------------
// Árvore de etapas: o processo com seus subprocessos "encaixados", recursivamente.
// A carga é feita por nível (uma consulta para todos os subprocessos do nível), e a
// montagem fica em montar-arvore.ts.

// O que decide o que a pessoa vê de uma aplicação vinculada (aplicacoesDaEtapa).
const selectAplicacaoBruta = {
  id: true,
  nome: true,
  url: true,
  visibilidade: true,
  usadaPor: { select: { setorId: true } },
  mantidaPorId: true,
  compartilhamentos: { select: { setorId: true } },
} satisfies Prisma.AplicacaoSelect;

// Aplicações vinculadas a uma etapa ou ao processo inteiro, por nome.
export const selectVinculos = {
  orderBy: { aplicacao: { nome: "asc" } },
  select: { aplicacao: { select: selectAplicacaoBruta } },
} satisfies Prisma.Versao$aplicacoesArgs;

const includeEtapas = {
  orderBy: { ordem: "asc" },
  include: {
    setor: { select: selectSetor },
    anexos: { where: { tipo: { not: TIPO_IMAGEM } }, orderBy: { criadoEm: "asc" } },
    galhos: { select: { id: true, titulo: true, descricao: true, ordem: true } },
    aplicacoes: selectVinculos,
  },
} satisfies Prisma.Versao$etapasArgs;

// Para as listas, que só precisam dos números: sem anexos nem textos. Os anexos vinham numa
// consulta com `etapaId IN (...)` e filtro de negação, que o Prisma não consegue dividir quando a
// lista passa de 999 etapas (o limite de parâmetros do SQLite), e a tela de lista quebrava.
const selectEtapasResumo = {
  orderBy: { ordem: "asc" },
  select: {
    id: true,
    ordem: true,
    tipo: true,
    titulo: true,
    setor: { select: selectSetor },
    subprocessoId: true,
    subprocessoVersao: true,
    galhoId: true,
    galhos: { select: { id: true, titulo: true, descricao: true, ordem: true } },
  },
} satisfies Prisma.Versao$etapasArgs;

type ChaveVersao = { processoId: string; numero: number };
type VersaoCarregada = ChaveVersao & { etapas: EtapaPlana[] };
type BuscarVersoes = (chaves: ChaveVersao[]) => Promise<VersaoCarregada[]>;

const versoesCompletas: BuscarVersoes = async (chaves) =>
  chaves.length
    ? db.versao.findMany({ where: { OR: chaves }, select: { processoId: true, numero: true, etapas: includeEtapas } })
    : [];

const versoesResumidas: BuscarVersoes = async (chaves) => {
  if (!chaves.length) return [];
  const versoes = await db.versao.findMany({
    where: { OR: chaves },
    select: { processoId: true, numero: true, etapas: selectEtapasResumo },
  });
  return versoes.map((v) => ({
    ...v,
    etapas: v.etapas.map((e) => ({ ...e, descricao: "", responsavel: "", prazo: "", ferramentas: "", aplicacoes: [], anexos: [] })),
  }));
};

const selectProcessoArvore = {
  id: true,
  codigo: true,
  titulo: true,
  resumo: true,
  setorId: true,
  visibilidade: true,
  arquivado: true,
  versaoAtual: true,
  setor: { select: selectSetor },
  compartilhamentos: { select: { setorId: true } },
} satisfies Prisma.ProcessoSelect;

// `raiz`: as etapas da versão em lista única (tronco e galhos), para achar todos os encaixes.
// `acervo` pode já vir com processos e versões carregados (os resumos de uma lista), e `buscar`
// diz quanto de cada etapa carregar.
async function carregarAcervo(
  u: QuemAcessa,
  raiz: EtapaPlana[],
  modo: ModoArvore,
  acervo: Acervo = { processos: new Map(), versoes: new Map() },
  buscar: BuscarVersoes = versoesCompletas,
): Promise<Acervo> {
  let nivel = raiz;
  // Um nível a mais que a profundidade máxima: o último só precisa do cabeçalho do processo.
  for (let i = 0; i <= PROFUNDIDADE_MAXIMA && nivel.length; i++) {
    const novos = [...new Set(nivel.flatMap((e) => (e.subprocessoId ? [e.subprocessoId] : [])))].filter(
      (id) => !acervo.processos.has(id),
    );
    if (novos.length) {
      const processos = await db.processo.findMany({ where: { id: { in: novos } }, select: selectProcessoArvore });
      for (const p of processos) acervo.processos.set(p.id, p);
    }

    const pendentes = versoesPendentes(u, nivel, modo, acervo);
    if (!pendentes.length) break;
    const versoes = await buscar(pendentes);
    nivel = [];
    for (const v of versoes) {
      acervo.versoes.set(chaveVersao(v.processoId, v.numero), estruturar(v.etapas));
      nivel.push(...v.etapas);
    }
  }
  return acervo;
}

export async function carregarProcesso(u: QuemAcessa, id: string, numeroVersao?: number) {
  const p = await db.processo.findUnique({
    where: { id },
    include: {
      setor: { select: selectSetor },
      responsavel: { select: { id: true, nome: true, email: true, cargo: true, ativo: true } },
      compartilhamentos: { include: { setor: { select: selectSetor } } },
      versoes: {
        orderBy: { numero: "desc" },
        select: {
          id: true,
          numero: true,
          mudancas: true,
          criadoEm: true,
          autor: { select: { id: true, nome: true } },
          _count: { select: { etapas: true } },
        },
      },
    },
  });
  // O oculto responde como se não existisse, para não confirmar nem o nome a quem não o vê.
  if (!p || !podeSaberQueExiste(u, p)) return null;
  if (!podeVer(u, p)) {
    return { proibido: true as const, processo: { id: p.id, codigo: p.codigo, titulo: p.titulo, resumo: p.resumo, setor: mini(p.setor) } };
  }

  const numero = numeroVersao ?? p.versaoAtual;
  const versao = await db.versao.findUnique({
    where: { processoId_numero: { processoId: id, numero } },
    include: {
      autor: { select: { id: true, nome: true } },
      etapas: includeEtapas,
      anexos: { where: { etapaId: null, tipo: { not: TIPO_IMAGEM } }, orderBy: { criadoEm: "asc" } },
      aplicacoes: selectVinculos,
    },
  });
  if (!versao) return null;

  const modo: ModoArvore = numero === p.versaoAtual ? "vigente" : "historico";
  const [acervo, ultimaRevisao] = await Promise.all([
    carregarAcervo(u, versao.etapas, modo),
    // O que conta como revisão: documentar, registrar versão ou confirmar que continua igual.
    db.evento.findFirst({
      where: { processoId: p.id, tipo: { in: ["CRIOU", "NOVA_VERSAO", "REVISOU"] } },
      orderBy: { criadoEm: "desc" },
      select: { tipo: true, usuario: { select: { nome: true } } },
    }),
  ]);
  const etapas = montarNos(u, estruturar(versao.etapas), mini(p.setor), [p.id], modo, acervo);
  return {
    proibido: false as const,
    processo: p,
    versao,
    etapas,
    anexosGerais: versao.anexos.map(paraAnexoView),
    // Em que o processo inteiro acontece, do jeito que a pessoa pode ver.
    aplicacoesDoProcesso: aplicacoesDaEtapa(u, versao.aplicacoes),
    ultimaRevisao: ultimaRevisao && { quem: ultimaRevisao.usuario.nome, semVersao: ultimaRevisao.tipo === "REVISOU" },
  };
}

// Processos que usam este como subprocesso na versão vigente.
export async function listarOndeEUsado(u: QuemAcessa, processoId: string) {
  const etapas = await db.etapa.findMany({
    where: { subprocessoId: processoId },
    select: {
      versao: {
        select: {
          numero: true,
          processo: {
            select: {
              id: true,
              codigo: true,
              titulo: true,
              versaoAtual: true,
              visibilidade: true,
              setorId: true,
              arquivado: true,
              setor: { select: selectSetor },
              compartilhamentos: { select: { setorId: true } },
            },
          },
        },
      },
    },
  });
  const vistos = new Map<string, { id: string; codigo: string; titulo: string; setor: SetorMini; restrito: boolean; arquivado: boolean }>();
  for (const { versao } of etapas) {
    const p = versao.processo;
    if (versao.numero !== p.versaoAtual || vistos.has(p.id) || !podeSaberQueExiste(u, p)) continue;
    vistos.set(p.id, {
      id: p.id,
      codigo: p.codigo,
      titulo: p.titulo,
      setor: mini(p.setor),
      restrito: !podeVer(u, p),
      arquivado: p.arquivado,
    });
  }
  return [...vistos.values()];
}

// Verdadeiro se `alvoId` aparece em qualquer nível da versão vigente de `origemId`.
// Percorre a árvore por nível, com uma consulta por nível.
export async function contemProcesso(origemId: string, alvoId: string): Promise<boolean> {
  const visitados = new Set<string>();
  let nivel = [origemId];
  while (nivel.length) {
    if (nivel.includes(alvoId)) return true;
    nivel.forEach((id) => visitados.add(id));
    const processos = await db.processo.findMany({
      where: { id: { in: nivel } },
      select: {
        versoes: {
          orderBy: { numero: "desc" },
          take: 1,
          select: { etapas: { where: { subprocessoId: { not: null } }, select: { subprocessoId: true } } },
        },
      },
    });
    const proximos = new Set<string>();
    for (const p of processos) {
      for (const e of p.versoes[0]?.etapas ?? []) {
        if (e.subprocessoId && !visitados.has(e.subprocessoId)) proximos.add(e.subprocessoId);
      }
    }
    nivel = [...proximos];
  }
  return false;
}
