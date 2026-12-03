import { describe, expect, it } from "vitest";
import {
  ESCALA_MAXIMA,
  ESCALA_MINIMA,
  VISTA_INICIAL,
  aproximar,
  arrastar,
  baseNaTelaCheia,
  fatorDaRolagem,
  limitar,
  passaDaJanela,
  porcentagem,
} from "@/lib/zoom";

const base = { largura: 1000, altura: 700 };
const janela = { largura: 1000, altura: 700 };

describe("zoom do mapa", () => {
  it("em 100% o mapa ocupa a janela; afastado, fica centrado", () => {
    expect(limitar(VISTA_INICIAL, base, janela)).toEqual({ escala: 1, x: 0, y: 0 });
    expect(limitar({ escala: 0.5, x: -300, y: 999 }, base, janela)).toEqual({ escala: 0.5, x: 250, y: 175 });
  });

  it("a escala fica entre o mínimo e o máximo", () => {
    expect(limitar({ escala: 10, x: 0, y: 0 }, base, janela).escala).toBe(ESCALA_MAXIMA);
    expect(aproximar(VISTA_INICIAL, 0.01, { x: 500, y: 350 }, base, janela).escala).toBe(ESCALA_MINIMA);
  });

  it("aproximar mantém parado o ponto debaixo do cursor", () => {
    const cursor = { x: 800, y: 300 };
    const v = aproximar(VISTA_INICIAL, 2, cursor, base, janela);
    expect(v.escala).toBe(2);
    // O ponto do mapa que estava no cursor (800, 300) continua no cursor.
    expect(v.x + 800 * v.escala).toBeCloseTo(cursor.x);
    expect(v.y + 300 * v.escala).toBeCloseTo(cursor.y);
  });

  it("afastando com o mapa encostado num canto, não sobra faixa vazia", () => {
    // Em 200%, mostrando o canto de baixo à direita; afasta para 150% com o cursor no canto de cima.
    const v = aproximar({ escala: 2, x: -1000, y: -700 }, 0.75, { x: 0, y: 0 }, base, janela);
    expect(v.escala).toBe(1.5);
    // Só mantendo o ponto do cursor, o mapa sairia da borda direita e de baixo (x -750, y -525).
    expect(v.x).toBe(janela.largura - base.largura * 1.5);
    expect(v.y).toBe(janela.altura - base.altura * 1.5);
  });

  it("arrastar anda com o ponteiro até a borda do mapa, e não além", () => {
    const perto = aproximar(VISTA_INICIAL, 2, { x: 500, y: 350 }, base, janela);
    expect(arrastar(perto, 100, -50, base, janela)).toMatchObject({ x: perto.x + 100, y: perto.y - 50 });
    expect(arrastar(perto, 5000, 5000, base, janela)).toMatchObject({ x: 0, y: 0 });
    expect(arrastar(VISTA_INICIAL, 100, 100, base, janela)).toEqual(VISTA_INICIAL);
  });

  it("só dá para arrastar quando o mapa passa da janela", () => {
    expect(passaDaJanela(VISTA_INICIAL, base, janela)).toBe(false);
    expect(passaDaJanela({ escala: 0.8, x: 0, y: 0 }, base, janela)).toBe(false);
    expect(passaDaJanela({ escala: 1.25, x: 0, y: 0 }, base, janela)).toBe(true);
  });

  it("a rolagem para a frente aproxima e para trás afasta, na mesma medida", () => {
    expect(fatorDaRolagem(-100, 0)).toBeGreaterThan(1);
    expect(fatorDaRolagem(100, 0)).toBeLessThan(1);
    expect(fatorDaRolagem(-100, 0) * fatorDaRolagem(100, 0)).toBeCloseTo(1);
    // No Firefox, 3 linhas valem uns 48 px.
    expect(fatorDaRolagem(3, 1)).toBeCloseTo(fatorDaRolagem(48, 0));
  });

  it("na tela cheia, o mapa inteiro cabe na tela com folga, pelo lado que limitar", () => {
    expect(baseNaTelaCheia({ largura: 1920, altura: 1080 }, 1000 / 710, 32)).toEqual({ largura: (1080 - 64) * (1000 / 710), altura: 1016 });
    expect(baseNaTelaCheia({ largura: 1000, altura: 2000 }, 1000 / 710, 32).largura).toBe(936);
    expect(porcentagem(1.25)).toBe("125%");
  });
});
