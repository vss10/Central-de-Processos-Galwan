import { describe, expect, it } from "vitest";
import {
  ajusteDoEvento,
  avisoRestrito,
  contagemEtapas,
  contarTarefas,
  fraseDoEvento,
  juntarComE,
  partesRealce,
  trechoEmVolta,
} from "@/lib/texto";

describe("textos do percurso", () => {
  it("junta nomes com vírgula e 'e'", () => {
    expect(juntarComE([])).toBe("");
    expect(juntarComE(["Jurídico"])).toBe("Jurídico");
    expect(juntarComE(["Comercial", "Jurídico", "Financeiro"])).toBe("Comercial, Jurídico e Financeiro");
  });

  it("não diz '1 etapa' quando a etapa é um subprocesso restrito", () => {
    expect(contagemEtapas(1, 0)).toBe("1 etapa");
    expect(contagemEtapas(4, 0)).toBe("4 etapas");
    expect(contagemEtapas(0, 1)).toBe("etapas restritas");
    expect(contagemEtapas(2, 1)).toBe("2 etapas e outras restritas");
  });

  it("conta os itens da lista de tarefas, fora dos blocos de código", () => {
    expect(contarTarefas("- [ ] Dados pessoais\n- [x] Fração ideal\n* [ ] Contato")).toBe(3);
    expect(contarTarefas("Texto sem lista\n- item comum")).toBe(0);
    expect(contarTarefas("```\n- [ ] exemplo\n```\n1. [ ] Assinar")).toBe(1);
  });

  it("monta a frase da atividade pelo tipo do evento, com a nota só até o fim da primeira frase", () => {
    expect(fraseDoEvento("CRIOU", "documentou o processo")).toEqual({ verbo: "documentou", complemento: "", nota: "", tituloNaFrase: true });
    const versao = fraseDoEvento("NOVA_VERSAO", "registrou a versão 2: A minuta passou a ser gerada pelo Claude.");
    expect(versao.verbo).toBe("registrou a versão 2 de");
    expect(versao.nota).toBe("A minuta passou a ser gerada pelo Claude.");
    const longa = fraseDoEvento(
      "NOVA_VERSAO",
      "registrou a versão 3: A minuta passou a ser gerada pelo Claude com a skill de minuta de adesão. A redação final continua com o Jurídico.",
    );
    expect(longa.nota).toBe("A minuta passou a ser gerada pelo Claude com a skill de minuta de adesão.");
    // O registro de atividades guarda a nota inteira.
    expect(fraseDoEvento("NOVA_VERSAO", "registrou a versão 3: Uma frase. Outra frase.", true).nota).toBe("Uma frase. Outra frase.");
    expect(fraseDoEvento("NOVA_VERSAO", "registrou a versão 4: Passou a usar o modelo de ficha 2.1").nota).toBe(
      "Passou a usar o modelo de ficha 2.1",
    );
    expect(fraseDoEvento("NOVA_VERSAO", "registrou a versão 5").nota).toBe("");
    expect(fraseDoEvento("ACESSO", "compartilhou com Jurídico, Obra").complemento).toBe(" com Jurídico, Obra");
    expect(fraseDoEvento("ACESSO", "tornou o processo público para toda a Galwan")).toMatchObject({ verbo: "abriu", complemento: " para toda a Galwan" });
    expect(fraseDoEvento("ACESSO", "abriu o processo para toda a Galwan")).toMatchObject({ verbo: "abriu", complemento: " para toda a Galwan" });
    expect(fraseDoEvento("RESPONSAVEL", "passou a responsabilidade de Ana para Bia")).toMatchObject({
      verbo: "passou a responsabilidade de",
      complemento: " para Bia",
      nota: "Antes, com Ana.",
    });
    expect(fraseDoEvento("OUTRO", "fez algo")).toMatchObject({ verbo: "fez algo", tituloNaFrase: false });
  });

  it("lê o título e o resumo mudados sem nova versão, com o valor de antes", () => {
    const renomeou = "renomeou o processo, que se chamava “Contrato “padrão” de obra”";
    expect(ajusteDoEvento("RENOMEOU", renomeou)).toEqual({ campo: "titulo", antes: "Contrato “padrão” de obra" });
    expect(fraseDoEvento("RENOMEOU", renomeou)).toMatchObject({ verbo: "renomeou", nota: "Antes se chamava “Contrato “padrão” de obra”." });
    expect(ajusteDoEvento("RESUMO", "alterou o resumo, que era “Linha 1\nLinha 2”")).toEqual({ campo: "resumo", antes: "Linha 1\nLinha 2" });
    expect(ajusteDoEvento("RESUMO", "alterou o resumo, que estava vazio")).toEqual({ campo: "resumo", antes: "" });
    expect(fraseDoEvento("RESUMO", "alterou o resumo, que estava vazio")).toMatchObject({ verbo: "alterou o resumo de", tituloNaFrase: true });
    expect(ajusteDoEvento("ACESSO", renomeou)).toBeNull();
  });

  it("escreve o processo oculto e os pedidos de acesso como frases", () => {
    expect(fraseDoEvento("ACESSO", "ocultou o processo dos outros setores")).toMatchObject({ verbo: "ocultou", complemento: " dos outros setores", nota: "" });
    expect(fraseDoEvento("ACESSO", "ocultou o processo dos outros setores e compartilhou com Obra, RH")).toMatchObject({
      verbo: "ocultou",
      nota: "Compartilhado com Obra, RH.",
    });
    expect(fraseDoEvento("PEDIU_ACESSO", "pediu acesso para o setor Financeiro")).toMatchObject({
      verbo: "pediu acesso a",
      complemento: " para o setor Financeiro",
      tituloNaFrase: true,
    });
    expect(fraseDoEvento("ACESSO", "liberou o acesso ao setor Financeiro, a pedido de Ana Lima")).toMatchObject({
      verbo: "liberou",
      complemento: " para o setor Financeiro",
      nota: "A pedido de Ana Lima.",
    });
    expect(fraseDoEvento("ACESSO", "recusou o pedido de acesso do setor Financeiro, feito por Ana Lima")).toMatchObject({
      verbo: "recusou o pedido de acesso a",
      nota: "Feito por Ana Lima.",
    });
  });

  it("orienta a pedir acesso, que vai para o responsável e o gestor do setor dono", () => {
    expect(avisoRestrito("Jurídico", "JUR-001")).toBe(
      "O setor Jurídico conduz esta parte (JUR-001). Para ver as etapas, peça acesso: o pedido vai para o responsável e o gestor do setor Jurídico.",
    );
    expect(avisoRestrito("Jurídico")).toContain("gestor do setor Jurídico");
  });

  it("na parte oculta só diz de quem é, sem convidar a pedir", () => {
    const aviso = avisoRestrito("Jurídico", undefined, true);
    expect(aviso).toBe("O setor Jurídico conduz esta parte, que não é aberta a outros setores.");
    expect(aviso).not.toContain("peça");
  });
});

describe("realce da busca", () => {
  it("marca o termo sem olhar acento nem caixa, e devolve o texto original", () => {
    expect(partesRealce("Adesão ao condomínio", ["adesao"])).toEqual([
      { texto: "Adesão", realce: true },
      { texto: " ao condomínio", realce: false },
    ]);
    expect(partesRealce("Minuta e MINUTA", ["minuta"]).filter((p) => p.realce).map((p) => p.texto)).toEqual(["Minuta", "MINUTA"]);
    expect(partesRealce("sem nada", ["xyz"])).toEqual([{ texto: "sem nada", realce: false }]);
  });

  it("mostra o pedaço do resumo em volta do termo", () => {
    const longo = `${"a".repeat(200)} gerar a minuta com o Claude ${"b".repeat(200)}`;
    const trecho = trechoEmVolta(longo, ["minuta"], 60);
    expect(trecho).toContain("minuta");
    expect(trecho.startsWith("…")).toBe(true);
    expect(trechoEmVolta("curto com minuta", ["minuta"])).toBe("curto com minuta");
    expect(trechoEmVolta("sem o termo", ["minuta"])).toBe("");
  });
});
