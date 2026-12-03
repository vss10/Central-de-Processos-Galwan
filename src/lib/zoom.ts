// Zoom do mapa: a escala e o deslocamento (em px, a partir do canto da janela que recorta o mapa).
// Contas puras; quem lê o mouse e desenha é components/mapa/ZoomDoMapa.

export const ESCALA_MINIMA = 0.5;
export const ESCALA_MAXIMA = 3;
export const PASSO_DOS_BOTOES = 1.25;

export type Vista = { escala: number; x: number; y: number };
export type Tamanho = { largura: number; altura: number };
type Ponto = { x: number; y: number };

export const VISTA_INICIAL: Vista = { escala: 1, x: 0, y: 0 };

const prender = (escala: number) => Math.min(ESCALA_MAXIMA, Math.max(ESCALA_MINIMA, escala));

// Em cada eixo: se o mapa (a base vezes a escala) cabe na janela, fica centrado; se passa dela, anda
// até a borda e não além, para nunca sobrar faixa vazia de um lado com mapa escondido do outro.
export function limitar(v: Vista, base: Tamanho, janela: Tamanho): Vista {
  const escala = prender(v.escala);
  const eixo = (posicao: number, conteudo: number, espaco: number) =>
    conteudo <= espaco ? (espaco - conteudo) / 2 : Math.min(0, Math.max(espaco - conteudo, posicao));
  return { escala, x: eixo(v.x, base.largura * escala, janela.largura), y: eixo(v.y, base.altura * escala, janela.altura) };
}

// Muda a escala sem tirar do lugar o que está debaixo de `ponto` (o cursor; nos botões, o meio da
// janela).
export function aproximar(v: Vista, fator: number, ponto: Ponto, base: Tamanho, janela: Tamanho): Vista {
  const escala = prender(v.escala * fator);
  const noMapa = { x: (ponto.x - v.x) / v.escala, y: (ponto.y - v.y) / v.escala };
  return limitar({ escala, x: ponto.x - noMapa.x * escala, y: ponto.y - noMapa.y * escala }, base, janela);
}

export const arrastar = (v: Vista, dx: number, dy: number, base: Tamanho, janela: Tamanho) =>
  limitar({ ...v, x: v.x + dx, y: v.y + dy }, base, janela);

// Só dá para arrastar quando o mapa passa da janela em algum eixo.
export const passaDaJanela = (v: Vista, base: Tamanho, janela: Tamanho) =>
  base.largura * v.escala > janela.largura + 0.5 || base.altura * v.escala > janela.altura + 0.5;

// Rolagem com Ctrl (a pinça do touchpad também chega assim): proporcional ao quanto a roda andou.
// No Firefox a roda conta em linhas (deltaMode 1), de uns 16 px cada.
export const fatorDaRolagem = (deltaY: number, deltaMode: number) => Math.exp(-deltaY * (deltaMode === 1 ? 16 : 1) * 0.0015);

// Na tela cheia, o mapa inteiro cabe na tela, com uma folga em volta.
export function baseNaTelaCheia(janela: Tamanho, proporcao: number, folga: number): Tamanho {
  const largura = Math.max(0, Math.min(janela.largura - 2 * folga, (janela.altura - 2 * folga) * proporcao));
  return { largura, altura: largura / proporcao };
}

export const porcentagem = (escala: number) => `${Math.round(escala * 100)}%`;
