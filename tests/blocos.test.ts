import { describe, expect, it } from "vitest";
import { dividir, inserirEm, juntar, limparLegenda, normalizar, semPrintPendente, type Bloco } from "@/lib/blocos";

const A = "a".repeat(32);
const B = "b".repeat(32);
let n = 0;
const novoId = () => `id${++n}`;
const forma = (bs: Bloco[]) => bs.map((b) => (b.tipo === "texto" ? `t:${b.texto}` : b.tipo === "print" ? `p:${b.chave[0]}:${b.legenda}` : "enviando"));

describe("texto salvo ↔ blocos do editor", () => {
  it("cada linha de print vira um bloco, e o texto volta igual ao salvar", () => {
    const md = `1. Clique em Anexar:\n![Botão Anexar](/api/imagens/${A})\n2. Preencha o nome\n\n![](/api/imagens/${B})`;
    const blocos = dividir(md, novoId);
    expect(forma(blocos)).toEqual(["t:1. Clique em Anexar:", "p:a:Botão Anexar", "t:2. Preencha o nome\n", "p:b:", "t:"]);
    expect(juntar(blocos)).toBe(md);
  });

  it("texto sem print fica num bloco só; texto vazio também", () => {
    expect(forma(dividir("só texto\ncom duas linhas", novoId))).toEqual(["t:só texto\ncom duas linhas"]);
    expect(forma(dividir("", novoId))).toEqual(["t:"]);
  });

  it("dois prints seguidos ganham um trecho de texto vazio entre eles", () => {
    const md = `![](/api/imagens/${A})\n![](/api/imagens/${B})`;
    expect(forma(dividir(md, novoId))).toEqual(["t:", "p:a:", "t:", "p:b:", "t:"]);
    expect(juntar(dividir(md, novoId))).toBe(md);
  });

  it("print no meio de uma frase continua como texto (não é gerado pelo editor)", () => {
    expect(forma(dividir(`Clique ![x](/api/imagens/${A}) aqui`, novoId))).toEqual([`t:Clique ![x](/api/imagens/${A}) aqui`]);
  });
});

describe("colar print no meio do texto", () => {
  it("divide o trecho no ponto do cursor", () => {
    const [t] = dividir("Clique em Anexar:\nDepois salve.", novoId);
    const novo: Bloco = { id: "img", tipo: "print", chave: A, legenda: "" };
    const pos = "Clique em Anexar:\n".length;
    const bs = inserirEm([t], t.id, pos, [novo], novoId);
    expect(forma(bs)).toEqual(["t:Clique em Anexar:", "p:a:", "t:Depois salve."]);
    expect(juntar(bs)).toBe(`Clique em Anexar:\n![](/api/imagens/${A})\nDepois salve.`);
  });

  it("vários prints de uma vez ficam em sequência", () => {
    const [t] = dividir("fim", novoId);
    const bs = inserirEm([t], t.id, Infinity, [
      { id: "1", tipo: "print", chave: A, legenda: "" },
      { id: "2", tipo: "print", chave: B, legenda: "" },
    ], novoId);
    expect(forma(bs)).toEqual(["t:fim", "p:a:", "t:", "p:b:", "t:"]);
  });

  it("enquanto sobe, o print vira um marcador que impede salvar", () => {
    const [t] = dividir("", novoId);
    const bs = inserirEm([t], t.id, 0, [{ id: "x1", tipo: "enviando", previa: "blob:..." }], novoId);
    expect(juntar(bs)).toContain("(enviando print x1");
  });
});

describe("remover print e legenda", () => {
  it("ao remover um print, os trechos de texto em volta se juntam", () => {
    const bs = dividir(`antes\n![](/api/imagens/${A})\ndepois`, novoId);
    const sem = normalizar(bs.filter((b) => b.tipo !== "print"), novoId);
    expect(forma(sem)).toEqual(["t:antes\ndepois"]);
  });

  it("print removido sai do texto salvo, mas fica no lugar para desfazer", () => {
    const bs = dividir(`antes\n![x](/api/imagens/${A})\ndepois`, novoId);
    const removido = bs.map((b) => (b.tipo === "print" ? { ...b, tipo: "removido" as const } : b));
    expect(juntar(removido)).toBe("antes\ndepois");
    expect(normalizar(removido, novoId).map((b) => b.tipo)).toEqual(["texto", "removido", "texto"]);
    const desfeito = removido.map((b) => (b.tipo === "removido" ? { ...b, tipo: "print" as const } : b));
    expect(juntar(desfeito)).toBe(`antes\n![x](/api/imagens/${A})\ndepois`);
  });

  it("print que falhou ao subir vira um marcador que impede salvar", () => {
    const [t] = dividir("", novoId);
    const bs = inserirEm([t], t.id, 0, [{ id: "f1", tipo: "falhou", previa: "blob:...", erro: "Sem conexão." }], novoId);
    expect(juntar(bs)).toContain("(print não enviado f1");
  });

  it("marcador de print pendente que volta ao editor sem a prévia sai do texto, sem virar texto cru", () => {
    const [t] = dividir("antes\ndepois", novoId);
    const pendentes = inserirEm(
      inserirEm([t], t.id, "antes\n".length, [{ id: "f1", tipo: "falhou", previa: "blob:...", erro: "Sem conexão." }], novoId),
      t.id,
      0,
      [{ id: "e1", tipo: "enviando", previa: "blob:..." }],
      novoId,
    );
    const salvo = juntar(pendentes);
    expect(salvo).toContain("(print não enviado f1");
    expect(salvo).toContain("(enviando print e1");
    expect(semPrintPendente(salvo)).toBe("antes\ndepois");
    expect(forma(dividir(salvo, novoId))).toEqual(["t:antes\ndepois"]);
  });

  it("texto que só cita o marcador no meio da linha continua como está", () => {
    const md = "Se aparecer (print não enviado …), tente de novo.";
    expect(semPrintPendente(md)).toBe(md);
  });

  it("legenda não pode quebrar a sintaxe", () => {
    expect(limparLegenda("Botão [Salvar]\nfim")).toBe("Botão  Salvar  fim");
  });
});
