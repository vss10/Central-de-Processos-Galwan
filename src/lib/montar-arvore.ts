// Montagem da árvore de etapas a partir de dados já carregados (sem acesso ao banco).
//
// Qual versão de cada subprocesso aparece:
// - "vigente": vendo a versão atual do processo, os subprocessos aparecem na versão atual
//   deles — uma mudança no processo encaixado chega automaticamente a quem o usa;
// - "historico": vendo uma versão antiga, cada subprocesso aparece na versão que estava
//   vigente quando aquela versão foi registrada (Etapa.subprocessoVersao), em todos os níveis.

import { podeSaberQueAplicacaoExiste, podeSaberQueExiste, podeVer, podeVerAplicacao, type QuemAcessa } from "./permissoes";
import { tituloOculto } from "./texto";
import type { AnexoView, AplicacaoNaEtapa, NoEtapa, NoSub, SetorMini, TipoAnexo, TipoEtapa } from "./tipos";

export type ModoArvore = "vigente" | "historico";

export const PROFUNDIDADE_MAXIMA = 6;

export type AnexoBruto = {
  id: string;
  tipo: string;
  nome: string;
  descricao: string;
  arquivo: string | null;
  arquivoNome: string | null;
  mime: string | null;
  tamanho: number | null;
  url: string | null;
};

// Aplicação vinculada a uma etapa ou ao processo, com o que é preciso para decidir o que a pessoa
// vê dela.
export type AplicacaoBruta = {
  id: string;
  nome: string;
  url: string;
  visibilidade: string;
  usadaPor: { setorId: string }[];
  mantidaPorId: string;
  compartilhamentos: { setorId: string }[];
};

export type GalhoBruto = {
  id: string;
  titulo: string;
  descricao: string;
  etapas: EtapaBruta[];
};

export type EtapaBruta = {
  id: string;
  ordem: number;
  tipo: string;
  titulo: string;
  descricao: string;
  responsavel: string;
  prazo: string;
  ferramentas: string;
  aplicacoes: { aplicacao: AplicacaoBruta }[];
  setor: SetorMini | null;
  subprocessoId: string | null;
  subprocessoVersao: number | null;
  anexos: AnexoBruto[];
  galhos: GalhoBruto[];
};

// Como as etapas vêm do banco: uma lista só, com o galho de cada uma.
export type EtapaPlana = Omit<EtapaBruta, "galhos"> & {
  galhoId: string | null;
  galhos: { id: string; titulo: string; descricao: string; ordem: number }[];
};

// Monta o tronco do processo, com as etapas de cada galho dentro da sua bifurcação.
export function estruturar(planas: EtapaPlana[], galhoId: string | null = null): EtapaBruta[] {
  return planas
    .filter((e) => e.galhoId === galhoId)
    .sort((a, b) => a.ordem - b.ordem)
    .map(({ galhoId: _g, galhos, ...e }) => ({
      ...e,
      galhos:
        e.tipo === "DECISAO"
          ? [...galhos]
              .sort((a, b) => a.ordem - b.ordem)
              .map((g) => ({ id: g.id, titulo: g.titulo, descricao: g.descricao, etapas: estruturar(planas, g.id) }))
          : [],
    }));
}


export type ProcessoBruto = {
  id: string;
  codigo: string;
  titulo: string;
  resumo: string;
  setorId: string;
  visibilidade: string;
  arquivado: boolean;
  versaoAtual: number;
  setor: SetorMini;
  compartilhamentos: { setorId: string }[];
};

// Processos e versões já carregados, indexados para a montagem.
export type Acervo = {
  processos: Map<string, ProcessoBruto>;
  versoes: Map<string, EtapaBruta[]>; // chave: chaveVersao(processoId, numero)
};

export const chaveVersao = (processoId: string, numero: number) => `${processoId}@${numero}`;

export const mini = (s: SetorMini): SetorMini => ({ id: s.id, nome: s.nome, slug: s.slug, sigla: s.sigla, cor: s.cor });

export function paraAnexoView(a: AnexoBruto): AnexoView {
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

// A oculta some para quem não a vê; a com acesso restrito vem sem o link.
export function aplicacoesDaEtapa(u: QuemAcessa, vinculos: { aplicacao: AplicacaoBruta }[]): AplicacaoNaEtapa[] {
  return vinculos
    .map((v) => v.aplicacao)
    .filter((a) => podeSaberQueAplicacaoExiste(u, a))
    .map((a) => ({ id: a.id, nome: a.nome, url: podeVerAplicacao(u, a) ? a.url : null }));
}

// Número da versão do subprocesso que deve aparecer nesta etapa.
export function versaoDoSub(modo: ModoArvore, etapa: Pick<EtapaBruta, "subprocessoVersao">, sub: ProcessoBruto) {
  if (modo === "historico" && etapa.subprocessoVersao) return Math.min(etapa.subprocessoVersao, sub.versaoAtual);
  return sub.versaoAtual;
}

export function montarNos(
  u: QuemAcessa,
  etapas: EtapaBruta[],
  setorDono: SetorMini,
  caminho: string[],
  modo: ModoArvore,
  acervo: Acervo,
): NoEtapa[] {
  return etapas.map((e) => {
    const base = {
      id: e.id,
      ordem: e.ordem,
      tipo: e.tipo as TipoEtapa,
      titulo: e.titulo,
      descricao: e.descricao,
      responsavel: e.responsavel,
      prazo: e.prazo,
      ferramentas: e.ferramentas,
      aplicacoes: aplicacoesDaEtapa(u, e.aplicacoes),
      anexos: e.anexos.map(paraAnexoView),
    };
    if (e.tipo === "SUBPROCESSO" && e.subprocessoId) {
      const sub = montarSub(u, e, e.subprocessoId, caminho, modo, acervo);
      return { ...base, titulo: sub?.titulo ?? e.titulo, setor: sub?.setor ?? setorDono, sub, galhos: [] };
    }
    if (e.tipo === "DECISAO") {
      return {
        ...base,
        tipo: "DECISAO" as const,
        setor: e.setor ? mini(e.setor) : setorDono,
        sub: null,
        galhos: e.galhos.map((g) => ({
          id: g.id,
          titulo: g.titulo,
          descricao: g.descricao,
          etapas: montarNos(u, g.etapas, setorDono, caminho, modo, acervo),
        })),
      };
    }
    return { ...base, tipo: "TAREFA" as const, setor: e.setor ? mini(e.setor) : setorDono, sub: null, galhos: [] };
  });
}

function montarSub(
  u: QuemAcessa,
  etapa: EtapaBruta,
  processoId: string,
  caminho: string[],
  modo: ModoArvore,
  acervo: Acervo,
): NoSub | null {
  const p = acervo.processos.get(processoId);
  if (!p) return null;
  const restrito = !podeVer(u, p);
  const oculto = restrito && !podeSaberQueExiste(u, p);
  const ciclo = caminho.includes(p.id) || caminho.length >= PROFUNDIDADE_MAXIMA;
  const numero = versaoDoSub(modo, etapa, p);
  const etapas = acervo.versoes.get(chaveVersao(p.id, numero));
  return {
    processoId: p.id,
    codigo: oculto ? "" : p.codigo,
    titulo: oculto ? tituloOculto(p.setor.nome) : p.titulo,
    resumo: oculto ? "" : p.resumo,
    setor: mini(p.setor),
    versao: numero,
    versaoVigente: p.versaoAtual,
    restrito,
    oculto,
    ciclo,
    arquivado: p.arquivado,
    etapas: restrito || ciclo || !etapas ? [] : montarNos(u, etapas, mini(p.setor), [...caminho, p.id], modo, acervo),
  };
}

// Versões de subprocesso que ainda precisam ser carregadas para montar o próximo nível.
// Recebe as etapas em lista única (tronco e galhos juntos).
export function versoesPendentes(
  u: QuemAcessa,
  etapas: Pick<EtapaBruta, "subprocessoId" | "subprocessoVersao">[],
  modo: ModoArvore,
  acervo: Acervo,
) {
  const pendentes = new Map<string, { processoId: string; numero: number }>();
  for (const e of etapas) {
    const p = e.subprocessoId ? acervo.processos.get(e.subprocessoId) : undefined;
    if (!p || !podeVer(u, p)) continue;
    const numero = versaoDoSub(modo, e, p);
    const chave = chaveVersao(p.id, numero);
    if (!acervo.versoes.has(chave)) pendentes.set(chave, { processoId: p.id, numero });
  }
  return [...pendentes.values()];
}
