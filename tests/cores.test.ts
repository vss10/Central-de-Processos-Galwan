import { describe, expect, it } from "vitest";
import { PALETA_SETORES, estiloSetor, textoSobre } from "@/lib/cores";

describe("cor de setor", () => {
  it("põe azul-profundo sobre as cores claras e branco sobre as escuras", () => {
    expect(textoSobre("#29a3d9")).toBe("var(--azul-profundo)");
    expect(textoSobre("#21ab73")).toBe("var(--azul-profundo)");
    expect(textoSobre("#d98a14")).toBe("var(--azul-profundo)");
    expect(textoSobre("#4a6fa5")).toBe("var(--branco)");
    expect(textoSobre("#5F7724")).toBe("var(--branco)");
  });

  it("fica com o que contrasta mais quando nenhum dos dois chega a 4,5:1", () => {
    // #797979: 4,4:1 com branco e 3,7:1 com azul-profundo.
    expect(textoSobre("#797979")).toBe("var(--branco)");
  });

  it("não oferece as cores da interface como cor de setor", () => {
    const cores = PALETA_SETORES.map((c) => c.cor);
    expect(cores).not.toContain("#1c3b66");
    expect(cores).not.toContain("#002142");
    expect(cores).not.toContain("#a90a12");
  });

  it("não repete cor nem nome na paleta e deixa a sigla legível em todas as cores", () => {
    // Contraste da WCAG 2 calculado aqui mesmo, para conferir o código sem depender dele.
    const luz = (cor: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(cor.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contraste = (a: string, b: string) => {
      const [claro, escuro] = [luz(a), luz(b)].sort((x, y) => y - x);
      return (claro + 0.05) / (escuro + 0.05);
    };
    const cores = PALETA_SETORES.map((c) => c.cor.toLowerCase());
    expect(new Set(cores).size).toBe(cores.length);
    expect(new Set(PALETA_SETORES.map((c) => c.nome)).size).toBe(cores.length);
    for (const cor of cores) {
      const texto = textoSobre(cor) === "var(--branco)" ? "#ffffff" : "#002142";
      expect(contraste(cor, texto), cor).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("só calcula a cor do texto quando a cor do setor é um hexadecimal", () => {
    expect(estiloSetor("#29a3d9")).toEqual({ "--c": "#29a3d9", "--c-texto": "var(--azul-profundo)", "--c-peso": "1.6" });
    expect(estiloSetor("var(--verde)")).toEqual({ "--c": "var(--verde)", "--c-peso": "1" });
  });

  it("carrega mais a tinta das cores claras, as que pedem texto azul-profundo", () => {
    expect(estiloSetor("#21ab73")).toMatchObject({ "--c-peso": "1.6" });
    expect(estiloSetor("#d98a14")).toMatchObject({ "--c-peso": "1.6" });
    expect(estiloSetor("#4a6fa5")).toMatchObject({ "--c-peso": "1" });
    expect(estiloSetor("#b83f7a")).toMatchObject({ "--c-peso": "1" });
  });
});
