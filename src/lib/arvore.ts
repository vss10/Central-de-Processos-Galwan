// Utilitários puros sobre a árvore de etapas (usados no servidor e no navegador).
import type { NoEtapa, NoSub, SetorMini } from "./tipos";

// Um "passo" é uma etapa executável de verdade: uma tarefa, ou um subprocesso que não pôde
// ser aberto (restrito, em ciclo ou vazio). Os subprocessos abertos viram os passos deles.
export type Passo = {
  no: NoEtapa;
  caminho: NoSub[];
  numeracao: string;
  indice: number;
  bloqueado: null | "restrito" | "ciclo" | "vazio";
};

export function achatar(etapas: NoEtapa[]): Passo[] {
  const passos: Passo[] = [];
  const visitar = (lista: NoEtapa[], caminho: NoSub[], prefixo: string) => {
    lista.forEach((no, i) => {
      const numeracao = prefixo ? `${prefixo}.${i + 1}` : `${i + 1}`;
      if (no.tipo === "SUBPROCESSO" && no.sub) {
        const s = no.sub;
        const bloqueado = s.restrito ? "restrito" : s.ciclo ? "ciclo" : s.etapas.length === 0 ? "vazio" : null;
        if (bloqueado) passos.push({ no, caminho, numeracao, indice: passos.length, bloqueado });
        else visitar(s.etapas, [...caminho, s], numeracao);
      } else {
        passos.push({ no, caminho, numeracao, indice: passos.length, bloqueado: null });
      }
    });
  };
  visitar(etapas, [], "");
  return passos;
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
    (n, e) => n + (e.sub ? 1 + (e.sub.restrito ? 0 : contarSubprocessos(e.sub.etapas)) : 0),
    0,
  );
}
