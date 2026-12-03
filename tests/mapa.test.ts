import { describe, expect, it } from "vitest";
import {
  chaveDoRamo,
  desenharMapa,
  ligacoesDoMapa,
  metadeDoRamo,
  metadeDosCodigos,
  nosDoMapa,
  ordenarNoAnel,
  percursoNoMapa,
  ramosDoMapa,
  resumoDoSetor,
  type Ligacao,
  type Ramo,
} from "@/lib/mapa";
import type { ProcessoResumo, SetorMini } from "@/lib/tipos";

const setor = (sigla: string): SetorMini => ({ id: sigla, nome: sigla, slug: sigla.toLowerCase(), sigla, cor: "#000000" });
const [COM, JUR, FIN, OBR, SUP, RH, TI] = ["COM", "JUR", "FIN", "OBR", "SUP", "RH", "TI"].map(setor);

let n = 0;
function processo(dono: SetorMini, passaPor: SetorMini[] = [], extra: Partial<ProcessoResumo> = {}): ProcessoResumo {
  n++;
  return {
    id: `p${n}`,
    codigo: `${dono.sigla}-${String(n).padStart(3, "0")}`,
    titulo: `Processo ${n}`,
    resumo: "",
    tags: [],
    visibilidade: "PUBLICO",
    arquivado: false,
    exemplo: false,
    setor: dono,
    responsavel: { id: "r", nome: "R" },
    versao: 1,
    atualizadoEm: "2026-12-01T00:00:00.000Z",
    compartilhadoCom: [],
    numeros: { etapas: { min: 1, max: 1 }, restritos: 0, setores: [dono, ...passaPor], trechos: [] },
    restrito: false,
    ...extra,
  };
}

describe("o que cada setor mostra no mapa", () => {
  it("resume o que é do setor; sem nada próprio, o que ele faz nos processos dos outros", () => {
    expect(resumoDoSetor({ processos: 1, aplicacoes: 1, mantem: 0, participa: 3 })).toBe("1 processo · 1 aplicação");
    expect(resumoDoSetor({ processos: 0, aplicacoes: 2, mantem: 0, participa: 0 })).toBe("2 aplicações");
    expect(resumoDoSetor({ processos: 0, aplicacoes: 0, mantem: 0, participa: 2 })).toBe("participa de 2 processos");
    expect(resumoDoSetor({ processos: 0, aplicacoes: 0, mantem: 0, participa: 0 })).toBe("nada cadastrado ainda");
    expect(resumoDoSetor({ processos: 0, aplicacoes: 0, mantem: 1, participa: 2 })).toBe("mantém 1 aplicação");
    expect(resumoDoSetor({ processos: 2, aplicacoes: 0, mantem: 3, participa: 0 })).toBe("2 processos · mantém 3 aplicações");
  });

  it("conta os processos com cadeado do dono, mas só os visíveis dizem por onde passam", () => {
    const restrito = processo(JUR, [], { restrito: true, numeros: { etapas: { min: 0, max: 0 }, restritos: 1, setores: [JUR], trechos: [] } });
    const visivel = processo(COM, [JUR, FIN]);
    const nos = nosDoMapa([COM, JUR, FIN, OBR], [restrito, visivel], [{ usadaPor: [FIN], mantidaPor: FIN }], OBR.id);
    const de = (s: SetorMini) => nos.find((x) => x.setor.id === s.id)!;
    expect(de(JUR)).toMatchObject({ processos: 1, participa: 1, aplicacoes: 0, meu: false });
    expect(de(FIN)).toMatchObject({ processos: 0, participa: 1, aplicacoes: 1 });
    expect(de(OBR)).toMatchObject({ processos: 0, participa: 0, meu: true });
  });

  it("a aplicação conta para cada setor que usa; o setor que mantém conta à parte", () => {
    const aplicacoes = [
      { usadaPor: [FIN], mantidaPor: TI },
      { usadaPor: [TI], mantidaPor: TI },
      { usadaPor: [COM, FIN], mantidaPor: TI },
    ];
    const nos = nosDoMapa([COM, FIN, TI], [], aplicacoes, FIN.id);
    const de = (s: SetorMini) => nos.find((x) => x.setor.id === s.id)!;
    expect(de(FIN)).toMatchObject({ aplicacoes: 2, mantem: 0 });
    expect(de(COM)).toMatchObject({ aplicacoes: 1, mantem: 0 });
    expect(de(TI)).toMatchObject({ aplicacoes: 1, mantem: 2 });
  });
});

describe("ligações entre setores", () => {
  it("junta os processos de um par nos dois sentidos, sem repetir o setor por onde passa duas vezes", () => {
    const a = processo(COM, [JUR, JUR]);
    const b = processo(JUR, [COM]);
    const ligacoes = ligacoesDoMapa([a, b]);
    expect(ligacoes).toHaveLength(1);
    expect(ligacoes[0].processos.map((p) => [p.codigo, p.dono])).toEqual([
      [a.codigo, COM.id],
      [b.codigo, JUR.id],
    ]);
  });

  it("processo com cadeado ou arquivado não liga ninguém", () => {
    const restrito = processo(COM, [JUR], { restrito: true });
    const arquivado = processo(COM, [FIN], { arquivado: true });
    expect(ligacoesDoMapa([restrito, arquivado])).toEqual([]);
  });

  it("um processo que passa por três setores liga o dono a cada um deles", () => {
    const p = processo(SUP, [OBR, RH]);
    const pares = ligacoesDoMapa([p]).map((l) => [l.a, l.b].sort().join("-"));
    expect(pares.sort()).toEqual(["OBR-SUP", "RH-SUP"]);
  });

  it("leva o resumo e os setores do percurso, para o balão", () => {
    const p = processo(SUP, [OBR, RH], { resumo: "Da solicitação ao pedido de compra." });
    const [l] = ligacoesDoMapa([p]);
    expect(l.processos[0]).toMatchObject({ resumo: "Da solicitação ao pedido de compra.", setores: ["SUP", "OBR", "RH"] });
  });
});

describe("percurso em destaque", () => {
  const ordenado = (chaves: Set<string>) => [...chaves].sort();

  it("pega todas as ligações do processo, não só a apontada", () => {
    const longo = processo(COM, [FIN, JUR]);
    const outro = processo(COM, [FIN]);
    const alheio = processo(SUP, [OBR]);
    const percurso = percursoNoMapa(ligacoesDoMapa([longo, outro, alheio]), [longo.id]);
    expect(ordenado(percurso.ligacoes)).toEqual(["COM|FIN", "COM|JUR"]);
    expect(ordenado(percurso.setores)).toEqual(["COM", "FIN", "JUR"]);
  });

  it("com vários processos (uma linha com mais de um), junta os percursos de todos", () => {
    const a = processo(COM, [FIN]);
    const b = processo(FIN, [COM, RH]);
    const percurso = percursoNoMapa(ligacoesDoMapa([a, b]), [a.id, b.id]);
    expect(ordenado(percurso.ligacoes)).toEqual(["COM|FIN", "FIN|RH"]);
    expect(ordenado(percurso.setores)).toEqual(["COM", "FIN", "RH"]);
  });
});

describe("ordem no anel", () => {
  const ligar = (a: string, b: string): Ligacao => ({ a, b, processos: [{ id: `${a}${b}`, codigo: "X-001", titulo: "", dono: a, resumo: "", setores: [] }] });

  it("põe os setores ligados lado a lado e os soltos depois, na ordem original", () => {
    const ids = ["COM", "JUR", "FIN", "OBR", "SUP", "RH"];
    const ordem = ordenarNoAnel(ids, [ligar("COM", "SUP"), ligar("SUP", "OBR")]);
    expect([...ordem].sort()).toEqual([...ids].sort());
    const vizinhos = (x: string, y: string) => Math.abs(ordem.indexOf(x) - ordem.indexOf(y)) === 1;
    expect(vizinhos("COM", "SUP")).toBe(true);
    expect(vizinhos("SUP", "OBR")).toBe(true);
    expect(ordem.slice(3)).toEqual(["JUR", "FIN", "RH"]);
  });

  it("sem ligações, mantém a ordem original", () => {
    expect(ordenarNoAnel(["A", "B", "C"], [])).toEqual(["A", "B", "C"]);
  });
});

describe("desenho", () => {
  const opcoes = { largura: 1000, altura: 600, raioX: 400, raioY: 232, caixaCentro: { x: 130, y: 62 }, caixaNo: { x: 225, y: 88 } };
  const separados = (nos: { x: number; y: number }[]) =>
    nos.every((p, i) => nos.slice(i + 1).every((q) => Math.abs(p.x - q.x) >= 225 * 0.95 || Math.abs(p.y - q.y) >= 88 * 0.95));

  it("cada setor ganha um lugar no anel e uma linha clara até o centro; nenhum código cai em cima do centro", () => {
    const ids = ["COM", "JUR", "FIN", "OBR", "SUP", "RH"];
    // COM liga com todos: num anel de seis, uma das ligações atravessa o anel e a curva desvia.
    const ligacoes = ids.slice(1).map((b) => ({ a: "COM", b, processos: [] }));
    const desenho = desenharMapa(ids, ligacoes, opcoes);
    expect(desenho.nos).toHaveLength(6);
    expect(desenho.raios).toHaveLength(6);
    const lugar = new Map(desenho.nos.map((p) => [p.id, p]));
    const opostos = desenho.ligacoes.filter((l) => {
      const [p, q] = [lugar.get(l.a)!, lugar.get(l.b)!];
      return Math.abs((p.x + q.x) / 2 - 500) < 130 && Math.abs((p.y + q.y) / 2 - 300) < 62;
    });
    expect(opostos.length).toBeGreaterThan(0);
    for (const l of desenho.ligacoes) {
      expect(l.caminho).toMatch(/^M [\d.-]+ [\d.-]+ Q /);
      const dentro = Math.abs(l.rotulo.x - 500) < 130 && Math.abs(l.rotulo.y - 300) < 62;
      expect(dentro).toBe(false);
    }
  });

  it("com os onze setores de hoje, as caixas não se tocam e o quadro fica do tamanho pedido", () => {
    const desenho = desenharMapa(Array.from({ length: 11 }, (_, i) => `S${i}`), [], opcoes);
    expect(desenho.altura).toBe(600);
    expect(separados(desenho.nos)).toBe(true);
  });

  it("os códigos das ligações não ficam em cima das caixas dos setores nem do centro", () => {
    const ids = Array.from({ length: 11 }, (_, i) => `S${i}`);
    const processos = (k: number) => Array.from({ length: k }, (_, i) => ({ id: `p${i}`, codigo: "X-001", titulo: "", dono: "S0", resumo: "", setores: [] }));
    const ligacoes = [
      { a: "S0", b: "S1", processos: processos(1) },
      { a: "S0", b: "S2", processos: processos(3) },
      { a: "S2", b: "S3", processos: processos(5) },
      { a: "S4", b: "S5", processos: processos(1) },
      { a: "S0", b: "S6", processos: processos(2) },
    ];
    const desenho = desenharMapa(ids, ligacoes, opcoes);
    for (const l of desenho.ligacoes) {
      const metade = metadeDosCodigos(l.processos.length);
      for (const q of desenho.nos) {
        const encosta = Math.abs(l.rotulo.x - q.x) < 225 * 0.47 + metade.x && Math.abs(l.rotulo.y - q.y) < 88 * 0.4 + metade.y;
        expect(encosta, `${l.a}-${l.b} sobre ${q.id}`).toBe(false);
      }
      expect(Math.abs(l.rotulo.x - 500) < 130 && Math.abs(l.rotulo.y - desenho.centro.y) < 62).toBe(false);
    }
  });

  it("com as ligações de hoje, nenhuma pilha de códigos encosta em outra nem nas caixas", () => {
    const ids = ["COM", "JUR", "FIN", "OBR", "SUP", "PRJ", "MKT", "RH", "TI", "ENG", "ADM"];
    const um = (codigo: string, dono: string) => [{ id: codigo, codigo, titulo: "", dono, resumo: "", setores: [] }];
    const ligacoes: Ligacao[] = [
      { a: "OBR", b: "SUP", processos: um("SUP-001", "SUP") },
      { a: "ENG", b: "SUP", processos: um("SUP-001", "SUP") },
      { a: "OBR", b: "RH", processos: um("RH-001", "RH") },
      { a: "COM", b: "MKT", processos: um("COM-001", "COM") },
      { a: "ADM", b: "COM", processos: um("COM-001", "COM") },
      { a: "FIN", b: "OBR", processos: um("FIN-001", "FIN") },
      { a: "ENG", b: "FIN", processos: um("FIN-001", "FIN") },
    ];
    const desenho = desenharMapa(ids, ligacoes, opcoes);
    const pilhas = desenho.ligacoes.map((l) => ({ nome: `${l.a}-${l.b}`, p: l.rotulo, m: metadeDosCodigos(l.processos.length) }));
    for (const [i, a] of pilhas.entries()) {
      for (const b of pilhas.slice(i + 1)) {
        const encosta = Math.abs(a.p.x - b.p.x) < a.m.x + b.m.x && Math.abs(a.p.y - b.p.y) < a.m.y + b.m.y;
        expect(encosta, `${a.nome} e ${b.nome}`).toBe(false);
      }
      for (const q of desenho.nos) {
        const encosta = Math.abs(a.p.x - q.x) < 225 / 2 + a.m.x && Math.abs(a.p.y - q.y) < 88 / 2 + a.m.y;
        expect(encosta, `${a.nome} sobre ${q.id}`).toBe(false);
      }
    }
  });

  it("com dezesseis setores, o quadro cresce em altura e as caixas continuam sem se tocar", () => {
    const desenho = desenharMapa(Array.from({ length: 16 }, (_, i) => `S${i}`), [], opcoes);
    expect(desenho.altura).toBeGreaterThan(600);
    expect(desenho.centro.y).toBe(desenho.altura / 2);
    expect(separados(desenho.nos)).toBe(true);
  });

  it("no mini-mapa, o setor do centro liga em linha reta e quem liga com ele não tem linha clara", () => {
    const desenho = desenharMapa(["OBR", "RH"], [{ a: "OBR", b: "SUP", processos: [] }, { a: "RH", b: "SUP", processos: [] }], {
      ...opcoes,
      centroId: "SUP",
      inicio: 0,
    });
    expect(desenho.raios).toEqual([]);
    expect(desenho.ligacoes.map((l) => l.caminho.startsWith("M 500 300 L"))).toEqual([true, true]);
    // O primeiro vizinho fica à direita do centro.
    expect(desenho.nos[0]).toMatchObject({ x: 900, y: 300 });
  });
});

describe("ramos dos processos de um setor só", () => {
  it("só os que não passam por outro setor, por setor e por código; com cadeado e arquivado ficam de fora", () => {
    const b = processo(FIN);
    const a = processo(FIN, [], { codigo: "FIN-000" });
    const semEtapas = processo(RH, [], { numeros: { etapas: { min: 0, max: 0 }, restritos: 0, setores: [], trechos: [] } });
    const passa = processo(FIN, [OBR]);
    const restrito = processo(SUP, [], { restrito: true });
    const arquivado = processo(JUR, [], { arquivado: true });
    const ramos = ramosDoMapa([b, a, semEtapas, passa, restrito, arquivado]);
    expect(ramos.map((r) => [r.setor, r.processos.map((p) => p.codigo)])).toEqual([
      ["FIN", ["FIN-000", b.codigo]],
      ["RH", [semEtapas.codigo]],
    ]);
  });

  it("no percurso, o processo de um setor só acende o ramo dele e o setor", () => {
    const sozinho = processo(FIN);
    const longo = processo(COM, [FIN]);
    const todos = [sozinho, longo];
    const percurso = percursoNoMapa(ligacoesDoMapa(todos), [sozinho.id], ramosDoMapa(todos));
    expect([...percurso.ramos]).toEqual([chaveDoRamo({ setor: "FIN" })]);
    expect([...percurso.ligacoes]).toEqual([]);
    expect([...percurso.setores]).toEqual(["FIN"]);
  });
});

describe("desenho dos ramos", () => {
  const opcoes = { largura: 1000, altura: 600, raioX: 400, raioY: 232, caixaCentro: { x: 130, y: 72 }, caixaNo: { x: 225, y: 88 } };
  const ids = ["COM", "JUR", "FIN", "OBR", "SUP", "PRJ", "MKT", "RH", "TI", "ENG", "ADM"];
  const um = (codigo: string, dono: string) => [{ id: codigo, codigo, titulo: "", dono, resumo: "", setores: [] }];
  const hoje: Ligacao[] = [
    { a: "OBR", b: "SUP", processos: um("SUP-001", "SUP") },
    { a: "ENG", b: "SUP", processos: um("SUP-001", "SUP") },
    { a: "OBR", b: "RH", processos: um("RH-001", "RH") },
    { a: "COM", b: "MKT", processos: um("COM-001", "COM") },
    { a: "ADM", b: "COM", processos: um("COM-001", "COM") },
    { a: "FIN", b: "OBR", processos: um("FIN-001", "FIN") },
    { a: "ENG", b: "FIN", processos: um("FIN-001", "FIN") },
  ];
  const ramo = (setor: string, n: number): Ramo => ({
    setor,
    processos: Array.from({ length: n }, (_, i) => ({ id: `${setor}-${i}`, codigo: `${setor}-00${i}`, titulo: "", dono: setor, resumo: "", setores: [] })),
  });

  // Nenhuma pilha (das ligações) nem fileira (dos ramos) encosta em outra, nas caixas, no centro ou
  // sai do quadro. A caixa vale como é desenhada: 204 x 68 px no pior caso, 0,9 px por unidade.
  const caixa = { x: 204 / 2 / 0.9, y: 68 / 2 / 0.9 };
  function conferirSemEncostar(desenho: ReturnType<typeof desenharMapa>) {
    const pilhas = [
      ...desenho.ligacoes.map((l) => ({ nome: `${l.a}-${l.b}`, p: l.rotulo, m: metadeDosCodigos(l.processos.length) })),
      ...desenho.ramos.map((r) => ({ nome: `ramo ${r.setor}`, p: r.rotulo, m: metadeDoRamo(r.processos.length) })),
    ];
    for (const [i, a] of pilhas.entries()) {
      for (const b of pilhas.slice(i + 1)) {
        expect(Math.abs(a.p.x - b.p.x) < a.m.x + b.m.x && Math.abs(a.p.y - b.p.y) < a.m.y + b.m.y, `${a.nome} e ${b.nome}`).toBe(false);
      }
      for (const q of desenho.nos) {
        expect(Math.abs(a.p.x - q.x) < caixa.x + a.m.x && Math.abs(a.p.y - q.y) < caixa.y + a.m.y, `${a.nome} sobre ${q.id}`).toBe(false);
      }
      expect(Math.abs(a.p.x - desenho.centro.x) < 130 + a.m.x && Math.abs(a.p.y - desenho.centro.y) < 72 + a.m.y, `${a.nome} no centro`).toBe(false);
      const dentro = a.p.x - a.m.x >= 0 && a.p.x + a.m.x <= desenho.largura && a.p.y - a.m.y >= 0 && a.p.y + a.m.y <= desenho.altura;
      expect(dentro, `${a.nome} fora do quadro`).toBe(true);
    }
  }

  it("com o mapa de hoje, o ramo do Financeiro sai da caixa dele sem encostar em nada", () => {
    const desenho = desenharMapa(ids, hoje, { ...opcoes, ramos: [ramo("FIN", 1)] });
    expect(desenho.altura).toBeLessThanOrEqual(710);
    expect(desenho.ramos).toHaveLength(1);
    const fin = desenho.nos.find((p) => p.id === "FIN")!;
    expect(desenho.ramos[0].caminho).toBe(`M ${fin.x} ${fin.y} L ${desenho.ramos[0].rotulo.x} ${desenho.ramos[0].rotulo.y}`);
    conferirSemEncostar(desenho);
  });

  it("com ramo em todos os setores, nada encosta; o quadro cresce o que precisar", () => {
    const desenho = desenharMapa(ids, hoje, { ...opcoes, ramos: ids.map((id, i) => ramo(id, (i % 3) + 1)) });
    expect(desenho.ramos).toHaveLength(11);
    expect(desenho.centro.y).toBe(desenho.altura / 2);
    conferirSemEncostar(desenho);
  });

  it("sem ramos, o desenho é o mesmo de antes", () => {
    const sem = desenharMapa(ids, hoje, opcoes);
    expect(sem.ramos).toEqual([]);
    expect(desenharMapa(ids, hoje, { ...opcoes, ramos: [] })).toEqual(sem);
  });
});
