// O mapa da Galwan: os setores num anel em volta do centro, ligados pelos processos que passam de
// um para o outro. Tudo aqui é cálculo puro (quem liga com quem, a ordem no anel e as posições);
// o desenho fica em components/mapa.
import { plural } from "./formatos";
import type { AplicacaoCartao, ProcessoResumo, SetorMini } from "./tipos";

export type SetorNoMapa = {
  setor: SetorMini;
  processos: number; // do setor, que a pessoa sabe que existem (os com cadeado também)
  aplicacoes: number; // que o setor usa, entre as que a pessoa sabe que existem
  mantem: number; // que o setor mantém para outros setores
  participa: number; // processos de outros setores, que a pessoa vê, com etapas neste setor
  meu: boolean;
};

export type ProcessoNaLigacao = { id: string; codigo: string; titulo: string; dono: string };

// Um par de setores e os processos que passam de um para o outro, nos dois sentidos.
export type Ligacao = { a: string; b: string; processos: ProcessoNaLigacao[] };

export function nosDoMapa(
  setores: SetorMini[],
  processos: ProcessoResumo[],
  aplicacoes: Pick<AplicacaoCartao, "setor" | "mantidaPor">[],
  meuSetorId: string,
): SetorNoMapa[] {
  return setores.map((setor) => ({
    setor,
    processos: processos.filter((p) => p.setor.id === setor.id).length,
    aplicacoes: aplicacoes.filter((a) => a.setor.id === setor.id).length,
    mantem: aplicacoes.filter((a) => a.mantidaPor.id === setor.id && a.setor.id !== setor.id).length,
    participa: processos.filter((p) => !p.restrito && p.setor.id !== setor.id && p.numeros.setores.some((s) => s.id === setor.id)).length,
    meu: setor.id === meuSetorId,
  }));
}

export function resumoDoSetor(n: Pick<SetorNoMapa, "processos" | "aplicacoes" | "mantem" | "participa">) {
  const proprio = [
    n.processos ? plural(n.processos, "processo", "processos") : "",
    n.aplicacoes ? plural(n.aplicacoes, "aplicação", "aplicações") : "",
    n.mantem ? `mantém ${plural(n.mantem, "aplicação", "aplicações")}` : "",
  ].filter(Boolean);
  if (proprio.length) return proprio.join(" · ");
  if (n.participa) return `participa de ${plural(n.participa, "processo", "processos")}`;
  return "nada cadastrado ainda";
}

// Só os processos que a pessoa vê: o percurso de um processo com cadeado não é dela, e ele não liga
// nada no mapa (o setor dono continua contando o processo).
export function ligacoesDoMapa(processos: ProcessoResumo[]): Ligacao[] {
  const pares = new Map<string, Ligacao>();
  for (const p of processos) {
    if (p.restrito || p.arquivado) continue;
    const outros = new Set(p.numeros.setores.map((s) => s.id).filter((id) => id !== p.setor.id));
    for (const outro of outros) {
      const [a, b] = [p.setor.id, outro].sort();
      const chave = `${a}|${b}`;
      const ligacao = pares.get(chave) ?? { a, b, processos: [] };
      ligacao.processos.push({ id: p.id, codigo: p.codigo, titulo: p.titulo, dono: p.setor.id });
      pares.set(chave, ligacao);
    }
  }
  return [...pares.values()];
}

// Ordem no anel com os setores ligados lado a lado, para as linhas ficarem curtas e se cruzarem
// pouco: começa pelo mais ligado e encaixa cada setor na ponta da fila com que ele mais se liga.
// Quem não se liga a ninguém vai depois, na ordem original.
export function ordenarNoAnel(ids: string[], ligacoes: Ligacao[]): string[] {
  const peso = (x: string, y: string) =>
    ligacoes.find((l) => (l.a === x && l.b === y) || (l.a === y && l.b === x))?.processos.length ?? 0;
  const grau = (x: string) => ids.reduce((n, y) => n + (y === x ? 0 : peso(x, y)), 0);
  const restantes = [...ids];
  const fila: string[] = [];
  const tirar = (id: string) => restantes.splice(restantes.indexOf(id), 1);

  const primeiro = [...restantes].sort((x, y) => grau(y) - grau(x))[0];
  if (primeiro === undefined) return [];
  fila.push(primeiro);
  tirar(primeiro);
  while (restantes.length) {
    let melhor: { id: string; ponta: "inicio" | "fim"; n: number } | null = null;
    for (const id of restantes) {
      for (const ponta of ["fim", "inicio"] as const) {
        const n = peso(id, ponta === "fim" ? fila[fila.length - 1] : fila[0]);
        if (n > 0 && (!melhor || n > melhor.n)) melhor = { id, ponta, n };
      }
    }
    if (!melhor) {
      const ligado = restantes.find((id) => fila.some((f) => peso(id, f) > 0));
      melhor = { id: ligado ?? restantes[0], ponta: "fim", n: 0 };
    }
    if (melhor.ponta === "inicio") fila.unshift(melhor.id);
    else fila.push(melhor.id);
    tirar(melhor.id);
  }
  return fila;
}

type Ponto = { x: number; y: number };

// Até 3 códigos e um "+N", cada um com 24px de altura e 4px entre eles (o CSS de .mapa-codigo).
export const MAXIMO_CODIGOS = 3;
export function metadeDosCodigos(processos: number): Ponto {
  const pilha = Math.min(processos, MAXIMO_CODIGOS) + (processos > MAXIMO_CODIGOS ? 1 : 0);
  return { x: 46, y: (Math.max(pilha, 1) * 28) / 2 };
}

export type Desenho = {
  largura: number;
  altura: number;
  centro: Ponto;
  nos: (Ponto & { id: string })[];
  // Linha clara do centro a cada setor que não tem ligação com o centro.
  raios: { id: string; de: Ponto; para: Ponto }[];
  // Linha escura de cada ligação, com o lugar dos códigos dos processos.
  ligacoes: (Ligacao & { caminho: string; rotulo: Ponto })[];
};

// Pontos para `n` setores na elipse, espaçados pelo tamanho das caixas e não pelo ângulo: lado a
// lado (topo e base) uma caixa precisa da largura dela; uma em cima da outra (laterais), só da
// altura. `desloc`: fração do espaço antes do primeiro. Devolve também a volta inteira na mesma
// régua, que diz quantas caixas cabem.
function pontosNoAnel(
  n: number,
  centro: Ponto,
  raioX: number,
  raioY: number,
  caixa: { x: number; y: number },
  inicio: number,
  desloc: number,
) {
  const AMOSTRAS = 720;
  const amostras: (Ponto & { d: number })[] = [];
  for (let k = 0; k <= AMOSTRAS; k++) {
    const angulo = inicio + (k / AMOSTRAS) * 2 * Math.PI;
    const p = { x: centro.x + Math.cos(angulo) * raioX, y: centro.y + Math.sin(angulo) * raioY };
    const anterior = amostras[k - 1];
    // Duas caixas não se tocam se a distância passa da largura na horizontal OU da altura na
    // vertical: a régua mede o maior dos dois.
    const d = anterior ? anterior.d + Math.max(Math.abs(p.x - anterior.x) / caixa.x, Math.abs(p.y - anterior.y) / caixa.y) : 0;
    amostras.push({ ...p, d });
  }
  const volta = amostras[AMOSTRAS].d;
  const pontos = Array.from({ length: n }, (_, i) => {
    const alvo = ((i + desloc) * volta) / n;
    const k = Math.max(1, amostras.findIndex((a) => a.d >= alvo));
    const [a, b] = [amostras[k - 1], amostras[k]];
    const t = b.d === a.d ? 0 : (alvo - a.d) / (b.d - a.d);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  });
  return { pontos, volta };
}

// Coordenadas num quadro de `largura` x `altura` unidades; a página escala o quadro inteiro.
// `centroId`: no mini-mapa do setor, o próprio setor fica no centro, e as ligações com ele saem
// do centro em linha reta. Se os setores não couberem no anel, o quadro cresce em altura.
export function desenharMapa(
  ids: string[],
  ligacoes: Ligacao[],
  opcoes: {
    largura: number;
    altura: number;
    raioX: number;
    raioY: number;
    centroId?: string;
    caixaCentro: { x: number; y: number }; // meia largura e meia altura da caixa do centro
    caixaNo: { x: number; y: number }; // espaço de uma caixa de setor, com a folga entre elas
    inicio?: number; // ângulo do primeiro setor; por padrão, meio espaço à direita do topo
  },
): Desenho {
  const { largura, raioX, centroId, caixaCentro, caixaNo } = opcoes;
  const ordem = ordenarNoAnel(ids, ligacoes);
  const n = ordem.length;
  const inicio = opcoes.inicio ?? -Math.PI / 2;
  const desloc = opcoes.inicio === undefined ? 0.5 : 0;
  let { altura, raioY } = opcoes;
  let anel = pontosNoAnel(n, { x: largura / 2, y: altura / 2 }, raioX, raioY, caixaNo, inicio, desloc);
  // Folga de 10% sobre uma caixa por setor; cada passo estica o anel e o quadro juntos.
  for (let i = 0; i < 30 && anel.volta < n * 1.1; i++) {
    raioY += caixaNo.y / 2;
    altura += caixaNo.y;
    anel = pontosNoAnel(n, { x: largura / 2, y: altura / 2 }, raioX, raioY, caixaNo, inicio, desloc);
  }
  const centro = { x: largura / 2, y: altura / 2 };
  const nos = ordem.map((id, i) => ({ id, ...anel.pontos[i] }));
  const onde = new Map(nos.map((p) => [p.id, p]));
  const lugar = (id: string) => (id === centroId ? centro : onde.get(id)!);
  const comCentro = new Set(ligacoes.flatMap((l) => (l.a === centroId ? [l.b] : l.b === centroId ? [l.a] : [])));
  const dentroDoCentro = (p: Ponto) => Math.abs(p.x - centro.x) < caixaCentro.x && Math.abs(p.y - centro.y) < caixaCentro.y;
  // Os códigos de uma ligação, empilhados, contra a caixa de cada setor (meia caixa sem a folga).
  const emCimaDeCaixa = (p: Ponto, metade: Ponto) =>
    nos.some((q) => Math.abs(p.x - q.x) < caixaNo.x * 0.47 + metade.x && Math.abs(p.y - q.y) < caixaNo.y * 0.4 + metade.y);

  const desenhadas = ligacoes
    .filter((l) => (l.a === centroId || onde.has(l.a)) && (l.b === centroId || onde.has(l.b)))
    .map((l) => {
      const p0 = lugar(l.a);
      const p2 = lugar(l.b);
      if (l.a === centroId || l.b === centroId) {
        // Do centro ao setor: reta, com os códigos entre a borda do centro e o setor.
        const fora = l.a === centroId ? p2 : p0;
        const rotulo = { x: centro.x + (fora.x - centro.x) * 0.55, y: centro.y + (fora.y - centro.y) * 0.55 };
        return { ...l, caminho: `M ${centro.x} ${centro.y} L ${fora.x} ${fora.y}`, rotulo };
      }
      // Entre dois setores do anel: primeiro o lugar dos códigos, empurrado do meio da reta para o
      // centro até sair de cima das caixas; depois a curva, que passa por ele. Se ele cair em cima
      // do centro (setores opostos), a curva desvia para o lado.
      const meio = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
      const metade = metadeDosCodigos(l.processos.length);
      const rumo = (f: number) => ({ x: meio.x + (centro.x - meio.x) * f, y: meio.y + (centro.y - meio.y) * f });
      let rotulo = rumo(0.28);
      for (const f of [0.36, 0.44, 0.52, 0.6]) {
        if (!emCimaDeCaixa(rotulo, metade)) break;
        rotulo = rumo(f);
      }
      if (dentroDoCentro(rotulo)) {
        const dx = p2.x - p0.x;
        const dy = p2.y - p0.y;
        const comprimento = Math.hypot(dx, dy) || 1;
        const normal = { x: -dy / comprimento, y: dx / comprimento };
        const desvio = Math.max(caixaCentro.x, caixaCentro.y) * 1.1;
        rotulo = { x: meio.x + normal.x * desvio, y: meio.y + normal.y * desvio };
      }
      // Na curva quadrática, o ponto do meio é (início + fim) / 4 + controle / 2.
      const controle = { x: 2 * rotulo.x - meio.x, y: 2 * rotulo.y - meio.y };
      return { ...l, caminho: `M ${p0.x} ${p0.y} Q ${controle.x} ${controle.y} ${p2.x} ${p2.y}`, rotulo };
    });

  return {
    largura,
    altura,
    centro,
    nos,
    raios: nos.filter((p) => !comCentro.has(p.id)).map((p) => ({ id: p.id, de: centro, para: p })),
    ligacoes: desenhadas,
  };
}
