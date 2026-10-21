// Utilitários puros sobre a árvore de etapas (usados no servidor e no navegador).
import type { NoEtapa, NoSub, SetorMini } from "./tipos";

export const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Galho escolhido em cada bifurcação: id da etapa DECISAO → id do galho.
export type Escolhas = Record<string, string>;

export type GalhoNoCaminho = { decisaoId: string; galhoId: string; letra: string; titulo: string };

// Um "passo" é uma etapa executável de verdade: uma tarefa, uma bifurcação (onde se escolhe o
// caminho) ou um subprocesso que não pôde ser aberto (restrito, em ciclo ou vazio). Os
// subprocessos abertos viram os passos deles; das bifurcações, entram só os passos do galho escolhido.
export type Passo = {
  no: NoEtapa;
  caminho: NoSub[];
  ocorrencias: string[]; // numeração de cada subprocesso de `caminho` (o mesmo pode aparecer duas vezes)
  galhos: GalhoNoCaminho[];
  numeracao: string;
  indice: number;
  bloqueado: null | "restrito" | "ciclo" | "vazio";
};

// Numeração das etapas de um galho: a bifurcação 3, galho B → 3B.1, 3B.2…
export const prefixoGalho = (numeracaoDecisao: string, indiceGalho: number) => `${numeracaoDecisao}${LETRAS[indiceGalho]}`;

export function numerar(prefixo: string, i: number) {
  return prefixo ? `${prefixo}.${i + 1}` : `${i + 1}`;
}

// Sem escolha para uma bifurcação: segue o primeiro galho, ou para ali (modo passo a passo,
// em que a pessoa ainda vai escolher).
export function achatar(etapas: NoEtapa[], escolhas: Escolhas = {}, opcoes: { pararSemEscolha?: boolean } = {}): Passo[] {
  const passos: Passo[] = [];
  let parou = false;

  const visitar = (lista: NoEtapa[], caminho: NoSub[], ocorrencias: string[], galhos: GalhoNoCaminho[], prefixo: string) => {
    for (const [i, no] of lista.entries()) {
      if (parou) return;
      const numeracao = numerar(prefixo, i);
      const base = { no, caminho, ocorrencias, galhos, numeracao };

      if (no.tipo === "SUBPROCESSO" && no.sub) {
        const s = no.sub;
        const bloqueado = s.restrito ? "restrito" : s.ciclo ? "ciclo" : s.etapas.length === 0 ? "vazio" : null;
        if (bloqueado) passos.push({ ...base, indice: passos.length, bloqueado });
        else visitar(s.etapas, [...caminho, s], [...ocorrencias, numeracao], galhos, numeracao);
      } else if (no.tipo === "DECISAO") {
        passos.push({ ...base, indice: passos.length, bloqueado: null });
        const escolhido = escolhas[no.id];
        if (!escolhido && opcoes.pararSemEscolha) {
          parou = true;
          return;
        }
        const indiceGalho = Math.max(0, no.galhos.findIndex((g) => g.id === escolhido));
        const galho = no.galhos[indiceGalho];
        if (galho) {
          const info = { decisaoId: no.id, galhoId: galho.id, letra: LETRAS[indiceGalho], titulo: galho.titulo };
          visitar(galho.etapas, caminho, ocorrencias, [...galhos, info], prefixoGalho(numeracao, indiceGalho));
        }
      } else {
        passos.push({ ...base, indice: passos.length, bloqueado: null });
      }
    }
  };
  visitar(etapas, [], [], [], "");
  return passos;
}

// Todas as bifurcações da árvore, em qualquer galho ou subprocesso (para montar o seletor de caminho).
export function temBifurcacao(etapas: NoEtapa[]): boolean {
  return etapas.some(
    (e) =>
      e.tipo === "DECISAO" ||
      (e.sub && !e.sub.restrito && !e.sub.ciclo && temBifurcacao(e.sub.etapas)) ||
      e.galhos.some((g) => temBifurcacao(g.etapas)),
  );
}

// Sequência de setores pela qual o processo passa, juntando passos consecutivos do mesmo setor.
export function percursoSetores(passos: Passo[]) {
  const trechos: { setor: SetorMini; passos: number }[] = [];
  for (const p of passos) {
    const ultimo = trechos[trechos.length - 1];
    if (ultimo && ultimo.setor.id === p.no.setor.id) ultimo.passos++;
    else trechos.push({ setor: p.no.setor, passos: 1 });
  }
  return trechos;
}

export function setoresDistintos(passos: Passo[]) {
  const mapa = new Map<string, SetorMini>();
  for (const p of passos) if (!mapa.has(p.no.setor.id)) mapa.set(p.no.setor.id, p.no.setor);
  return [...mapa.values()];
}

export function contarSubprocessos(etapas: NoEtapa[]): number {
  return etapas.reduce(
    (n, e) =>
      n +
      (e.sub ? 1 + (e.sub.restrito ? 0 : contarSubprocessos(e.sub.etapas)) : 0) +
      e.galhos.reduce((m, g) => m + contarSubprocessos(g.etapas), 0),
    0,
  );
}
