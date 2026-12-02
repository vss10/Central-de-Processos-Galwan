import { describe, expect, it } from "vitest";
import { achatar, percursoSetores } from "@/lib/arvore";
import {
  PROFUNDIDADE_MAXIMA,
  chaveVersao,
  montarNos,
  versoesPendentes,
  type Acervo,
  type EtapaBruta,
  type ProcessoBruto,
} from "@/lib/montar-arvore";
import type { SetorMini } from "@/lib/tipos";

const setor = (sigla: string): SetorMini => ({ id: sigla, nome: sigla, slug: sigla.toLowerCase(), sigla, cor: "#000000" });
const COM = setor("COM");
const JUR = setor("JUR");
const FIN = setor("FIN");

let n = 0;
const tarefa = (titulo: string, s: SetorMini | null = null): EtapaBruta => ({
  id: `e${++n}`,
  ordem: n,
  tipo: "TAREFA",
  titulo,
  descricao: "",
  responsavel: "",
  prazo: "",
  ferramentas: "",
  aplicacoes: [],
  setor: s,
  subprocessoId: null,
  subprocessoVersao: null,
  anexos: [],
  galhos: [],
});
const encaixe = (subprocessoId: string, subprocessoVersao: number | null): EtapaBruta => ({
  ...tarefa(""),
  tipo: "SUBPROCESSO",
  subprocessoId,
  subprocessoVersao,
});
const proc = (id: string, s: SetorMini, versaoAtual: number, extra: Partial<ProcessoBruto> = {}): ProcessoBruto => ({
  id,
  codigo: id.toUpperCase(),
  titulo: `Processo ${id}`,
  resumo: `Resumo de ${id}`,
  setorId: s.id,
  visibilidade: "SETOR",
  arquivado: false,
  versaoAtual,
  setor: s,
  compartilhamentos: [],
  ...extra,
});

const admin = { id: "admin", papel: "ADMIN", setorId: COM.id };
const membroCom = { id: "m", papel: "MEMBRO", setorId: COM.id };

// COM-001 tinha 4 etapas na v1 e ganhou a 5ª na v2.
function acervoComDuasVersoes(): Acervo {
  const v1 = [tarefa("a"), tarefa("b"), tarefa("c"), tarefa("d")];
  return {
    processos: new Map([["com1", proc("com1", COM, 2)]]),
    versoes: new Map([
      [chaveVersao("com1", 1), v1],
      [chaveVersao("com1", 2), [...v1, tarefa("e")]],
    ]),
  };
}

describe("histórico de processos compostos", () => {
  const pai = [encaixe("com1", 1)]; // registrado quando COM-001 estava na v1

  it("versão antiga do pai mostra o subprocesso como era na época", () => {
    const nos = montarNos(admin, pai, COM, ["com2"], "historico", acervoComDuasVersoes());
    expect(nos[0].sub?.versao).toBe(1);
    expect(nos[0].sub?.versaoVigente).toBe(2);
    expect(nos[0].sub?.etapas).toHaveLength(4);
  });

  it("versão vigente do pai acompanha a versão atual do subprocesso", () => {
    const nos = montarNos(admin, pai, COM, ["com2"], "vigente", acervoComDuasVersoes());
    expect(nos[0].sub?.versao).toBe(2);
    expect(nos[0].sub?.etapas).toHaveLength(5);
  });

  it("encaixe antigo sem versão registrada usa a vigente", () => {
    const nos = montarNos(admin, [encaixe("com1", null)], COM, ["com2"], "historico", acervoComDuasVersoes());
    expect(nos[0].sub?.versao).toBe(2);
  });

  it("congela também os níveis de baixo", () => {
    const acervo = acervoComDuasVersoes();
    acervo.processos.set("jur1", proc("jur1", JUR, 3, { visibilidade: "PUBLICO" }));
    acervo.versoes.set(chaveVersao("jur1", 2), [encaixe("com1", 1)]);
    acervo.versoes.set(chaveVersao("jur1", 3), [encaixe("com1", 2)]);
    const nos = montarNos(admin, [encaixe("jur1", 2)], COM, ["raiz"], "historico", acervo);
    expect(nos[0].sub?.versao).toBe(2);
    expect(nos[0].sub?.etapas[0].sub?.etapas).toHaveLength(4);
  });
});

describe("permissões e ciclos na árvore", () => {
  it("subprocesso sem acesso aparece com cadeado e o resumo, sem as etapas", () => {
    const acervo: Acervo = {
      processos: new Map([["jur1", proc("jur1", JUR, 1)]]),
      versoes: new Map([[chaveVersao("jur1", 1), [tarefa("segredo")]]]),
    };
    const [no] = montarNos(membroCom, [encaixe("jur1", 1)], COM, ["raiz"], "vigente", acervo);
    expect(no.sub?.restrito).toBe(true);
    expect(no.sub?.etapas).toEqual([]);
    expect(no.sub?.resumo).toBe("Resumo de jur1");
    expect(versoesPendentes(membroCom, [encaixe("jur1", 1)], "vigente", acervo)).toEqual([]);
  });

  it("subprocesso sem acesso e só do setor mostra nome e código, e não é oculto", () => {
    const acervo: Acervo = { processos: new Map([["jur1", proc("jur1", JUR, 1)]]), versoes: new Map() };
    const [no] = montarNos(membroCom, [encaixe("jur1", 1)], COM, ["raiz"], "vigente", acervo);
    expect([no.titulo, no.sub?.codigo, no.sub?.oculto]).toEqual(["Processo jur1", "JUR1", false]);
  });

  it("subprocesso oculto sem acesso vira etapa restrita do setor, sem nome nem código", () => {
    const acervo: Acervo = {
      processos: new Map([["jur1", proc("jur1", JUR, 1, { visibilidade: "OCULTO" })]]),
      versoes: new Map([[chaveVersao("jur1", 1), [tarefa("segredo")]]]),
    };
    const [no] = montarNos(membroCom, [encaixe("jur1", 1)], COM, ["raiz"], "vigente", acervo);
    expect(no.sub).toMatchObject({ restrito: true, oculto: true, codigo: "", titulo: "Etapa restrita do setor JUR", resumo: "", etapas: [] });
    expect(no.titulo).toBe("Etapa restrita do setor JUR");
    expect(no.setor).toEqual(JUR);
  });

  it("subprocesso oculto aparece inteiro para quem tem acesso", () => {
    const acervo: Acervo = {
      processos: new Map([["jur1", proc("jur1", JUR, 1, { visibilidade: "OCULTO" })]]),
      versoes: new Map([[chaveVersao("jur1", 1), [tarefa("segredo")]]]),
    };
    const [no] = montarNos(admin, [encaixe("jur1", 1)], COM, ["raiz"], "vigente", acervo);
    expect(no.sub).toMatchObject({ restrito: false, oculto: false, codigo: "JUR1", titulo: "Processo jur1" });
  });

  it("ciclo é interrompido", () => {
    const acervo: Acervo = {
      processos: new Map([["a", proc("a", COM, 1)]]),
      versoes: new Map([[chaveVersao("a", 1), [encaixe("a", 1)]]]),
    };
    const [no] = montarNos(admin, [encaixe("a", 1)], COM, ["a"], "vigente", acervo);
    expect(no.sub?.ciclo).toBe(true);
    expect(no.sub?.etapas).toEqual([]);
  });

  it("profundidade máxima é respeitada", () => {
    const caminho = Array.from({ length: PROFUNDIDADE_MAXIMA }, (_, i) => `p${i}`);
    const acervo = acervoComDuasVersoes();
    const [no] = montarNos(admin, [encaixe("com1", 2)], COM, caminho, "vigente", acervo);
    expect(no.sub?.ciclo).toBe(true);
  });

  it("subprocesso removido vira etapa comum", () => {
    const [no] = montarNos(admin, [encaixe("sumiu", 1)], COM, ["raiz"], "vigente", { processos: new Map(), versoes: new Map() });
    expect(no.sub).toBeNull();
  });
});

describe("carga em lote", () => {
  it("pede cada versão uma vez só, mesmo encaixada várias vezes", () => {
    const acervo: Acervo = { processos: new Map([["com1", proc("com1", COM, 2)]]), versoes: new Map() };
    const pendentes = versoesPendentes(admin, [encaixe("com1", 1), encaixe("com1", 1), encaixe("com1", 2)], "historico", acervo);
    expect(pendentes).toEqual([
      { processoId: "com1", numero: 1 },
      { processoId: "com1", numero: 2 },
    ]);
  });
});

describe("passos e percurso entre setores", () => {
  it("achata subprocessos abertos e junta setores consecutivos", () => {
    const acervo: Acervo = {
      processos: new Map([["fin1", proc("fin1", FIN, 1, { visibilidade: "PUBLICO" })]]),
      versoes: new Map([[chaveVersao("fin1", 1), [tarefa("cobrar"), tarefa("conferir")]]]),
    };
    const nos = montarNos(admin, [tarefa("vender"), encaixe("fin1", 1), tarefa("fechar")], COM, ["raiz"], "vigente", acervo);
    const passos = achatar(nos);
    expect(passos.map((p) => p.numeracao)).toEqual(["1", "2.1", "2.2", "3"]);
    expect(percursoSetores(passos).map((t) => [t.setor.sigla, t.passos])).toEqual([
      ["COM", 1],
      ["FIN", 2],
      ["COM", 1],
    ]);
  });

  it("cada trecho sabe onde começa e termina, e o subprocesso restrito não conta como etapa conhecida", () => {
    const acervo: Acervo = {
      processos: new Map([
        ["fin1", proc("fin1", FIN, 1, { visibilidade: "PUBLICO" })],
        ["jur1", proc("jur1", JUR, 1)],
      ]),
      versoes: new Map([
        [chaveVersao("fin1", 1), [tarefa("cobrar"), tarefa("conferir")]],
        [chaveVersao("jur1", 1), [tarefa("minuta")]],
      ]),
    };
    const nos = montarNos(membroCom, [tarefa("vender"), encaixe("jur1", 1), encaixe("fin1", 1)], COM, ["raiz"], "vigente", acervo);
    expect(percursoSetores(achatar(nos))).toEqual([
      { setor: COM, passos: 1, inicio: 0, primeira: "1", ultima: "1", restritos: 0 },
      { setor: JUR, passos: 1, inicio: 1, primeira: "2", ultima: "2", restritos: 1 },
      { setor: FIN, passos: 2, inicio: 2, primeira: "3.1", ultima: "3.2", restritos: 0 },
    ]);
  });
});
