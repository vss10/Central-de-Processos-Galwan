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

// O que o balão do mapa mostra de cada processo: `setores` são os nomes, na ordem do percurso.
export type ProcessoNaLigacao = { id: string; codigo: string; titulo: string; dono: string; resumo: string; setores: string[] };

// Um par de setores e os processos que passam de um para o outro, nos dois sentidos.
export type Ligacao = { a: string; b: string; processos: ProcessoNaLigacao[] };

export function nosDoMapa(
  setores: SetorMini[],
  processos: ProcessoResumo[],
  aplicacoes: Pick<AplicacaoCartao, "usadaPor" | "mantidaPor">[],
  meuSetorId: string,
): SetorNoMapa[] {
  const usa = (a: Pick<AplicacaoCartao, "usadaPor">, setorId: string) => a.usadaPor.some((s) => s.id === setorId);
  return setores.map((setor) => ({
    setor,
    processos: processos.filter((p) => p.setor.id === setor.id).length,
    aplicacoes: aplicacoes.filter((a) => usa(a, setor.id)).length,
    mantem: aplicacoes.filter((a) => a.mantidaPor.id === setor.id && !usa(a, setor.id)).length,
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
      ligacao.processos.push({
        id: p.id,
        codigo: p.codigo,
        titulo: p.titulo,
        dono: p.setor.id,
        resumo: p.resumo,
        setores: p.numeros.setores.map((s) => s.nome),
      });
      pares.set(chave, ligacao);
    }
  }
  return [...pares.values()];
}

export const chaveDaLigacao = (l: Pick<Ligacao, "a" | "b">) => `${l.a}|${l.b}`;

// O percurso inteiro de um ou mais processos no mapa. Como cada processo liga o dono a cada setor
// por onde passa, o percurso são todas as ligações que levam algum deles (não só a apontada) e os
// setores nas pontas dessas ligações.
export function percursoNoMapa(ligacoes: Ligacao[], processoIds: string[]) {
  const processos = new Set(processoIds);
  const doPercurso = ligacoes.filter((l) => l.processos.some((p) => processos.has(p.id)));
  return {
    processos,
    ligacoes: new Set(doPercurso.map(chaveDaLigacao)),
    setores: new Set(doPercurso.flatMap((l) => [l.a, l.b])),
  };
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
// Pelo centro, com meia largura e meia altura.
type Retangulo = Ponto & { mx: number; my: number };

const areaEmComum = (a: Retangulo, b: Retangulo) =>
  Math.max(0, Math.min(a.x + a.mx, b.x + b.mx) - Math.max(a.x - a.mx, b.x - b.mx)) *
  Math.max(0, Math.min(a.y + a.my, b.y + b.my) - Math.max(a.y - a.my, b.y - b.my));
const dentroDe = (p: Ponto, r: Retangulo) => Math.abs(p.x - r.x) < r.mx && Math.abs(p.y - r.y) < r.my;

// O mapa só aparece com pelo menos 900px de quadro (o CSS troca pela lista abaixo disso), e o
// quadro tem 1000 unidades: no pior caso, 0,9px por unidade. Caixas e códigos têm tamanho fixo em
// px, então as contas de sobreposição usam esse pior caso.
const PX_POR_UNIDADE = 0.9;

// A pilha tem no máximo 3 itens, cada um com 24px de altura e 4px entre eles (o CSS de
// .mapa-codigo): até 3 processos, todos os códigos; com mais, 2 códigos e um "+N". O corredor entre
// o centro e as caixas das laterais só comporta uma pilha estreita.
const MAXIMO_NA_PILHA = 3;
export const codigosVisiveis = (processos: number) => (processos <= MAXIMO_NA_PILHA ? processos : MAXIMO_NA_PILHA - 1);
export function metadeDosCodigos(processos: number): Ponto {
  const pilha = Math.min(Math.max(processos, 1), MAXIMO_NA_PILHA);
  return { x: 46 / PX_POR_UNIDADE, y: (pilha * 28) / 2 / PX_POR_UNIDADE };
}

// Onde, ao longo da linha, a pilha de códigos pode ficar: do meio para as pontas, de 4 em 4%. Na
// reta que sai do centro, o meio fica um pouco para fora, longe da caixa do centro.
const doMeioParaAsPontas = (meio: number, ate: number) =>
  Array.from({ length: Math.round(ate / 0.04) * 2 + 1 }, (_, i) => meio + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.04);
const POSICOES_NA_CURVA = doMeioParaAsPontas(0.5, 0.32);
const POSICOES_NA_RETA = doMeioParaAsPontas(0.55, 0.24);
// Quanto a curva entre dois setores do anel se afasta da reta em direção ao centro.
const PROFUNDIDADES = [0.12, 0.2, 0.28, 0.36, 0.44, 0.52, 0.6, 0.7, 0.8];
const FOLGA_DOS_CODIGOS = 4;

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
  const caixaDoCentro: Retangulo = { ...centro, mx: caixaCentro.x, my: caixaCentro.y };
  const caixas = nos.map((p) => ({ ...p, mx: caixaNo.x / 2, my: caixaNo.y / 2 }));

  type Tracado = { caminho: string; ponto: (t: number) => Ponto; porBaixo: number; posicoes: number[] };
  const candidatas = ligacoes
    .filter((l) => (l.a === centroId || onde.has(l.a)) && (l.b === centroId || onde.has(l.b)))
    .map((l): { l: Ligacao; tracados: Tracado[] } => {
      const p0 = lugar(l.a);
      const p2 = lugar(l.b);
      if (l.a === centroId || l.b === centroId) {
        // Do centro ao setor: reta.
        const fora = l.a === centroId ? p2 : p0;
        const ponto = (t: number) => ({ x: centro.x + (fora.x - centro.x) * t, y: centro.y + (fora.y - centro.y) * t });
        return { l, tracados: [{ caminho: `M ${centro.x} ${centro.y} L ${fora.x} ${fora.y}`, ponto, porBaixo: 0, posicoes: POSICOES_NA_RETA }] };
      }
      // Entre dois setores do anel: curvas que saem da reta em direção ao centro, da mais suave à
      // mais funda. Com setores opostos, o meio da reta cai no centro, e a curva desvia para um lado.
      const meio = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
      const rumo = (f: number) => ({ x: meio.x + (centro.x - meio.x) * f, y: meio.y + (centro.y - meio.y) * f });
      const comprimento = Math.hypot(p2.x - p0.x, p2.y - p0.y) || 1;
      const normal = { x: -(p2.y - p0.y) / comprimento, y: (p2.x - p0.x) / comprimento };
      const desvio = Math.max(caixaCentro.x, caixaCentro.y) * 1.1;
      const lado = (s: number) => ({ x: meio.x + normal.x * desvio * s, y: meio.y + normal.y * desvio * s });
      const meios: Ponto[] = [];
      for (const f of PROFUNDIDADES) {
        if (!dentroDe(rumo(f), caixaDoCentro)) meios.push(rumo(f));
        else {
          if (!meios.length) meios.push(lado(1), lado(-1));
          break;
        }
      }
      const obstaculos = [...caixas.filter((q) => q.id !== l.a && q.id !== l.b), caixaDoCentro];
      const tracados = meios.map((m) => {
        // Na curva quadrática, o ponto do meio é (início + fim) / 4 + controle / 2.
        const c = { x: 2 * m.x - meio.x, y: 2 * m.y - meio.y };
        const ponto = (t: number) => ({
          x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t ** 2 * p2.x,
          y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t ** 2 * p2.y,
        });
        let porBaixo = 0;
        for (let t = 0.06; t < 0.95; t += 0.04) if (obstaculos.some((r) => dentroDe(ponto(t), r))) porBaixo++;
        return { caminho: `M ${p0.x} ${p0.y} Q ${c.x} ${c.y} ${p2.x} ${p2.y}`, ponto, porBaixo, posicoes: POSICOES_NA_CURVA };
      });
      return { l, tracados };
    });

  // Curva e lugar dos códigos se escolhem juntos, uma ligação por vez. A pilha não pode encostar nas
  // caixas, nas pilhas já postas nem sair do quadro; entre os lugares livres, vale a curva que menos
  // passa por baixo de outras caixas e, empatando, a mais suave e o lugar mais perto do meio. Sem
  // nenhum lugar livre, fica onde cobre menos.
  const quadro: Retangulo = { x: largura / 2, y: altura / 2, mx: largura / 2, my: altura / 2 };
  type Escolha = { tracado: Tracado; rotulo: Ponto; coberto: number };
  const posicionar = (ordem: typeof candidatas) => {
    const ocupados: Retangulo[] = [...caixas, caixaDoCentro];
    const escolhas = new Map<Ligacao, Escolha>();
    let coberto = 0;
    for (const { l, tracados } of ordem) {
      const metade = metadeDosCodigos(l.processos.length);
      const folga = { mx: metade.x + FOLGA_DOS_CODIGOS, my: metade.y + FOLGA_DOS_CODIGOS };
      let melhor: Escolha | null = null;
      for (const tracado of tracados) {
        for (const t of tracado.posicoes) {
          const rotulo = tracado.ponto(t);
          const foraDoQuadro = 4 * metade.x * metade.y - areaEmComum({ ...rotulo, mx: metade.x, my: metade.y }, quadro);
          const area = ocupados.reduce((soma, r) => soma + areaEmComum({ ...rotulo, ...folga }, r), foraDoQuadro);
          if (!melhor || area < melhor.coberto || (area === melhor.coberto && tracado.porBaixo < melhor.tracado.porBaixo)) {
            melhor = { tracado, rotulo, coberto: area };
          }
        }
      }
      escolhas.set(l, melhor!);
      ocupados.push({ ...melhor!.rotulo, mx: metade.x, my: metade.y });
      coberto += melhor!.coberto;
    }
    return { escolhas, coberto };
  };
  // Quem escolhe primeiro pode tomar o único lugar que servia a outra pilha. Tenta algumas ordens
  // (pilhas maiores primeiro; setores mais próximos, que têm menos espaço, primeiro; e o contrário)
  // e fica com a que deixa menos coisa encostada.
  const distancia = (l: Ligacao) => Math.hypot(lugar(l.a).x - lugar(l.b).x, lugar(l.a).y - lugar(l.b).y);
  const pilha = (l: Ligacao) => metadeDosCodigos(l.processos.length).y;
  const ordens = [
    [...candidatas].sort((a, b) => pilha(b.l) - pilha(a.l) || distancia(a.l) - distancia(b.l)),
    [...candidatas].sort((a, b) => distancia(a.l) - distancia(b.l)),
    [...candidatas].sort((a, b) => pilha(b.l) - pilha(a.l) || distancia(b.l) - distancia(a.l)),
    [...candidatas].sort((a, b) => distancia(b.l) - distancia(a.l)),
  ];
  let resultado = posicionar(ordens[0]);
  for (const ordem of ordens.slice(1)) {
    if (resultado.coberto === 0) break;
    const outro = posicionar(ordem);
    if (outro.coberto < resultado.coberto) resultado = outro;
  }
  const { escolhas } = resultado;

  return {
    largura,
    altura,
    centro,
    nos,
    raios: nos.filter((p) => !comCentro.has(p.id)).map((p) => ({ id: p.id, de: centro, para: p })),
    ligacoes: candidatas.map(({ l }) => {
      const { tracado, rotulo } = escolhas.get(l)!;
      return { ...l, caminho: tracado.caminho, rotulo };
    }),
  };
}
