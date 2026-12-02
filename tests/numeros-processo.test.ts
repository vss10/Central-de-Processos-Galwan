// Os números de um processo (etapas, subprocessos restritos, setores e faixa) saem de uma função
// só, numerosDoProcesso, para o cabeçalho e os cartões nunca dizerem coisas diferentes.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { numerosDoProcesso, numerosRestrito, passagensDoProcesso, restritosNoPercurso } from "@/lib/arvore";
import { chaveVersao, estruturar, montarNos, type Acervo, type EtapaBruta, type EtapaPlana, type ProcessoBruto } from "@/lib/montar-arvore";
import { contagemDoProcesso, partesDaContagem } from "@/lib/texto";
import type { EtapaEntrada, ProcessoEntrada, SetorMini } from "@/lib/tipos";

const setor = (sigla: string): SetorMini => ({ id: sigla, nome: sigla, slug: sigla.toLowerCase(), sigla, cor: "#000000" });
const COM = setor("COM");
const JUR = setor("JUR");
const FIN = setor("FIN");
const membroCom = { id: "m", papel: "MEMBRO", setorId: COM.id };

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
const encaixe = (subprocessoId: string): EtapaBruta => ({ ...tarefa(""), tipo: "SUBPROCESSO", subprocessoId });
const proc = (id: string, s: SetorMini, extra: Partial<ProcessoBruto> = {}): ProcessoBruto => ({
  id,
  codigo: id.toUpperCase(),
  titulo: `Processo ${id}`,
  resumo: "",
  setorId: s.id,
  visibilidade: "SETOR",
  arquivado: false,
  versaoAtual: 1,
  setor: s,
  compartilhamentos: [],
  ...extra,
});

// COM vende, o Jurídico (que o Comercial não vê) faz o contrato e o Financeiro (aberto) cobra.
function composto(etapasDoJuridico: number) {
  const acervo: Acervo = {
    processos: new Map([
      ["jur1", proc("jur1", JUR)],
      ["fin1", proc("fin1", FIN, { visibilidade: "PUBLICO" })],
    ]),
    versoes: new Map([
      [chaveVersao("jur1", 1), Array.from({ length: etapasDoJuridico }, (_, i) => tarefa(`contrato ${i}`))],
      [chaveVersao("fin1", 1), [tarefa("cadastrar"), tarefa("cobrar")]],
    ]),
  };
  return montarNos(membroCom, [tarefa("vender"), encaixe("jur1"), encaixe("fin1")], COM, ["com1"], "vigente", acervo);
}

describe("números do processo", () => {
  it("processo composto: as etapas dos subprocessos abertos entram na conta e na faixa", () => {
    const acervo: Acervo = {
      processos: new Map([["fin1", proc("fin1", FIN, { visibilidade: "PUBLICO" })]]),
      versoes: new Map([[chaveVersao("fin1", 1), [tarefa("cadastrar"), tarefa("cobrar"), tarefa("conferir")]]]),
    };
    const nos = montarNos(membroCom, [tarefa("vender"), tarefa("revisar", JUR), encaixe("fin1")], COM, ["com1"], "vigente", acervo);
    const numeros = numerosDoProcesso(nos);
    expect(numeros.etapas).toEqual({ min: 5, max: 5 });
    expect(numeros.restritos).toBe(0);
    expect(numeros.setores.map((s) => s.sigla)).toEqual(["COM", "JUR", "FIN"]);
    expect(numeros.trechos.map((t) => [t.setor.sigla, t.passos])).toEqual([
      ["COM", 1],
      ["JUR", 1],
      ["FIN", 3],
    ]);
    expect(contagemDoProcesso(numeros)).toBe("5 etapas");
  });

  it("subprocesso restrito: contado à parte, e o resumo não muda com o que há dentro dele", () => {
    const comDuas = numerosDoProcesso(composto(2));
    const comSeis = numerosDoProcesso(composto(6));
    expect(comSeis).toEqual(comDuas);
    expect(comSeis.etapas).toEqual({ min: 3, max: 3 });
    expect(comSeis.restritos).toBe(1);
    expect(comSeis.trechos.find((t) => t.setor.id === JUR.id)).toMatchObject({ passos: 1, restritos: 1 });
    expect(contagemDoProcesso(comSeis)).toBe("3 etapas visíveis · 1 subprocesso restrito");
  });

  it("bifurcação: o menor e o maior total entre os caminhos, e a faixa pelo primeiro caminho", () => {
    let ordem = 0;
    const plana = (id: string, extra: Partial<EtapaPlana> = {}): EtapaPlana => ({
      ...tarefa(id),
      id,
      ordem: ordem++,
      galhoId: null,
      galhos: [],
      ...extra,
    });
    const planas = [
      plana("pedido"),
      plana("quem", {
        tipo: "DECISAO",
        galhos: [
          { id: "a", titulo: "Colaborador", descricao: "", ordem: 0 },
          { id: "b", titulo: "Empresa", descricao: "", ordem: 1 },
        ],
      }),
      plana("a1", { galhoId: "a" }),
      plana("a2", { galhoId: "a" }),
      plana("b1", { galhoId: "b" }),
      plana("acessos", { setor: FIN }),
    ];
    const nos = montarNos(membroCom, estruturar(planas), COM, ["rh1"], "vigente", { processos: new Map(), versoes: new Map() });
    const numeros = numerosDoProcesso(nos);
    expect(numeros.etapas).toEqual({ min: 4, max: 5 });
    expect(numeros.trechos.map((t) => [t.setor.sigla, t.passos])).toEqual([
      ["COM", 4],
      ["FIN", 1],
    ]);
    expect(contagemDoProcesso(numeros)).toBe("4 a 5 etapas");
  });

  it("restrito num só caminho: a faixa de etapas visíveis vale para cada caminho", () => {
    const acervo: Acervo = { processos: new Map([["jur1", proc("jur1", JUR)]]), versoes: new Map() };
    const decisao: EtapaBruta = {
      ...tarefa("quem"),
      tipo: "DECISAO",
      galhos: [
        { id: "a", titulo: "A", descricao: "", etapas: [tarefa("a1"), tarefa("a2")] },
        { id: "b", titulo: "B", descricao: "", etapas: [encaixe("jur1")] },
      ],
    };
    const numeros = numerosDoProcesso(montarNos(membroCom, [tarefa("início"), decisao], COM, ["x"], "vigente", acervo));
    expect(numeros.etapas).toEqual({ min: 2, max: 4 });
    expect(contagemDoProcesso(numeros)).toBe("2 a 4 etapas visíveis · 1 subprocesso restrito");
  });

  it("processo encaixado que a pessoa não vê não diz quantas etapas tem", () => {
    expect(contagemDoProcesso(numerosRestrito(JUR))).toBe("etapas restritas");
  });

  it("a contagem em partes, para cada uma ficar inteira na linha", () => {
    expect(partesDaContagem(numerosDoProcesso(composto(2)))).toEqual(["3 etapas visíveis", "1 subprocesso restrito"]);
    expect(partesDaContagem({ etapas: { min: 6, max: 7 }, restritos: 0 })).toEqual(["6 a 7 etapas"]);
  });

  // Bifurcação no Comercial: o caminho A passa pelo Jurídico e volta; o B, conforme o teste, fica
  // no Comercial ou passa pelo Financeiro.
  function comCaminhos(b: EtapaBruta[], acervo: Acervo = { processos: new Map(), versoes: new Map() }) {
    const decisao: EtapaBruta = {
      ...tarefa("quem"),
      tipo: "DECISAO",
      galhos: [
        { id: "a", titulo: "A", descricao: "", etapas: [tarefa("a1", JUR)] },
        { id: "b", titulo: "B", descricao: "", etapas: b },
      ],
    };
    return montarNos(membroCom, [tarefa("início"), decisao, tarefa("fim")], COM, ["x"], "vigente", acervo);
  }

  it("passagens: o número entra quando vale para qualquer caminho", () => {
    expect(passagensDoProcesso(comCaminhos([tarefa("b1", FIN)]))).toBe(2);
    expect(passagensDoProcesso(comCaminhos([tarefa("b1")]))).toBeNull();
    expect(passagensDoProcesso(composto(2))).toBeNull();
  });

  it("partes restritas no percurso: com bifurcação sem escolha, o menor e o maior número", () => {
    const acervo: Acervo = { processos: new Map([["jur1", proc("jur1", JUR)]]), versoes: new Map() };
    const nos = comCaminhos([encaixe("jur1")], acervo);
    expect(restritosNoPercurso(nos)).toEqual({ min: 0, max: 1 });
    const decisao = nos[1];
    expect(restritosNoPercurso(nos, { [decisao.id]: "b" })).toEqual({ min: 1, max: 1 });
    expect(restritosNoPercurso(nos, { [decisao.id]: "a" })).toEqual({ min: 0, max: 0 });
  });
});

// Integração: o cartão (listarProcessos) e o cabeçalho (carregarProcesso + numerosDoProcesso)
// lidos de um banco SQLite temporário, criado do zero pelas migrações.
const pasta = mkdtempSync(path.join(tmpdir(), "central-numeros-"));
process.env.DATABASE_URL = `file:${path.join(pasta, "teste.db").replace(/\\/g, "/")}`;

type Pessoa = { id: string; papel: string; setorId: string; nome: string };
let atual: Pessoa | null = null;
vi.mock("@/lib/auth", () => ({
  exigirUsuario: async () => atual,
  exigirAdmin: async () => atual,
  gerarSenhaProvisoria: () => "Provisoria123",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

describe("cartão e cabeçalho", () => {
  let db: typeof import("@/lib/db").db;
  let processos: typeof import("@/lib/processos");
  let comId = "";
  let jurId = "";
  let comercial = "";

  const etapa = (chave: string, extra: Partial<EtapaEntrada> = {}): EtapaEntrada => ({
    chave,
    tipo: "TAREFA",
    titulo: `Etapa ${chave}`,
    descricao: "",
    responsavel: "",
    prazo: "",
    ferramentas: "",
    aplicacoes: [],
    setorId: null,
    subprocessoId: null,
    galhoChave: null,
    galhos: [],
    ...extra,
  });
  const entrada = (extra: Partial<ProcessoEntrada>): ProcessoEntrada => ({
    processoId: null,
    versaoBase: null,
    setorId: null,
    visibilidade: null,
    titulo: "Processo",
    resumo: "",
    tags: [],
    objetivo: "",
    gatilho: "",
    resultado: "",
    instrucoes: "",
    mudancas: "",
    aplicacoes: [],
    etapas: [],
    anexos: [],
    ...extra,
  });

  beforeAll(async () => {
    execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
    db = (await import("@/lib/db")).db;
    processos = await import("@/lib/processos");
    const { salvarProcesso } = await import("@/lib/acoes/processos");
    const com = await db.setor.create({ data: { nome: "Comercial", slug: "comercial", sigla: "COM", cor: "#29a3d9" } });
    const jur = await db.setor.create({ data: { nome: "Jurídico", slug: "juridico", sigla: "JUR", cor: "#4a6fa5" } });
    comercial = com.id;
    const admin = await db.usuario.create({
      data: { nome: "Admin", email: "admin@teste", senhaHash: "x", papel: "ADMIN", setorId: com.id },
    });
    atual = { id: admin.id, papel: "ADMIN", setorId: com.id, nome: "Admin" };

    // O contrato é só do Jurídico: o Comercial não vê as etapas dele.
    const contrato = await salvarProcesso(
      entrada({ setorId: jur.id, titulo: "Contrato", etapas: [etapa("j1"), etapa("j2"), etapa("j3")] }),
    );
    jurId = contrato.ok ? contrato.id : "";
    const adesao = await salvarProcesso(
      entrada({
        setorId: com.id,
        titulo: "Adesão",
        etapas: [
          etapa("ficha"),
          etapa("sub", { tipo: "SUBPROCESSO", titulo: "", subprocessoId: jurId }),
          etapa("quem", {
            tipo: "DECISAO",
            titulo: "Tipo de condômino",
            galhos: [
              { chave: "pf", titulo: "Pessoa física", descricao: "" },
              { chave: "pj", titulo: "Pessoa jurídica", descricao: "" },
            ],
          }),
          etapa("pf1", { galhoChave: "pf" }),
          etapa("pj1", { galhoChave: "pj" }),
          etapa("pj2", { galhoChave: "pj" }),
        ],
      }),
    );
    comId = adesao.ok ? adesao.id : "";
  }, 60_000);

  afterAll(async () => {
    await db?.$disconnect();
    rmSync(pasta, { recursive: true, force: true });
  });

  async function cartaoECabecalho(u: { id: string; papel: string; setorId: string }) {
    const cartao = (await processos.listarProcessos(u)).find((p) => p.id === comId);
    const pagina = await processos.carregarProcesso(u, comId);
    if (!cartao || !pagina || pagina.proibido) throw new Error("processo não carregado");
    return { cartao: cartao.numeros, cabecalho: numerosDoProcesso(pagina.etapas) };
  }

  it("quem não vê o subprocesso: os dois contam as mesmas etapas visíveis e o restrito à parte", async () => {
    const { cartao, cabecalho } = await cartaoECabecalho({ id: "membro", papel: "MEMBRO", setorId: comercial });
    expect(cartao).toEqual(cabecalho);
    expect(cartao.etapas).toEqual({ min: 3, max: 4 });
    expect(cartao.restritos).toBe(1);
    expect(contagemDoProcesso(cartao)).toBe("3 a 4 etapas visíveis · 1 subprocesso restrito");
  });

  it("quem vê tudo: as etapas do subprocesso entram nos dois", async () => {
    const { cartao, cabecalho } = await cartaoECabecalho({ id: "adm", papel: "ADMIN", setorId: comercial });
    expect(cartao).toEqual(cabecalho);
    expect(contagemDoProcesso(cartao)).toBe("6 a 7 etapas");
  });

  it("no editor, o subprocesso encaixado que a pessoa não vê vem como restrito", async () => {
    const resumos = await processos.resumosPorIds({ id: "membro", papel: "MEMBRO", setorId: comercial }, [jurId]);
    expect(resumos.get(jurId)?.numeros).toEqual(numerosRestrito(expect.objectContaining({ sigla: "JUR" })));
  });

  // O SQLite aceita no máximo 999 valores num IN: a lista e cada nível de subprocesso passam disso.
  it("lista grande: mais de mil etapas na lista e num nível de subprocesso", async () => {
    const autor = atual?.id ?? "";
    const criar = async (codigo: string, etapas: (versaoId: string) => Prisma.EtapaCreateManyInput[]) => {
      const p = await db.processo.create({
        data: { codigo, titulo: codigo, setorId: comercial, responsavelId: autor, versoes: { create: { numero: 1, titulo: codigo, autorId: autor } } },
        include: { versoes: true },
      });
      await db.etapa.createMany({ data: etapas(p.versoes[0].id) });
      return p.id;
    };
    const tarefas = (versaoId: string, de: number) =>
      Array.from({ length: 15 - de }, (_, k) => ({ versaoId, ordem: de + k, tipo: "TAREFA", titulo: `Etapa ${de + k}` }));
    for (let i = 0; i < 70; i++) {
      const sub = await criar(`SUBMASSA-${i}`, (v) => tarefas(v, 0));
      await criar(`MASSA-${i}`, (v) => [{ versaoId: v, ordem: 0, tipo: "SUBPROCESSO", titulo: "", subprocessoId: sub }, ...tarefas(v, 1)]);
    }
    const lista = await processos.listarProcessos({ id: "membro", papel: "MEMBRO", setorId: comercial }, { codigo: { startsWith: "MASSA-" } });
    expect(lista).toHaveLength(70);
    expect(lista.every((p) => p.numeros.etapas.min === 29 && p.numeros.etapas.max === 29)).toBe(true);
  }, 120_000);
});
