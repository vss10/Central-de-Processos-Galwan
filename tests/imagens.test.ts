import { describe, expect, it } from "vitest";
import { chaveDaUrl, chavesCitadas, tipoDaImagem, urlImagem } from "@/lib/imagens";
import { previaTexto } from "@/lib/texto";

const A = "a".repeat(32);
const B = "b".repeat(32);

describe("referências de print no texto", () => {
  it("acha cada print citado uma vez, em qualquer campo", () => {
    const textos = [`1. Clique em Salvar\n![Botão Salvar](${urlImagem(A)})`, `![](${urlImagem(B)}) e de novo ![x](${urlImagem(A)})`];
    expect(chavesCitadas(textos).sort()).toEqual([A, B]);
    expect(chavesCitadas([textos[1]])).toHaveLength(2);
  });

  it("texto com milhares de '![' sem fechar não trava a busca", () => {
    const armadilha = "![".repeat(200_000) + `![ok](${urlImagem(A)})` + "![](".repeat(200_000);
    const inicio = performance.now();
    expect(chavesCitadas([armadilha])).toEqual([A]);
    expect(performance.now() - inicio).toBeLessThan(500);
  });

  it("ignora imagens de outros endereços e chaves malformadas", () => {
    expect(chavesCitadas(["![](https://site.com/a.png)", "![](/api/imagens/123)", `[link](${urlImagem(A)})`])).toEqual([]);
    expect(chaveDaUrl("https://site.com/api/imagens/" + A)).toBeNull();
    expect(chaveDaUrl(urlImagem(A))).toBe(A);
  });

  it("a prévia dos cartões troca o print por '(ver print)', colado ao texto que o anuncia", () => {
    expect(previaTexto(`Clique em Anexar:\n![Botão](${urlImagem(A)})\nDepois salve.`)).toBe("Clique em Anexar (ver print) · Depois salve.");
    expect(previaTexto(`Telas:\n\n![](${urlImagem(A)})\n![](${urlImagem(B)})`)).toBe("Telas (ver print)");
  });
});

describe("tipo da imagem pelos primeiros bytes", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);

  it("reconhece PNG, JPG, GIF e WebP", () => {
    expect(tipoDaImagem(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(tipoDaImagem(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(tipoDaImagem(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toBe("image/gif");
    expect(tipoDaImagem(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe("image/webp");
  });

  it("recusa SVG e qualquer outro conteúdo", () => {
    expect(tipoDaImagem(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(tipoDaImagem(new TextEncoder().encode("%PDF-1.7"))).toBeNull();
  });
});
