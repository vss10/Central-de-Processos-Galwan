// Utilitários puros sobre a árvore de etapas (usados no servidor e no navegador).
import type { NoEtapa, NoSub, NumerosProcesso, SetorMini } from "./tipos";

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

// Quantos passos o processo terá, com o mesmo critério de `achatar`. Numa bifurcação ainda sem
// escolha, vale o menor e o maior entre os caminhos: é o "0 de 6 a 7 etapas" do Executar.
// `semRestritos` deixa de fora os subprocessos restritos, que os números do processo contam à parte.
export function totalDePassos(
  etapas: NoEtapa[],
  escolhas: Escolhas = {},
  opcoes: { semRestritos?: boolean } = {},
): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const no of etapas) {
    if (no.tipo === "SUBPROCESSO" && no.sub && !no.sub.restrito && !no.sub.ciclo && no.sub.etapas.length > 0) {
      const t = totalDePassos(no.sub.etapas, escolhas, opcoes);
      min += t.min;
      max += t.max;
      continue;
    }
    if (opcoes.semRestritos && no.sub?.restrito) continue;
    min++;
    max++;
    if (no.tipo !== "DECISAO") continue;
    const escolhido = escolhas[no.id];
    const galhos = escolhido ? [no.galhos[Math.max(0, no.galhos.findIndex((g) => g.id === escolhido))]] : no.galhos;
    const totais = galhos.filter(Boolean).map((g) => totalDePassos(g.etapas, escolhas, opcoes));
    if (!totais.length) continue;
    min += Math.min(...totais.map((t) => t.min));
    max += Math.max(...totais.map((t) => t.max));
  }
  return { min, max };
}

// Quantos subprocessos restritos o percurso terá, com o mesmo critério de `totalDePassos`: numa
// bifurcação ainda sem escolha, o menor e o maior número entre os caminhos.
export function restritosNoPercurso(etapas: NoEtapa[], escolhas: Escolhas = {}): { min: number; max: number } {
  let min = 0;
  let max = 0;
  for (const no of etapas) {
    if (no.sub?.restrito) {
      min++;
      max++;
      continue;
    }
    if (no.sub && !no.sub.ciclo) {
      const t = restritosNoPercurso(no.sub.etapas, escolhas);
      min += t.min;
      max += t.max;
      continue;
    }
    if (no.tipo !== "DECISAO") continue;
    const escolhido = escolhas[no.id];
    const galhos = escolhido ? [no.galhos[Math.max(0, no.galhos.findIndex((g) => g.id === escolhido))]] : no.galhos;
    const totais = galhos.filter(Boolean).map((g) => restritosNoPercurso(g.etapas, escolhas));
    if (!totais.length) continue;
    min += Math.min(...totais.map((t) => t.min));
    max += Math.max(...totais.map((t) => t.max));
  }
  return { min, max };
}

// Cada percurso possível do processo, como as escolhas que o levam: uma para cada bifurcação por
// onde ele passa, inclusive as de dentro de um caminho. Acima de `limite` percursos, null.
export function todosOsPercursos(etapas: NoEtapa[], limite = 64): Escolhas[] | null {
  const percursos: Escolhas[] = [];
  const explorar = (escolhas: Escolhas): boolean => {
    const aberta = achatar(etapas, escolhas).find((p) => p.no.tipo === "DECISAO" && p.no.galhos.length > 0 && !escolhas[p.no.id]);
    if (!aberta) {
      percursos.push(escolhas);
      return percursos.length <= limite;
    }
    return aberta.no.galhos.every((g) => explorar({ ...escolhas, [aberta.no.id]: g.id }));
  };
  return explorar({}) ? percursos : null;
}

// As passagens de um setor para outro, com uma regra só para o cabeçalho e a legenda do Mapa: o
// número vale para o processo quando é o mesmo em qualquer caminho. Com subprocesso restrito, null,
// porque pode haver outras passagens lá dentro.
export function passagensDoProcesso(etapas: NoEtapa[]): number | null {
  if (contarRestritos(etapas)) return null;
  const percursos = todosOsPercursos(etapas);
  if (!percursos) return null;
  const numeros = new Set(percursos.map((e) => Math.max(0, percursoSetores(achatar(etapas, e)).length - 1)));
  return numeros.size === 1 ? [...numeros][0] : null;
}

// O que já se sabe que vem depois de uma bifurcação ainda sem escolha: as etapas em que os
// caminhos voltam a se juntar. As de dentro de um caminho não escolhido ficam de fora.
export function passosDepoisDaEscolha(etapas: NoEtapa[], escolhas: Escolhas, jaListados: number): Passo[] {
  return achatar(etapas, escolhas)
    .slice(jaListados)
    .filter((p) => p.galhos.every((g) => escolhas[g.decisaoId]));
}

// Os caminhos que levam até uma etapa, pela numeração dela: 2A.1 fica no caminho A da
// bifurcação 2. Serve para abrir o Executar direto numa etapa de dentro de um caminho.
export function escolhasAte(etapas: NoEtapa[], numeracao: string): Escolhas {
  const escolhas: Escolhas = {};
  const visitar = (lista: NoEtapa[], prefixo: string) => {
    lista.forEach((no, i) => {
      const n = numerar(prefixo, i);
      if (no.sub && !no.sub.restrito && !no.sub.ciclo) visitar(no.sub.etapas, n);
      no.galhos.forEach((g, gi) => {
        const p = prefixoGalho(n, gi);
        if (!numeracao.startsWith(`${p}.`)) return;
        escolhas[no.id] = g.id;
        visitar(g.etapas, p);
      });
    });
  };
  visitar(etapas, "");
  return escolhas;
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

// Um trecho do percurso: passos consecutivos do mesmo setor.
export type Trecho = {
  setor: SetorMini;
  passos: number;
  inicio: number; // índice do primeiro passo do trecho
  primeira: string; // numeração do primeiro passo
  ultima: string; // numeração do último passo
  // Subprocessos restritos contam como um passo cada, mas quantas etapas há dentro deles não se
  // sabe: quem mostra o trecho não pode dizer "1 etapa".
  restritos: number;
};

// Sequência de setores pela qual o processo passa, juntando passos consecutivos do mesmo setor.
export function percursoSetores(passos: Passo[]): Trecho[] {
  const trechos: Trecho[] = [];
  for (const p of passos) {
    const ultimo = trechos[trechos.length - 1];
    const restrito = p.bloqueado === "restrito" ? 1 : 0;
    if (ultimo && ultimo.setor.id === p.no.setor.id) {
      ultimo.passos++;
      ultimo.ultima = p.numeracao;
      ultimo.restritos += restrito;
    } else {
      trechos.push({ setor: p.no.setor, passos: 1, inicio: p.indice, primeira: p.numeracao, ultima: p.numeracao, restritos: restrito });
    }
  }
  return trechos;
}

export function setoresDistintos(passos: Passo[]) {
  const mapa = new Map<string, SetorMini>();
  for (const p of passos) if (!mapa.has(p.no.setor.id)) mapa.set(p.no.setor.id, p.no.setor);
  return [...mapa.values()];
}

// Setores de todas as etapas, em qualquer caminho de bifurcação, na ordem em que aparecem. Um
// subprocesso restrito conta como do setor dele, que já aparece no Fluxo.
export function setoresDaArvore(etapas: NoEtapa[], mapa = new Map<string, SetorMini>()): SetorMini[] {
  for (const e of etapas) {
    if (e.sub && !e.sub.restrito && !e.sub.ciclo && e.sub.etapas.length > 0) setoresDaArvore(e.sub.etapas, mapa);
    else if (!mapa.has(e.setor.id)) mapa.set(e.setor.id, e.setor);
    e.galhos.forEach((g) => setoresDaArvore(g.etapas, mapa));
  }
  return [...mapa.values()];
}

// Subprocessos restritos em qualquer caminho. Quantas etapas há dentro deles não se sabe.
export function contarRestritos(etapas: NoEtapa[]): number {
  return etapas.reduce(
    (n, e) =>
      n +
      (e.sub?.restrito ? 1 : 0) +
      (e.sub && !e.sub.restrito && !e.sub.ciclo ? contarRestritos(e.sub.etapas) : 0) +
      e.galhos.reduce((m, g) => m + contarRestritos(g.etapas), 0),
    0,
  );
}

// Os números do processo, com uma regra só para o cabeçalho, os cartões, a busca e a página do
// setor: as etapas visíveis da árvore inteira (com bifurcação, o menor e o maior total entre os
// caminhos), os subprocessos restritos à parte, os setores de qualquer caminho e os trechos da
// faixa pelo primeiro caminho de cada bifurcação, que é o que o cabeçalho mostra ao abrir.
export function numerosDoProcesso(etapas: NoEtapa[]): NumerosProcesso {
  return {
    etapas: totalDePassos(etapas, {}, { semRestritos: true }),
    restritos: contarRestritos(etapas),
    setores: setoresDaArvore(etapas),
    trechos: percursoSetores(achatar(etapas)),
  };
}

// Um processo que a pessoa não pode ver, encaixado num que ela edita: aparece como um
// subprocesso restrito, sem dizer quantas etapas tem.
export function numerosRestrito(setor: SetorMini): NumerosProcesso {
  return {
    etapas: { min: 0, max: 0 },
    restritos: 1,
    setores: [setor],
    trechos: [{ setor, passos: 1, inicio: 0, primeira: "1", ultima: "1", restritos: 1 }],
  };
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

// Todas as etapas com a numeração das visões, em todos os caminhos de cada bifurcação e dentro dos
// subprocessos abertos. Para listas que não dependem do caminho escolhido, como os anexos.
export function todasAsEtapas(etapas: NoEtapa[], prefixo = ""): { no: NoEtapa; numeracao: string }[] {
  return etapas.flatMap((no, i) => {
    const numeracao = numerar(prefixo, i);
    const doSub = no.sub && !no.sub.restrito && !no.sub.ciclo ? todasAsEtapas(no.sub.etapas, numeracao) : [];
    const dosCaminhos = no.galhos.flatMap((g, gi) => todasAsEtapas(g.etapas, prefixoGalho(numeracao, gi)));
    return [{ no, numeracao }, ...doSub, ...dosCaminhos];
  });
}
