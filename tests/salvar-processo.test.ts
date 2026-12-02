// Integração: grava de verdade num banco SQLite temporário, criado do zero pelas migrações.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProcessoEntrada } from "@/lib/tipos";

const pasta = mkdtempSync(path.join(tmpdir(), "central-teste-"));
process.env.DATABASE_URL = `file:${path.join(pasta, "teste.db").replace(/\\/g, "/")}`;

type Pessoa = { id: string; papel: string; setorId: string; nome: string };
let atual: Pessoa | null = null;
vi.mock("@/lib/auth", () => ({
  exigirUsuario: async () => atual,
  exigirAdmin: async () => atual,
  gerarSenhaProvisoria: () => "Provisoria123",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

type Modulos = {
  db: typeof import("@/lib/db").db;
  salvarProcesso: typeof import("@/lib/acoes/processos").salvarProcesso;
  editarTituloResumo: typeof import("@/lib/acoes/processos").editarTituloResumo;
  arquivarProcesso: typeof import("@/lib/acoes/processos").arquivarProcesso;
  criarUsuario: typeof import("@/lib/acoes/admin").criarUsuario;
  salvarSetor: typeof import("@/lib/acoes/admin").salvarSetor;
};
let m: Modulos;
let setorId: string;
let ana: Pessoa;
let bruno: Pessoa;

const entrada = (extra: Partial<ProcessoEntrada> = {}): ProcessoEntrada => ({
  processoId: null,
  versaoBase: null,
  setorId: null,
  visibilidade: null,
  titulo: "Revisão de contrato",
  resumo: "",
  tags: [],
  objetivo: "",
  gatilho: "",
  resultado: "",
  instrucoes: "",
  mudancas: "",
  aplicacoes: [],
  etapas: [
    { chave: "e1", tipo: "TAREFA", titulo: "Ler", descricao: "", responsavel: "", prazo: "", ferramentas: "", aplicacoes: [], setorId: null, subprocessoId: null, galhoChave: null, galhos: [] },
  ],
  anexos: [],
  ...extra,
});

beforeAll(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
  m = {
    db: (await import("@/lib/db")).db,
    salvarProcesso: (await import("@/lib/acoes/processos")).salvarProcesso,
    editarTituloResumo: (await import("@/lib/acoes/processos")).editarTituloResumo,
    arquivarProcesso: (await import("@/lib/acoes/processos")).arquivarProcesso,
    criarUsuario: (await import("@/lib/acoes/admin")).criarUsuario,
    salvarSetor: (await import("@/lib/acoes/admin")).salvarSetor,
  };
  const setor = await m.db.setor.create({ data: { nome: "Jurídico", slug: "juridico", sigla: "JUR", cor: "#1c3b66" } });
  setorId = setor.id;
  const pessoa = (nome: string, papel: string) =>
    m.db.usuario.create({ data: { nome, email: `${nome.toLowerCase()}@teste`, senhaHash: "x", papel, setorId } });
  ana = await pessoa("Ana", "GESTOR");
  bruno = await pessoa("Bruno", "GESTOR");
}, 60_000);

afterAll(async () => {
  await m?.db.$disconnect();
  rmSync(pasta, { recursive: true, force: true });
});

describe("edição simultânea", () => {
  it("quem salva sobre uma versão desatualizada é avisado e nada é sobrescrito", async () => {
    atual = ana;
    const criado = await m.salvarProcesso(entrada());
    expect(criado.ok).toBe(true);
    const id = criado.ok ? criado.id : "";

    // Ana e Bruno abriram o editor na v1. Ana salva primeiro.
    const daAna = await m.salvarProcesso(entrada({ processoId: id, versaoBase: 1, titulo: "Versão da Ana", mudancas: "Ana mudou" }));
    expect(daAna.ok).toBe(true);

    atual = bruno;
    const doBruno = await m.salvarProcesso(entrada({ processoId: id, versaoBase: 1, titulo: "Versão do Bruno", mudancas: "Bruno mudou" }));
    expect(doBruno).toEqual({ ok: false, erro: expect.stringContaining("Ana registrou a versão 2") });

    const p = await m.db.processo.findUniqueOrThrow({ where: { id } });
    expect([p.versaoAtual, p.titulo]).toEqual([2, "Versão da Ana"]);
  });

  it("dois salvamentos ao mesmo tempo: um entra, o outro é avisado", async () => {
    atual = ana;
    const criado = await m.salvarProcesso(entrada());
    const id = criado.ok ? criado.id : "";
    const [a, b] = await Promise.all([
      m.salvarProcesso(entrada({ processoId: id, versaoBase: 1, mudancas: "primeira" })),
      m.salvarProcesso(entrada({ processoId: id, versaoBase: 1, mudancas: "segunda" })),
    ]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(await m.db.versao.count({ where: { processoId: id } })).toBe(2);
  });

  it("processos novos criados ao mesmo tempo recebem códigos diferentes", async () => {
    atual = ana;
    const criados = await Promise.all([1, 2, 3].map(() => m.salvarProcesso(entrada())));
    expect(criados.every((c) => c.ok)).toBe(true);
    const codigos = await m.db.processo.findMany({
      where: { id: { in: criados.map((c) => (c.ok ? c.id : "")) } },
      select: { codigo: true },
    });
    expect(new Set(codigos.map((c) => c.codigo)).size).toBe(3);
  });
});

describe("histórico de processos compostos", () => {
  it("o encaixe guarda a versão do subprocesso vigente ao salvar", async () => {
    atual = ana;
    const sub = await m.salvarProcesso(entrada({ titulo: "Subprocesso" }));
    const subId = sub.ok ? sub.id : "";
    await m.salvarProcesso(entrada({ processoId: subId, versaoBase: 1, mudancas: "v2 do sub" }));

    const pai = await m.salvarProcesso(
      entrada({
        titulo: "Pai",
        etapas: [
          { chave: "s", tipo: "SUBPROCESSO", titulo: "", descricao: "", responsavel: "", prazo: "", ferramentas: "", aplicacoes: [], setorId: null, subprocessoId: subId, galhoChave: null, galhos: [] },
        ],
      }),
    );
    const etapa = await m.db.etapa.findFirstOrThrow({ where: { versao: { processoId: pai.ok ? pai.id : "" } } });
    expect(etapa.subprocessoVersao).toBe(2);
  });
});

describe("auditoria da administração", () => {
  it("cadastrar uma pessoa fica registrado, sem processo", async () => {
    atual = { ...ana, papel: "ADMIN" };
    const r = await m.criarUsuario({ nome: "Carla Souza", email: "carla@teste.com.br", setorId, papel: "MEMBRO", cargo: "" });
    expect(r.ok).toBe(true);
    const evento = await m.db.evento.findFirstOrThrow({ where: { tipo: "PESSOA_CRIADA" } });
    expect(evento).toMatchObject({ processoId: null, usuarioId: ana.id });
    expect(evento.descricao).toContain("Carla Souza");
  });
});

describe("cor do setor", () => {
  const setor = (nome: string, sigla: string, cor: string) => ({ nome, sigla, cor, descricao: "" });

  it("recusa setor novo com a cor de outro setor, com ou sem maiúsculas", async () => {
    atual = { ...ana, papel: "ADMIN" };
    expect((await m.salvarSetor(null, setor("Obra", "OBR", "#d98a14"))).ok).toBe(true);
    const r = await m.salvarSetor(null, setor("Engenharia", "ENG", "#D98A14"));
    expect(r).toEqual({ ok: false, erro: "Essa cor já é do setor Obra. Escolha outra." });
    expect(await m.db.setor.count({ where: { sigla: "ENG" } })).toBe(0);
  });

  it("recusa trocar para a cor de outro setor", async () => {
    atual = { ...ana, papel: "ADMIN" };
    await m.salvarSetor(null, setor("Projetos", "PRJ", "#5b6b7f"));
    const projetos = await m.db.setor.findUniqueOrThrow({ where: { sigla: "PRJ" } });
    const r = await m.salvarSetor(projetos.id, setor("Projetos", "PRJ", "#d98a14"));
    expect(r).toEqual({ ok: false, erro: "Essa cor já é do setor Obra. Escolha outra." });
    expect((await m.db.setor.findUniqueOrThrow({ where: { id: projetos.id } })).cor).toBe("#5b6b7f");
  });

  it("quem ficou com cor repetida antes da regra salva outras mudanças sem trocar a cor", async () => {
    atual = { ...ana, papel: "ADMIN" };
    const antigo = await m.db.setor.create({ data: { nome: "Administrativo", slug: "administrativo", sigla: "ADM", cor: "#d98a14" } });
    const r = await m.salvarSetor(antigo.id, { ...setor("Administrativo", "ADM", "#d98a14"), descricao: "Rotinas administrativas." });
    expect(r.ok).toBe(true);
    expect((await m.db.setor.findUniqueOrThrow({ where: { id: antigo.id } })).descricao).toBe("Rotinas administrativas.");
  });
});

describe("prints no texto", () => {
  const chave = "c".repeat(32);
  const comPrint = (k: string) => [
    { chave: "e1", tipo: "TAREFA" as const, titulo: "Anexar a ficha", descricao: `Clique em Anexar:\n![Botão Anexar](/api/imagens/${k})`, responsavel: "", prazo: "", ferramentas: "", aplicacoes: [], setorId: null, subprocessoId: null, galhoChave: null, galhos: [] },
  ];
  const prints = (versaoId: string) => m.db.anexo.count({ where: { versaoId, tipo: "IMAGEM", arquivo: chave } });

  it("o print enviado vira anexo da versão, fora da lista de anexos, e passa para a versão seguinte", async () => {
    atual = ana;
    await m.db.upload.create({ data: { chave, nome: "print.png", mime: "image/png", tamanho: 1000, usuarioId: ana.id } });
    const r = await m.salvarProcesso(entrada({ titulo: "Com print", etapas: comPrint(chave) }));
    expect(r.ok).toBe(true);
    const id = r.ok ? r.id : "";
    const v1 = await m.db.versao.findFirstOrThrow({ where: { processoId: id, numero: 1 } });
    expect(await prints(v1.id)).toBe(1);

    const { carregarProcesso } = await import("@/lib/processos");
    const lido = await carregarProcesso(ana, id);
    if (!lido || lido.proibido) throw new Error("processo não carregado");
    expect([lido.anexosGerais.length, lido.etapas[0].anexos.length]).toEqual([0, 0]);

    // Bruno não enviou o arquivo, mas o print já é deste processo.
    atual = bruno;
    const v2 = await m.salvarProcesso(entrada({ processoId: id, versaoBase: 1, mudancas: "ajuste", etapas: comPrint(chave) }));
    expect(v2.ok).toBe(true);
    const versao2 = await m.db.versao.findFirstOrThrow({ where: { processoId: id, numero: 2 } });
    expect(await prints(versao2.id)).toBe(1);
  });

  it("recusa print que a pessoa não enviou e que não é do processo", async () => {
    atual = bruno;
    const r = await m.salvarProcesso(entrada({ etapas: comPrint("d".repeat(32)) }));
    expect(r).toEqual({ ok: false, erro: expect.stringContaining("prints do texto não foi encontrado") });
  });

  it("recusa arquivo que não é imagem citado como print", async () => {
    atual = ana;
    const pdf = "e".repeat(32);
    await m.db.upload.create({ data: { chave: pdf, nome: "contrato.pdf", mime: "application/pdf", tamanho: 1000, usuarioId: ana.id } });
    const r = await m.salvarProcesso(entrada({ etapas: comPrint(pdf) }));
    expect(r.ok).toBe(false);
  });
});

describe("bifurcação ao salvar", () => {
  const etapa = (chave: string, extra: Partial<ProcessoEntrada["etapas"][number]> = {}): ProcessoEntrada["etapas"][number] => ({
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
  const decisao = (galhos: string[]) =>
    etapa("d", { tipo: "DECISAO", titulo: "Tipo de condômino", galhos: galhos.map((g) => ({ chave: g, titulo: `Caminho ${g}`, descricao: "" })) });

  it("grava os caminhos com as suas etapas, e a leitura devolve a árvore", async () => {
    atual = ana;
    const r = await m.salvarProcesso(
      entrada({
        titulo: "Adesão com caminhos",
        etapas: [
          etapa("comum"),
          etapa("pj2", { galhoChave: "pj" }),
          decisao(["pf", "pj"]),
          etapa("pf1", { galhoChave: "pf" }),
          etapa("pj1", { galhoChave: "pj" }),
        ],
      }),
    );
    expect(r.ok).toBe(true);
    const id = r.ok ? r.id : "";

    const { carregarProcesso } = await import("@/lib/processos");
    const lido = await carregarProcesso(ana, id);
    if (!lido || lido.proibido) throw new Error("processo não carregado");
    expect(lido.etapas.map((e) => e.titulo)).toEqual(["Etapa comum", "Tipo de condômino"]);
    expect(lido.etapas[1].galhos.map((g) => [g.titulo, g.etapas.map((e) => e.titulo)])).toEqual([
      ["Caminho pf", ["Etapa pf1"]],
      ["Caminho pj", ["Etapa pj2", "Etapa pj1"]],
    ]);
  });

  it("recusa bifurcação com um caminho só", async () => {
    atual = ana;
    const r = await m.salvarProcesso(entrada({ etapas: [decisao(["unico"])] }));
    expect(r).toEqual({ ok: false, erro: expect.stringContaining("pelo menos dois caminhos") });
  });

  it("recusa bifurcação dentro de um caminho", async () => {
    atual = ana;
    const dentro = { ...decisao(["x", "y"]), chave: "d2", galhoChave: "a" };
    const r = await m.salvarProcesso(entrada({ etapas: [decisao(["a", "b"]), dentro] }));
    expect(r).toEqual({ ok: false, erro: expect.stringContaining("dentro de um caminho de outra bifurcação") });
  });
});

describe("acesso escolhido ao documentar", () => {
  it("o processo novo nasce com o acesso escolhido; sem escolha, só o setor", async () => {
    atual = ana;
    const oculto = await m.salvarProcesso(entrada({ titulo: "Processo oculto", visibilidade: "OCULTO" }));
    const padrao = await m.salvarProcesso(entrada({ titulo: "Processo do setor" }));
    if (!oculto.ok || !padrao.ok) throw new Error("não salvou");
    expect((await m.db.processo.findUniqueOrThrow({ where: { id: oculto.id } })).visibilidade).toBe("OCULTO");
    expect((await m.db.processo.findUniqueOrThrow({ where: { id: padrao.id } })).visibilidade).toBe("SETOR");
  });

  it("uma nova versão não muda o acesso, mesmo que a escolha venha junto", async () => {
    atual = ana;
    const criado = await m.salvarProcesso(entrada({ titulo: "Processo público", visibilidade: "PUBLICO" }));
    if (!criado.ok) throw new Error(criado.erro);
    const v2 = await m.salvarProcesso(entrada({ processoId: criado.id, versaoBase: 1, mudancas: "Ajuste", visibilidade: "OCULTO" }));
    expect(v2.ok).toBe(true);
    expect((await m.db.processo.findUniqueOrThrow({ where: { id: criado.id } })).visibilidade).toBe("PUBLICO");
  });

  it("recusa um acesso que não existe", async () => {
    atual = ana;
    const r = await m.salvarProcesso(entrada({ visibilidade: "TODOS" as never }));
    expect(r.ok).toBe(false);
  });
});

describe("título e resumo sem nova versão", () => {
  const criarComDuasVersoes = async () => {
    atual = ana;
    const criado = await m.salvarProcesso(entrada({ titulo: "Pagamento a fornecedor", resumo: "" }));
    if (!criado.ok) throw new Error(criado.erro);
    const v2 = await m.salvarProcesso(entrada({ processoId: criado.id, versaoBase: 1, titulo: "Pagamento a fornecedor", mudancas: "Ajuste" }));
    if (!v2.ok) throw new Error(v2.erro);
    return criado.id;
  };
  const versoes = (processoId: string) => m.db.versao.findMany({ where: { processoId }, orderBy: { numero: "asc" } });

  it("muda o processo e a versão vigente, deixa a antiga como era e registra o valor de antes", async () => {
    const id = await criarComDuasVersoes();
    expect(await m.editarTituloResumo(id, { titulo: "  Pagamento a fornecedores  ", resumo: "Da nota ao pagamento." })).toEqual({ ok: true });
    const p = await m.db.processo.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ titulo: "Pagamento a fornecedores", resumo: "Da nota ao pagamento.", versaoAtual: 2 });
    expect((await versoes(id)).map((v) => [v.numero, v.titulo, v.resumo])).toEqual([
      [1, "Pagamento a fornecedor", ""],
      [2, "Pagamento a fornecedores", "Da nota ao pagamento."],
    ]);
    const eventos = await m.db.evento.findMany({ where: { processoId: id, tipo: { in: ["RENOMEOU", "RESUMO"] } }, orderBy: { tipo: "asc" } });
    expect(eventos.map((e) => [e.tipo, e.descricao, e.usuarioId])).toEqual([
      ["RENOMEOU", "renomeou o processo, que se chamava “Pagamento a fornecedor”", ana.id],
      ["RESUMO", "alterou o resumo, que estava vazio", ana.id],
    ]);
  });

  it("sem mudança, não registra nada; mudando só o resumo, registra só o resumo", async () => {
    const id = await criarComDuasVersoes();
    expect(await m.editarTituloResumo(id, { titulo: "Pagamento a fornecedor", resumo: "" })).toEqual({ ok: true });
    expect(await m.db.evento.count({ where: { processoId: id, tipo: { in: ["RENOMEOU", "RESUMO"] } } })).toBe(0);
    await m.editarTituloResumo(id, { titulo: "Pagamento a fornecedor", resumo: "Primeiro resumo" });
    await m.editarTituloResumo(id, { titulo: "Pagamento a fornecedor", resumo: "Segundo resumo" });
    const eventos = await m.db.evento.findMany({ where: { processoId: id, tipo: { in: ["RENOMEOU", "RESUMO"] } }, orderBy: { criadoEm: "asc" } });
    expect(eventos.map((e) => e.descricao)).toEqual(["alterou o resumo, que estava vazio", "alterou o resumo, que era “Primeiro resumo”"]);
  });

  it("só quem edita o processo muda, com título válido e processo ativo", async () => {
    const id = await criarComDuasVersoes();
    const caio = await m.db.usuario.create({ data: { nome: "Caio", email: `caio-${id}@teste`, senhaHash: "x", papel: "MEMBRO", setorId } });
    atual = { id: caio.id, nome: caio.nome, papel: caio.papel, setorId: caio.setorId };
    expect(await m.editarTituloResumo(id, { titulo: "Outro nome", resumo: "" })).toEqual({ ok: false, erro: "Você não pode editar este processo." });
    atual = ana;
    expect(await m.editarTituloResumo(id, { titulo: "ab", resumo: "" })).toEqual({ ok: false, erro: "Dê um título ao processo (mínimo 3 caracteres)." });
    expect(await m.editarTituloResumo(id, { titulo: "Pagamento", resumo: "x".repeat(601) })).toEqual({ ok: false, erro: "O resumo passa de 600 caracteres." });
    await m.arquivarProcesso(id, true);
    expect(await m.editarTituloResumo(id, { titulo: "Outro nome", resumo: "" })).toEqual({
      ok: false,
      erro: "Reative o processo para editar o título e o resumo.",
    });
    expect((await m.db.processo.findUniqueOrThrow({ where: { id } })).titulo).toBe("Pagamento a fornecedor");
  });
});
