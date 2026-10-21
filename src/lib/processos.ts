// Consultas de leitura dos processos, já filtradas pelas permissões de quem acessa.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { TIPO_IMAGEM } from "./imagens";
import { filtroVisiveis, podeVer, type QuemAcessa } from "./permissoes";
import {
  PROFUNDIDADE_MAXIMA,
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
import type { ProcessoResumo, SetorMini, Visibilidade } from "./tipos";

export { mini, paraAnexoView };

const selectSetor = { id: true, nome: true, slug: true, sigla: true, cor: true } satisfies Prisma.SetorSelect;

const includeResumo = {
  setor: { select: selectSetor },
  responsavel: { select: { id: true, nome: true } },
  compartilhamentos: { select: { setorId: true } },
  versoes: {
    orderBy: { numero: "desc" },
    take: 1,
    select: {
      etapas: {
        orderBy: { ordem: "asc" },
        select: {
          tipo: true,
          galhoId: true,
          setor: { select: selectSetor },
          subprocesso: { select: { setor: { select: selectSetor } } },
        },
      },
    },
  },
} satisfies Prisma.ProcessoInclude;

type ProcessoComResumo = Prisma.ProcessoGetPayload<{ include: typeof includeResumo }>;

function paraResumo(p: ProcessoComResumo): ProcessoResumo {
  const todas = p.versoes[0]?.etapas ?? [];
  // Blocos e contagem pelo tronco; setores envolvidos considerando também os galhos.
  const etapas = todas.filter((e) => !e.galhoId);
  const envolvidos = new Map<string, SetorMini>([[p.setor.id, mini(p.setor)]]);
  const blocos: ProcessoResumo["blocos"] = [];
  for (const e of todas) {
    const s = (e.tipo === "SUBPROCESSO" ? e.subprocesso?.setor : e.setor) ?? p.setor;
    if (!envolvidos.has(s.id)) envolvidos.set(s.id, mini(s));
    if (!e.galhoId) blocos.push({ cor: s.cor, sub: e.tipo === "SUBPROCESSO" });
  }
  return {
    id: p.id,
    codigo: p.codigo,
    titulo: p.titulo,
    resumo: p.resumo,
    tags: p.tags ? p.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
    visibilidade: p.visibilidade as Visibilidade,
    arquivado: p.arquivado,
    exemplo: p.exemplo,
    setor: mini(p.setor),
    responsavel: p.responsavel,
    versao: p.versaoAtual,
    atualizadoEm: p.atualizadoEm.toISOString(),
    totalEtapas: etapas.length,
    totalSubprocessos: todas.filter((e) => e.tipo === "SUBPROCESSO").length,
    setoresEnvolvidos: [...envolvidos.values()],
    compartilhadoCom: p.compartilhamentos.map((c) => c.setorId),
    blocos,
  };
}

export async function listarProcessos(
  u: QuemAcessa,
  where: Prisma.ProcessoWhereInput = {},
  opcoes: { take?: number; orderBy?: Prisma.ProcessoOrderByWithRelationInput } = {},
): Promise<ProcessoResumo[]> {
  const lista = await db.processo.findMany({
    where: { AND: [filtroVisiveis(u), where] },
    include: includeResumo,
    orderBy: opcoes.orderBy ?? { atualizadoEm: "desc" },
    take: opcoes.take,
  });
  return lista.map(paraResumo);
}

// Resumos sem filtro de acesso — só para mostrar no editor os blocos que já estão encaixados.
export async function resumosPorIds(ids: string[]) {
  if (!ids.length) return new Map<string, ProcessoResumo>();
  const lista = await db.processo.findMany({ where: { id: { in: ids } }, include: includeResumo });
  return new Map(lista.map((p) => [p.id, paraResumo(p)]));
}

export async function listarSetores(): Promise<SetorMini[]> {
  return db.setor.findMany({ select: selectSetor, orderBy: [{ ordem: "asc" }, { nome: "asc" }] });
}

// ---------------------------------------------------------------------------
// Árvore de etapas: o processo com seus subprocessos "encaixados", recursivamente.
// A carga é feita por nível (uma consulta para todos os subprocessos do nível), e a
// montagem fica em montar-arvore.ts.

const includeEtapas = {
  orderBy: { ordem: "asc" },
  include: {
    setor: { select: selectSetor },
    anexos: { where: { tipo: { not: TIPO_IMAGEM } }, orderBy: { criadoEm: "asc" } },
    galhos: { select: { id: true, titulo: true, descricao: true, ordem: true } },
  },
} satisfies Prisma.Versao$etapasArgs;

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
async function carregarAcervo(u: QuemAcessa, raiz: EtapaPlana[], modo: ModoArvore): Promise<Acervo> {
  const acervo: Acervo = { processos: new Map(), versoes: new Map() };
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
    const versoes = await db.versao.findMany({
      where: { OR: pendentes.map((v) => ({ processoId: v.processoId, numero: v.numero })) },
      select: { processoId: true, numero: true, etapas: includeEtapas },
    });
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
  if (!p) return null;
  if (!podeVer(u, p)) return { proibido: true as const, processo: { titulo: p.titulo, setor: mini(p.setor) } };

  const numero = numeroVersao ?? p.versaoAtual;
  const versao = await db.versao.findUnique({
    where: { processoId_numero: { processoId: id, numero } },
    include: {
      autor: { select: { id: true, nome: true } },
      etapas: includeEtapas,
      anexos: { where: { etapaId: null, tipo: { not: TIPO_IMAGEM } }, orderBy: { criadoEm: "asc" } },
    },
  });
  if (!versao) return null;

  const modo: ModoArvore = numero === p.versaoAtual ? "vigente" : "historico";
  const acervo = await carregarAcervo(u, versao.etapas, modo);
  const etapas = montarNos(u, estruturar(versao.etapas), mini(p.setor), [p.id], modo, acervo);
  return { proibido: false as const, processo: p, versao, etapas, anexosGerais: versao.anexos.map(paraAnexoView) };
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
    if (versao.numero !== p.versaoAtual || vistos.has(p.id)) continue;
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
