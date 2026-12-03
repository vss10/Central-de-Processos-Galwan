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

// Um setor e os processos que ficam só nele: não ligam setores, e o mapa os pendura num ramo da
// caixa do setor.
export type Ramo = { setor: string; processos: ProcessoNaLigacao[] };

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

const noMapa = (p: ProcessoResumo): ProcessoNaLigacao => ({
  id: p.id,
  codigo: p.codigo,
  titulo: p.titulo,
  dono: p.setor.id,
  resumo: p.resumo,
  setores: p.numeros.setores.map((s) => s.nome),
});

const outrosSetores = (p: ProcessoResumo) => new Set(p.numeros.setores.map((s) => s.id).filter((id) => id !== p.setor.id));

// Só os processos que a pessoa vê: o percurso de um processo com cadeado não é dela, e ele não liga
// nada no mapa (o setor dono continua contando o processo).
export function ligacoesDoMapa(processos: ProcessoResumo[]): Ligacao[] {
  const pares = new Map<string, Ligacao>();
  for (const p of processos) {
    if (p.restrito || p.arquivado) continue;
    for (const outro of outrosSetores(p)) {
      const [a, b] = [p.setor.id, outro].sort();
      const chave = `${a}|${b}`;
      const ligacao = pares.get(chave) ?? { a, b, processos: [] };
      ligacao.processos.push(noMapa(p));
      pares.set(chave, ligacao);
    }
  }
  return [...pares.values()];
}

// Os processos que não passam por nenhum outro setor, por setor e por código. O com cadeado fica de
// fora pelo mesmo motivo das ligações: quem não o vê não sabe por onde ele passa, e ele pareceria
// de um setor só.
export function ramosDoMapa(processos: ProcessoResumo[]): Ramo[] {
  const porSetor = new Map<string, Ramo>();
  for (const p of processos) {
    if (p.restrito || p.arquivado || outrosSetores(p).size) continue;
    const ramo = porSetor.get(p.setor.id) ?? { setor: p.setor.id, processos: [] };
    ramo.processos.push(noMapa(p));
    porSetor.set(p.setor.id, ramo);
  }
  for (const r of porSetor.values()) r.processos.sort((x, y) => x.codigo.localeCompare(y.codigo, "pt-BR", { numeric: true }));
  return [...porSetor.values()];
}

export const chaveDaLigacao = (l: Pick<Ligacao, "a" | "b">) => `${l.a}|${l.b}`;
export const chaveDoRamo = (r: Pick<Ramo, "setor">) => `ramo:${r.setor}`;

// O percurso inteiro de um ou mais processos no mapa. Como cada processo liga o dono a cada setor
// por onde passa, o percurso são todas as ligações que levam algum deles (não só a apontada) e os
// setores nas pontas dessas ligações; o do processo de um setor só é o ramo dele e o setor.
export function percursoNoMapa(ligacoes: Ligacao[], processoIds: string[], ramos: Ramo[] = []) {
  const processos = new Set(processoIds);
  const leva = (l: { processos: ProcessoNaLigacao[] }) => l.processos.some((p) => processos.has(p.id));
  const doPercurso = ligacoes.filter(leva);
  const ramosDoPercurso = ramos.filter(leva);
  return {
    processos,
    ligacoes: new Set(doPercurso.map(chaveDaLigacao)),
    ramos: new Set(ramosDoPercurso.map(chaveDoRamo)),
    setores: new Set([...doPercurso.flatMap((l) => [l.a, l.b]), ...ramosDoPercurso.map((r) => r.setor)]),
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

// Ramo: os códigos dos processos de um setor só ficam numa fileira fora da caixa, presa a ela por
// um traço curto. O lugar se procura em volta da caixa, de 15 em 15 graus a partir do lado de fora
// do anel e girando até o de dentro, a algumas distâncias dela (o traço médio primeiro). Passar por
// cima de uma linha de processo conta como encostar: cada ponto da linha debaixo da fileira vale
// esta área.
const DESVIOS_DO_RAMO = [0, ...Array.from({ length: 11 }, (_, i) => [(i + 1) * 15, -(i + 1) * 15]).flat(), 180].map((g) => (g * Math.PI) / 180);
const COMPRIMENTOS_DO_RAMO = [24, 18, 32, 12, 42, 54];
const AREA_POR_PONTO_DE_LINHA = 200;
// A fileira cabe no vão entre duas caixas, que a régua do anel (caixaNo) já conta como ocupado; para
// ela, vale a caixa como é desenhada (uns 200 x 64 px, com folga).
const CAIXA_DESENHADA = { mx: 204 / 2 / PX_POR_UNIDADE, my: 68 / 2 / PX_POR_UNIDADE };
// Sem lugar livre para todos os ramos, o anel deixa mais espaço entre as caixas na vertical (abre o
// vão entre as caixas das laterais, onde cabe a fileira) e o quadro ganha margem em cima e embaixo
// (onde cabem os ramos do topo e da base). As combinações vão do menor acréscimo de altura para o
// maior: cada unidade a mais no vão estica o anel umas cinco vezes, a margem conta em dobro.
const AJUSTES_PARA_RAMOS = [0, 11, 22, 33]
  .flatMap((vao) => [0, 18, 36, 54].map((margem) => ({ vao, margem })))
  .sort((a, b) => 5 * a.vao + 2 * a.margem - (5 * b.vao + 2 * b.margem));

// Meia largura e meia altura da fileira de um ramo: até 3 processos, todos os códigos (uns 80px
// cada); com mais, 2 códigos e um "+N" (uns 40px), com 4px entre eles.
export function metadeDoRamo(processos: number): Ponto {
  const codigos = codigosVisiveis(Math.max(processos, 1));
  const mais = processos > codigos;
  const largura = codigos * 80 + (mais ? 40 : 0) + (codigos + (mais ? 1 : 0) - 1) * 4;
  return { x: largura / 2 / PX_POR_UNIDADE, y: 28 / 2 / PX_POR_UNIDADE };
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
  // Traço do setor até a pilha dos processos que ficam só nele.
  ramos: (Ramo & { caminho: string; rotulo: Ponto })[];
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
// do centro em linha reta. Se os setores não couberem no anel, o quadro cresce em altura; se os
// ramos não acharem lugar livre, também (AJUSTES_PARA_RAMOS).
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
    ramos?: Ramo[];
  },
): Desenho {
  const { largura, raioX, centroId, caixaCentro, caixaNo } = opcoes;
  const ordem = ordenarNoAnel(ids, ligacoes);
  const n = ordem.length;
  const inicio = opcoes.inicio ?? -Math.PI / 2;
  const desloc = opcoes.inicio === undefined ? 0.5 : 0;
  // `vao`: espaço a mais entre as caixas na vertical, só para distribuí-las no anel.
  const aneis = new Map<number, { alturaDoAnel: number; pontos: Ponto[] }>();
  const anelCom = (vao: number) => {
    const guardado = aneis.get(vao);
    if (guardado) return guardado;
    const regua = { x: caixaNo.x, y: caixaNo.y + vao };
    let { altura: alturaDoAnel, raioY } = opcoes;
    let anel = pontosNoAnel(n, { x: largura / 2, y: alturaDoAnel / 2 }, raioX, raioY, regua, inicio, desloc);
    // Folga de 10% sobre uma caixa por setor; cada passo estica o anel e o quadro juntos.
    for (let i = 0; i < 30 && anel.volta < n * 1.1; i++) {
      raioY += regua.y / 2;
      alturaDoAnel += regua.y;
      anel = pontosNoAnel(n, { x: largura / 2, y: alturaDoAnel / 2 }, raioX, raioY, regua, inicio, desloc);
    }
    const novo = { alturaDoAnel, pontos: anel.pontos };
    aneis.set(vao, novo);
    return novo;
  };

  let melhor = desenharAjustado(AJUSTES_PARA_RAMOS[0]);
  for (const ajuste of AJUSTES_PARA_RAMOS.slice(1)) {
    if (melhor.cobertoPelosRamos === 0) break;
    const outro = desenharAjustado(ajuste);
    if (outro.cobertoPelosRamos < melhor.cobertoPelosRamos) melhor = outro;
  }
  return melhor.desenho;

  // `margem`: espaço a mais em cima e embaixo do anel.
  function desenharAjustado({ vao, margem }: { vao: number; margem: number }): { desenho: Desenho; cobertoPelosRamos: number } {
    const { alturaDoAnel, pontos } = anelCom(vao);
    const altura = alturaDoAnel + 2 * margem;
    const centro = { x: largura / 2, y: altura / 2 };
    const nos = ordem.map((id, i) => ({ id, x: pontos[i].x, y: pontos[i].y + margem }));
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

    // Ramos, depois das ligações, um setor por vez na ordem do anel: a fileira não encosta nas caixas,
    // no centro, nas pilhas e fileiras já postas nem nas linhas (as das ligações e os traços dos
    // outros ramos).
    const caixasDesenhadas = nos.map((p) => ({ ...p, ...CAIXA_DESENHADA }));
    const ocupados: Retangulo[] = [
      ...caixasDesenhadas,
      caixaDoCentro,
      ...candidatas.map(({ l }) => {
        const metade = metadeDosCodigos(l.processos.length);
        return { ...escolhas.get(l)!.rotulo, mx: metade.x, my: metade.y };
      }),
    ];
    const pontosDeLinha = candidatas.flatMap(({ l }) => {
      const { tracado } = escolhas.get(l)!;
      return Array.from({ length: 49 }, (_, i) => tracado.ponto(0.02 + i * 0.02));
    });
    const ramosNoAnel = (opcoes.ramos ?? [])
      .filter((r) => onde.has(r.setor))
      .sort((x, y) => ordem.indexOf(x.setor) - ordem.indexOf(y.setor));
    let cobertoPelosRamos = 0;
    const ramos = ramosNoAnel.map((r) => {
      const p = onde.get(r.setor)!;
      const metade = metadeDoRamo(r.processos.length);
      const folga = { mx: metade.x + FOLGA_DOS_CODIGOS, my: metade.y + FOLGA_DOS_CODIGOS };
      const caixa = CAIXA_DESENHADA;
      const fora = Math.atan2(p.y - centro.y, p.x - centro.x);
      const outrasCaixas = [...caixasDesenhadas.filter((c) => c.id !== r.setor), caixaDoCentro];
      let escolhido: { rotulo: Ponto; coberto: number } | null = null;
      for (const desvio of DESVIOS_DO_RAMO) {
        const d = { x: Math.cos(fora + desvio), y: Math.sin(fora + desvio) };
        for (const comprimento of COMPRIMENTOS_DO_RAMO) {
          // Até onde andar nesta direção para a pilha ficar `comprimento` além da caixa.
          const passo = Math.min(
            Math.abs(d.x) > 1e-6 ? (caixa.mx + metade.x + comprimento) / Math.abs(d.x) : Infinity,
            Math.abs(d.y) > 1e-6 ? (caixa.my + metade.y + comprimento) / Math.abs(d.y) : Infinity,
          );
          const rotulo = { x: p.x + d.x * passo, y: p.y + d.y * passo };
          const area = { ...rotulo, ...folga };
          const foraDoQuadro = 4 * metade.x * metade.y - areaEmComum({ ...rotulo, mx: metade.x, my: metade.y }, quadro);
          const sobreLinhas = pontosDeLinha.filter((q) => dentroDe(q, area)).length;
          // O traço também não atravessa outra caixa.
          const tracoPorBaixo = [0.45, 0.6, 0.75, 0.9].filter((t) =>
            outrasCaixas.some((c) => dentroDe({ x: p.x + (rotulo.x - p.x) * t, y: p.y + (rotulo.y - p.y) * t }, c)),
          ).length;
          const coberto =
            ocupados.reduce((soma, o) => soma + areaEmComum(area, o), foraDoQuadro) +
            (sobreLinhas + tracoPorBaixo) * AREA_POR_PONTO_DE_LINHA;
          if (!escolhido || coberto < escolhido.coberto) escolhido = { rotulo, coberto };
        }
      }
      const { rotulo, coberto } = escolhido!;
      cobertoPelosRamos += coberto;
      ocupados.push({ ...rotulo, mx: metade.x, my: metade.y });
      for (let t = 0.1; t < 1; t += 0.1) pontosDeLinha.push({ x: p.x + (rotulo.x - p.x) * t, y: p.y + (rotulo.y - p.y) * t });
      // Começa no meio da caixa, que cobre o começo do traço em qualquer escala da página.
      return { ...r, caminho: `M ${p.x} ${p.y} L ${rotulo.x} ${rotulo.y}`, rotulo };
    });

    return {
      cobertoPelosRamos,
      desenho: {
        largura,
        altura,
        centro,
        nos,
        raios: nos.filter((p) => !comCentro.has(p.id)).map((p) => ({ id: p.id, de: centro, para: p })),
        ligacoes: candidatas.map(({ l }) => {
          const { tracado, rotulo } = escolhas.get(l)!;
          return { ...l, caminho: tracado.caminho, rotulo };
        }),
        ramos,
      },
    };
  }
}
