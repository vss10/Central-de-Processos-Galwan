// Consultas de leitura dos processos, já filtradas pelas permissões de quem acessa.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { filtroVisiveis, podeVer, type QuemAcessa } from "./permissoes";
import type { AnexoView, NoEtapa, NoSub, ProcessoResumo, SetorMini, TipoAnexo, TipoEtapa, Visibilidade } from "./tipos";

const selectSetor = { id: true, nome: true, slug: true, sigla: true, cor: true } satisfies Prisma.SetorSelect;

export const mini = (s: SetorMini): SetorMini => ({ id: s.id, nome: s.nome, slug: s.slug, sigla: s.sigla, cor: s.cor });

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
          setor: { select: selectSetor },
          subprocesso: { select: { setor: { select: selectSetor } } },
        },
      },
    },
  },
} satisfies Prisma.ProcessoInclude;

type ProcessoComResumo = Prisma.ProcessoGetPayload<{ include: typeof includeResumo }>;

function paraResumo(p: ProcessoComResumo): ProcessoResumo {
  const etapas = p.versoes[0]?.etapas ?? [];
  const envolvidos = new Map<string, SetorMini>([[p.setor.id, mini(p.setor)]]);
  const blocos: ProcessoResumo["blocos"] = [];
  for (const e of etapas) {
    const s = (e.tipo === "SUBPROCESSO" ? e.subprocesso?.setor : e.setor) ?? p.setor;
    if (!envolvidos.has(s.id)) envolvidos.set(s.id, mini(s));
    blocos.push({ cor: s.cor, sub: e.tipo === "SUBPROCESSO" });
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
    totalSubprocessos: etapas.filter((e) => e.tipo === "SUBPROCESSO").length,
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

const includeEtapas = {
  orderBy: { ordem: "asc" },
  include: {
    setor: { select: selectSetor },
    anexos: { orderBy: { criadoEm: "asc" } },
    subprocesso: { select: { id: true } },
  },
} satisfies Prisma.Versao$etapasArgs;

type EtapaCarregada = Prisma.EtapaGetPayload<{ include: typeof includeEtapas.include }>;
type AnexoCarregado = EtapaCarregada["anexos"][number];

export function paraAnexoView(a: AnexoCarregado): AnexoView {
  return {
    id: a.id,
    tipo: a.tipo as TipoAnexo,
    nome: a.nome,
    descricao: a.descricao,
    arquivoNome: a.arquivoNome,
    mime: a.mime,
    tamanho: a.tamanho,
    url: a.url,
    temArquivo: !!a.arquivo,
  };
}

const PROFUNDIDADE_MAXIMA = 6;

async function montarEtapas(
  u: QuemAcessa,
  etapas: EtapaCarregada[],
  setorDono: SetorMini,
  caminho: string[],
): Promise<NoEtapa[]> {
  const nos: NoEtapa[] = [];
  for (const e of etapas) {
    const base = {
      id: e.id,
      ordem: e.ordem,
      tipo: e.tipo as TipoEtapa,
      titulo: e.titulo,
      descricao: e.descricao,
      responsavel: e.responsavel,
      prazo: e.prazo,
      ferramentas: e.ferramentas,
      anexos: e.anexos.map(paraAnexoView),
    };
    if (e.tipo === "SUBPROCESSO" && e.subprocessoId) {
      const sub = await carregarSub(u, e.subprocessoId, caminho);
      nos.push({ ...base, titulo: sub?.titulo ?? e.titulo, setor: sub?.setor ?? setorDono, sub });
    } else {
      nos.push({ ...base, tipo: "TAREFA", setor: e.setor ? mini(e.setor) : setorDono, sub: null });
    }
  }
  return nos;
}

async function carregarSub(u: QuemAcessa, processoId: string, caminho: string[]): Promise<NoSub | null> {
  const p = await db.processo.findUnique({
    where: { id: processoId },
    include: {
      setor: { select: selectSetor },
      compartilhamentos: { select: { setorId: true } },
      versoes: { orderBy: { numero: "desc" }, take: 1, include: { etapas: includeEtapas } },
    },
  });
  if (!p) return null;
  const restrito = !podeVer(u, p);
  const ciclo = caminho.includes(p.id) || caminho.length >= PROFUNDIDADE_MAXIMA;
  const versao = p.versoes[0];
  return {
    processoId: p.id,
    codigo: p.codigo,
    titulo: p.titulo,
    resumo: restrito ? "" : p.resumo,
    setor: mini(p.setor),
    versao: p.versaoAtual,
    restrito,
    ciclo,
    arquivado: p.arquivado,
    etapas:
      restrito || ciclo || !versao ? [] : await montarEtapas(u, versao.etapas, mini(p.setor), [...caminho, p.id]),
  };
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
      anexos: { where: { etapaId: null }, orderBy: { criadoEm: "asc" } },
    },
  });
  if (!versao) return null;

  const etapas = await montarEtapas(u, versao.etapas, mini(p.setor), [p.id]);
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
export async function contemProcesso(origemId: string, alvoId: string, visitados = new Set<string>()): Promise<boolean> {
  if (origemId === alvoId) return true;
  if (visitados.has(origemId)) return false;
  visitados.add(origemId);
  const p = await db.processo.findUnique({
    where: { id: origemId },
    select: {
      versoes: {
        orderBy: { numero: "desc" },
        take: 1,
        select: { etapas: { where: { subprocessoId: { not: null } }, select: { subprocessoId: true } } },
      },
    },
  });
  for (const e of p?.versoes[0]?.etapas ?? []) {
    if (e.subprocessoId && (await contemProcesso(e.subprocessoId, alvoId, visitados))) return true;
  }
  return false;
}
