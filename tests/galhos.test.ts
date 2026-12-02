import { describe, expect, it } from "vitest";
import { achatar, escolhasAte, passosDepoisDaEscolha, percursoSetores, temBifurcacao, totalDePassos } from "@/lib/arvore";
import { estruturar, montarNos, type EtapaPlana } from "@/lib/montar-arvore";
import type { NoEtapa, SetorMini } from "@/lib/tipos";

const setor = (sigla: string): SetorMini => ({ id: sigla, nome: sigla, slug: sigla.toLowerCase(), sigla, cor: "#000000" });
const COM = setor("COM");
const JUR = setor("JUR");
const FIN = setor("FIN");
const admin = { id: "a", papel: "ADMIN", setorId: COM.id };

let ordem = 0;
const plana = (id: string, extra: Partial<EtapaPlana> = {}): EtapaPlana => ({
  id,
  ordem: ordem++,
  tipo: "TAREFA",
  titulo: id,
  descricao: "",
  responsavel: "",
  prazo: "",
  ferramentas: "",
  aplicacoes: [],
  setor: null,
  subprocessoId: null,
  subprocessoVersao: null,
  anexos: [],
  galhoId: null,
  galhos: [],
  ...extra,
});

// Adesão: tronco comum, depois três caminhos (PF, PJ, permuta) que terminam o processo.
function adesao(): NoEtapa[] {
  ordem = 0;
  const planas = [
    plana("ficha"),
    plana("conferir", { setor: JUR }),
    plana("tipo", {
      tipo: "DECISAO",
      galhos: [
        { id: "pf", titulo: "Pessoa física", descricao: "", ordem: 0 },
        { id: "pj", titulo: "Pessoa jurídica", descricao: "", ordem: 1 },
        { id: "permuta", titulo: "Permuta", descricao: "", ordem: 2 },
      ],
    }),
    plana("cpf", { galhoId: "pf" }),
    plana("contrato-social", { galhoId: "pj", setor: JUR }),
    plana("procuracao", { galhoId: "pj", setor: JUR }),
    plana("cadastro-pj", { galhoId: "pj", setor: FIN }),
  ];
  return montarNos(admin, estruturar(planas), COM, ["adesao"], "vigente", { processos: new Map(), versoes: new Map() });
}

describe("bifurcação", () => {
  it("estrutura o tronco com as etapas de cada caminho dentro da bifurcação", () => {
    const etapas = adesao();
    expect(etapas.map((e) => e.titulo)).toEqual(["ficha", "conferir", "tipo"]);
    expect(etapas[2].galhos.map((g) => [g.titulo, g.etapas.map((e) => e.titulo)])).toEqual([
      ["Pessoa física", ["cpf"]],
      ["Pessoa jurídica", ["contrato-social", "procuracao", "cadastro-pj"]],
      ["Permuta", []],
    ]);
    expect(temBifurcacao(etapas)).toBe(true);
  });

  it("sem escolha, os passos seguem o primeiro caminho", () => {
    expect(achatar(adesao()).map((p) => p.numeracao)).toEqual(["1", "2", "3", "3A.1"]);
  });

  it("com escolha, seguem o caminho escolhido, numerados 3B.1, 3B.2…", () => {
    const passos = achatar(adesao(), { tipo: "pj" });
    expect(passos.map((p) => `${p.numeracao} ${p.no.titulo}`)).toEqual([
      "1 ficha",
      "2 conferir",
      "3 tipo",
      "3B.1 contrato-social",
      "3B.2 procuracao",
      "3B.3 cadastro-pj",
    ]);
    expect(passos[3].galhos).toEqual([{ decisaoId: "tipo", galhoId: "pj", letra: "B", titulo: "Pessoa jurídica" }]);
    expect(percursoSetores(passos).map((t) => t.setor.sigla)).toEqual(["COM", "JUR", "COM", "JUR", "FIN"]);
  });

  it("acha pela numeração os caminhos que levam a uma etapa", () => {
    const etapas = adesao();
    expect(escolhasAte(etapas, "3B.2")).toEqual({ tipo: "pj" });
    expect(escolhasAte(etapas, "2")).toEqual({});
    const passos = achatar(etapas, escolhasAte(etapas, "3B.2"), { pararSemEscolha: true });
    expect(passos.findIndex((p) => p.numeracao === "3B.2")).toBe(4);
  });

  it("caminho sem etapas próprias termina na bifurcação", () => {
    expect(achatar(adesao(), { tipo: "permuta" }).map((p) => p.numeracao)).toEqual(["1", "2", "3"]);
  });

  it("no modo passo a passo, para na bifurcação até a escolha", () => {
    const passos = achatar(adesao(), {}, { pararSemEscolha: true });
    expect(passos.map((p) => p.numeracao)).toEqual(["1", "2", "3"]);
    expect(passos[2].no.tipo).toBe("DECISAO");
  });

  it("antes da escolha, o total vai do caminho mais curto ao mais longo", () => {
    const etapas = adesao();
    expect(totalDePassos(etapas)).toEqual({ min: 3, max: 6 });
    expect(totalDePassos(etapas, { tipo: "pf" })).toEqual({ min: 4, max: 4 });
    expect(totalDePassos(etapas, { tipo: "pj" })).toEqual({ min: 6, max: 6 });
    expect(totalDePassos(etapas, { tipo: "pj" }).max).toBe(achatar(etapas, { tipo: "pj" }).length);
  });

  it("antes da escolha, prevê só as etapas em que os caminhos se juntam", () => {
    ordem = 0;
    const planas = [
      plana("inicio"),
      plana("d", { tipo: "DECISAO", galhos: [{ id: "a", titulo: "A", descricao: "", ordem: 0 }, { id: "b", titulo: "B", descricao: "", ordem: 1 }] }),
      plana("so-a", { galhoId: "a" }),
      plana("so-b", { galhoId: "b" }),
      plana("fim", { setor: JUR }),
    ];
    const etapas = montarNos(admin, estruturar(planas), COM, ["p"], "vigente", { processos: new Map(), versoes: new Map() });
    const ate = achatar(etapas, {}, { pararSemEscolha: true }).length;
    expect(passosDepoisDaEscolha(etapas, {}, ate).map((p) => p.numeracao)).toEqual(["3"]);
    expect(totalDePassos(etapas)).toEqual({ min: 4, max: 4 });
    expect(passosDepoisDaEscolha(adesao(), {}, 3)).toEqual([]);
  });

  it("depois dos caminhos, o processo continua no tronco", () => {
    ordem = 0;
    const planas = [
      plana("inicio"),
      plana("d", { tipo: "DECISAO", galhos: [{ id: "a", titulo: "A", descricao: "", ordem: 0 }, { id: "b", titulo: "B", descricao: "", ordem: 1 }] }),
      plana("so-a", { galhoId: "a" }),
      plana("so-b", { galhoId: "b" }),
      plana("fim"),
    ];
    const etapas = montarNos(admin, estruturar(planas), COM, ["p"], "vigente", { processos: new Map(), versoes: new Map() });
    expect(achatar(etapas, { d: "b" }).map((p) => `${p.numeracao} ${p.no.titulo}`)).toEqual(["1 inicio", "2 d", "2B.1 so-b", "3 fim"]);
  });
});
