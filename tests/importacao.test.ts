// Importação de processos: leitura do .zip (inclusive os gerados pelo Python e pelo Windows),
// conferência do arquivo e o caminho inteiro até o salvar, num SQLite temporário.
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ErroZip, lerZip } from "@/lib/importacao/zip";

const pasta = mkdtempSync(path.join(tmpdir(), "central-importacao-"));
process.env.DATABASE_URL = `file:${path.join(pasta, "teste.db").replace(/\\/g, "/")}`;
process.env.STORAGE_DIR = path.join(pasta, "uploads");

type Pessoa = { id: string; papel: string; setorId: string; nome: string };
let atual: Pessoa | null = null;
vi.mock("@/lib/auth", () => ({
  exigirUsuario: async () => atual,
  exigirAdmin: async () => atual,
  gerarSenhaProvisoria: () => "Provisoria123",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const LIMITES = { arquivos: 50, total: 10 * 1024 * 1024, porArquivo: 1024 * 1024 };

type Entrada = { nome: string; conteudo: Buffer | string; guardado?: boolean; flags?: number };

// Monta um .zip mínimo, igual ao que os compactadores gravam: cabeçalho local, diretório
// central e registro final.
function montarZip(entradas: Entrada[]): Buffer {
  const partes: Buffer[] = [];
  const centrais: Buffer[] = [];
  let offset = 0;
  for (const e of entradas) {
    const dados = Buffer.isBuffer(e.conteudo) ? e.conteudo : Buffer.from(e.conteudo);
    const compactado = e.guardado ? dados : deflateRawSync(dados);
    const nome = Buffer.from(e.nome, "utf8");
    const metodo = e.guardado ? 0 : 8;
    const flags = e.flags ?? 0x800;
    const crc = crc32(dados) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(metodo, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compactado.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nome.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(metodo, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compactado.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nome.length, 28);
    central.writeUInt32LE(offset, 42);
    partes.push(local, nome, compactado);
    centrais.push(central, nome);
    offset += 30 + nome.length + compactado.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(entradas.length, 8);
  fim.writeUInt16LE(entradas.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(offset, 16);
  return Buffer.concat([...partes, diretorio, fim]);
}

const fixture = (nome: string) => readFileSync(path.join(__dirname, "fixtures", "importacao", nome));

describe("leitura do .zip", () => {
  it("lê arquivos guardados e compactados, com nome acentuado", () => {
    const zip = montarZip([
      { nome: "processo.json", conteudo: "{}" },
      { nome: "arquivos/ação.png", conteudo: PNG, guardado: true },
      { nome: "arquivos/vazio.txt", conteudo: "" },
    ]);
    const lidos = lerZip(zip, LIMITES);
    expect([...lidos.keys()]).toEqual(["processo.json", "arquivos/ação.png", "arquivos/vazio.txt"]);
    expect(lidos.get("arquivos/ação.png")!.equals(PNG)).toBe(true);
    expect(lidos.get("arquivos/vazio.txt")!.length).toBe(0);
  });

  it("deixa de fora o lixo do macOS e do Windows", () => {
    const zip = montarZip([
      { nome: "processo.json", conteudo: "{}" },
      { nome: "__MACOSX/._processo.json", conteudo: "x" },
      { nome: "arquivos/.DS_Store", conteudo: "x" },
      { nome: "arquivos/Thumbs.db", conteudo: "x" },
    ]);
    expect([...lerZip(zip, LIMITES).keys()]).toEqual(["processo.json"]);
  });

  it("recusa arquivo corrompido, com senha, grande demais ou que não é .zip", () => {
    const bom = montarZip([{ nome: "a.txt", conteudo: "conteúdo de teste", guardado: true }]);
    const corrompido = Buffer.from(bom);
    corrompido[31 + "a.txt".length] ^= 0xff;
    expect(() => lerZip(corrompido, LIMITES)).toThrow(/corrompido/);
    expect(() => lerZip(montarZip([{ nome: "a.txt", conteudo: "x", flags: 0x801 }]), LIMITES)).toThrow(/senha/);
    expect(() => lerZip(montarZip([{ nome: "grande.bin", conteudo: Buffer.alloc(2 * 1024 * 1024) }]), LIMITES)).toThrow(/limite por arquivo/);
    expect(() => lerZip(Buffer.from("não sou um zip"), LIMITES)).toThrow(ErroZip);
  });

  it("lê o .zip do Python e o do Windows, que põe a pasta e barras invertidas nos nomes", async () => {
    const { abrirPacote } = await import("@/lib/importacao/importar");
    for (const nome of ["python-deflate.zip", "windows-pasta.zip"]) {
      const pacote = abrirPacote(fixture(nome));
      expect((pacote.json as { titulo: string }).titulo, nome).toBe("Processo de teste do importador");
      expect([...pacote.arquivos.keys()].sort(), nome).toEqual(["arquivos/modelo.xlsx", "arquivos/print.png"]);
      expect(pacote.arquivos.get("arquivos/print.png")!.equals(PNG), nome).toBe(true);
    }
  });

  it("explica o que falta quando o .zip não tem processo.json ou tem dois", async () => {
    const { abrirPacote } = await import("@/lib/importacao/importar");
    expect(() => abrirPacote(montarZip([{ nome: "leia-me.txt", conteudo: "x" }]))).toThrow(/não tem o arquivo processo.json/);
    expect(() =>
      abrirPacote(montarZip([{ nome: "a/processo.json", conteudo: "{}" }, { nome: "b/processo.json", conteudo: "{}" }])),
    ).toThrow(/mais de um processo.json/);
    expect(() => abrirPacote(Buffer.from("%PDF-1.7"))).toThrow(/não é um processo.json nem um .zip/);
    expect(() => abrirPacote(Buffer.from('{"titulo": '))).toThrow(/erro de JSON/);
  });

  it("recusa, antes de conferir o conteúdo, um processo.json grande demais ou com campos demais", async () => {
    const { abrirPacote } = await import("@/lib/importacao/importar");
    // Um milhão de etapas vazias cabe em 3 MB e, sem este teto, gerava um milhão de erros no esquema.
    const milEtapas = Buffer.from(`{"titulo":"x","etapas":[${Array(1_000_000).fill("{}").join(",")}]}`);
    const inicio = performance.now();
    expect(() => abrirPacote(milEtapas)).toThrow(/mais de 20\.000 campos/);
    expect(performance.now() - inicio).toBeLessThan(2000);
    expect(() => abrirPacote(Buffer.from(`{"titulo":"${"x".repeat(6 * 1024 * 1024)}"}`))).toThrow(/passa de 5 MB/);
    const zipGrande = montarZip([{ nome: "processo.json", conteudo: `{"titulo":"${"x".repeat(6 * 1024 * 1024)}"}` }]);
    expect(() => abrirPacote(zipGrande)).toThrow(/processo.json passa de 5 MB/);
  });
});

type Modulos = {
  db: typeof import("@/lib/db").db;
  salvarProcesso: typeof import("@/lib/acoes/processos").salvarProcesso;
  imp: typeof import("@/lib/importacao/importar");
};
let m: Modulos;
let sup: string;
let obr: string;
let jur: string;
let ana: Pessoa;
let admin: Pessoa;
let jurId: string;

beforeAll(async () => {
  execSync("npx prisma migrate deploy", { env: process.env, stdio: "ignore" });
  m = {
    db: (await import("@/lib/db")).db,
    salvarProcesso: (await import("@/lib/acoes/processos")).salvarProcesso,
    imp: await import("@/lib/importacao/importar"),
  };
  const setor = async (nome: string, sigla: string, ordem: number) =>
    (await m.db.setor.create({ data: { nome, slug: sigla.toLowerCase(), sigla, cor: "#1c3b66", ordem } })).id;
  sup = await setor("Suprimentos", "SUP", 1);
  obr = await setor("Obra", "OBR", 2);
  jur = await setor("Jurídico", "JUR", 3);
  const pessoa = async (nome: string, papel: string, setorId: string): Promise<Pessoa> => {
    const p = await m.db.usuario.create({ data: { nome, email: `${nome.toLowerCase()}@teste`, senhaHash: "x", papel, setorId } });
    return { id: p.id, papel, setorId, nome };
  };
  ana = await pessoa("Ana", "MEMBRO", sup);
  admin = await pessoa("Admin", "ADMIN", jur);

  // Um processo do Jurídico, público, para ser encaixado como subprocesso.
  atual = admin;
  const r = await m.salvarProcesso({
    processoId: null,
    versaoBase: null,
    setorId: jur,
    visibilidade: null,
    titulo: "Elaboração do contrato",
    resumo: "",
    tags: [],
    objetivo: "",
    gatilho: "",
    resultado: "",
    instrucoes: "",
    mudancas: "",
    aplicacoes: [],
    etapas: [{ chave: "j1", tipo: "TAREFA", titulo: "Redigir", descricao: "", responsavel: "", prazo: "", ferramentas: "", aplicacoes: [], setorId: null, subprocessoId: null, galhoChave: null, galhos: [] }],
    anexos: [],
  });
  if (!r.ok) throw new Error(r.erro);
  jurId = r.id;
  await m.db.processo.update({ where: { id: jurId }, data: { visibilidade: "PUBLICO" } });
}, 60_000);

afterAll(async () => {
  await m?.db.$disconnect();
  rmSync(pasta, { recursive: true, force: true });
});

// O arquivo como o Claude escreveria, solto o bastante para cada teste estragar um pedaço.
type Objeto = Record<string, unknown>;
type EtapaTeste = Objeto & { anexos?: Objeto[]; caminhos?: (Objeto & { etapas: Objeto[] })[] };
type ArquivoTeste = Objeto & { etapas: EtapaTeste[] };

const processoCompleto = (): ArquivoTeste => ({
  formato: "central-de-processos/1",
  titulo: "Compra de materiais para obra",
  resumo: "Da solicitação da obra ao pedido de compra.",
  palavrasChave: ["compra", "cotação"],
  quandoComeca: "Quando a obra precisa de material.",
  instrucoesGerais: "Siga a pasta do SharePoint.\n\n![Pasta do processo](arquivos/pasta.png)",
  anexos: [{ tipo: "link", nome: "SharePoint de Suprimentos", url: "https://exemplo.sharepoint.com" }],
  etapas: [
    {
      tipo: "Tarefa",
      titulo: "Solicitar o material",
      setor: "obra",
      quemFaz: "Engenheiro da obra",
      comoFazer: "Abra a solicitação.\n\n![Tela da solicitação](arquivos/tela.png)",
      anexos: [{ tipo: "Modelo", nome: "Planilha de itens", paraQueServe: "Itens e quantidades", arquivo: "planilha.xlsx" }],
    },
    {
      tipo: "bifurcação",
      pergunta: "O valor passa da alçada?",
      setor: "SUP",
      caminhos: [
        { nome: "Passa", quandoSeguir: "Acima da alçada.", etapas: [{ tipo: "subprocesso", codigo: "jur-001", prazo: "2 dias" }] },
        { nome: "Não passa", etapas: [{ tipo: "tarefa", titulo: "Aprovar direto" }] },
      ],
    },
    { tipo: "tarefa", titulo: "Emitir o pedido de compra" },
  ],
});

const zipDe = (json: unknown, extras: Entrada[] = []) =>
  montarZip([{ nome: "processo.json", conteudo: JSON.stringify(json) }, ...extras]);

const arquivosPadrao: Entrada[] = [
  { nome: "arquivos/pasta.png", conteudo: PNG },
  { nome: "arquivos/tela.png", conteudo: PNG },
  { nome: "arquivos/Planilha.xlsx", conteudo: "planilha de teste" },
  { nome: "arquivos/sobrou.pdf", conteudo: "%PDF de teste" },
];

async function importar(quem: Pessoa, json: unknown, extras: Entrada[] = arquivosPadrao) {
  return m.imp.montarRascunho(quem, m.imp.abrirPacote(zipDe(json, extras)), "compras.zip");
}

async function problemasDe(json: unknown, extras: Entrada[] = arquivosPadrao) {
  try {
    await importar(ana, json, extras);
  } catch (erro) {
    if (erro instanceof m.imp.ErroImportacao) return erro.problemas;
    throw erro;
  }
  throw new Error("A importação deveria ter falhado.");
}

describe("importação até o salvar", () => {
  it("monta o rascunho com bifurcação, subprocesso, prints e anexos, e o salvar aceita", async () => {
    const { rascunho, avisos } = await importar(ana, processoCompleto());

    expect(rascunho.setorId).toBe(sup);
    expect(rascunho.tags).toBe("compra, cotação");
    expect(rascunho.mudancas).toContain("compras.zip");
    const [solicitar, decisao, sub, direto, pedido] = rascunho.etapas;
    expect(rascunho.etapas.map((e) => e.tipo)).toEqual(["TAREFA", "DECISAO", "SUBPROCESSO", "TAREFA", "TAREFA"]);
    expect(solicitar.setorId).toBe(obr);
    expect(solicitar.responsavel).toBe("Engenheiro da obra");
    expect(solicitar.descricao).toMatch(/!\[Tela da solicitação\]\(\/api\/imagens\/[a-f0-9]{32}\)/);
    expect(rascunho.instrucoes).toMatch(/!\[Pasta do processo\]\(\/api\/imagens\/[a-f0-9]{32}\)/);
    expect(decisao.galhos.map((g) => g.titulo)).toEqual(["Passa", "Não passa"]);
    expect(decisao.setorId).toBe(sup);
    expect(sub.galhoChave).toBe(decisao.galhos[0].chave);
    expect(sub.subprocessoId).toBe(jurId);
    expect(sub.titulo).toBe("Elaboração do contrato");
    expect(direto.galhoChave).toBe(decisao.galhos[1].chave);
    expect(pedido.galhoChave).toBeNull();

    const modelo = rascunho.anexos.find((a) => a.tipo === "MODELO")!;
    expect(modelo.etapaChave).toBe(solicitar.chave);
    expect(modelo.arquivoNome).toBe("Planilha.xlsx");
    expect(await m.db.upload.findFirst({ where: { chave: modelo.arquivo!, usuarioId: ana.id } })).not.toBeNull();
    expect(rascunho.anexos.find((a) => a.tipo === "LINK")).toMatchObject({ url: "https://exemplo.sharepoint.com", etapaChave: null });
    expect(avisos.join(" ")).toContain("arquivos/sobrou.pdf");

    atual = ana;
    const r = await m.salvarProcesso({
      ...rascunho,
      processoId: null,
      versaoBase: null,
      visibilidade: null,
      aplicacoes: [],
      tags: rascunho.tags.split(", "),
    });
    if (!r.ok) throw new Error(r.erro);
    const salvo = await m.db.processo.findUniqueOrThrow({
      where: { id: r.id },
      include: { versoes: { include: { etapas: { include: { galhos: true } }, anexos: true } } },
    });
    expect(salvo.codigo).toBe("SUP-001");
    const v = salvo.versoes[0];
    expect(v.etapas).toHaveLength(5);
    expect(v.etapas.find((e) => e.tipo === "DECISAO")!.galhos).toHaveLength(2);
    expect(v.anexos.map((a) => a.tipo).sort()).toEqual(["IMAGEM", "IMAGEM", "LINK", "MODELO"]);
    expect(v.mudancas).toContain("importado do arquivo compras.zip");
  });

  it("aponta cada problema com o lugar dele", async () => {
    const p = processoCompleto();
    p.etapas[0].setor = "Diretoria";
    p.etapas[0].anexos![0].arquivo = "arquivos/nao-existe.xlsx";
    p.etapas[1].caminhos![0].etapas[0].codigo = "FIN-999";
    p.instrucoesGerais = "![Print](arquivos/sobrou.pdf)";
    const problemas = await problemasDe(p);
    expect(problemas).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^Etapa 1 \("Solicitar o material"\): o setor "Diretoria" não existe na Central\. Use a sigla de um destes: SUP \(Suprimentos\)/),
        expect.stringMatching(/^Etapa 1 \("Solicitar o material"\), anexo 1: o anexo "Planilha de itens" aponta para "arquivos\/nao-existe.xlsx"/),
        expect.stringMatching(/^Etapa 2, caminho 1 \("Passa"\), etapa 1: não há processo com o código "FIN-999" que você possa encaixar/),
        expect.stringMatching(/^Instruções gerais: "arquivos\/sobrou.pdf" não é uma imagem/),
      ]),
    );
  });

  it("recusa bifurcação dentro de caminho, campo obrigatório vazio e tipo errado, em português", async () => {
    const p = processoCompleto();
    p.etapas[1].caminhos![1].etapas.push({ tipo: "bifurcacao", pergunta: "Outra?", caminhos: [] });
    p.etapas.push({ tipo: "tarefa", titulo: "" });
    p.palavrasChave = "compra";
    const problemas = await problemasDe(p);
    expect(problemas).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Etapa 2, caminho 2, etapa 2 › campo "tipo": dentro de um caminho, o tipo precisa ser "tarefa" ou "subprocesso"'),
        expect.stringContaining("Etapa 4 › campo \"titulo\": falta o título."),
        expect.stringContaining("Campo \"palavrasChave\": precisa ser uma lista, e veio um texto."),
      ]),
    );
  });

  it("não deixa encaixar processo que a pessoa não vê, com a mesma mensagem de um código que não existe", async () => {
    await m.db.processo.update({ where: { id: jurId }, data: { visibilidade: "SETOR" } });
    const semAcesso = await problemasDe(processoCompleto());
    await m.db.processo.update({ where: { id: jurId }, data: { visibilidade: "PUBLICO" } });
    expect(semAcesso.join(" ")).toContain('não há processo com o código "jur-001" que você possa encaixar');
    const p = processoCompleto();
    p.etapas[1].caminhos![0].etapas[0].codigo = "JUR-999";
    expect((await problemasDe(p)).join(" ")).toContain('não há processo com o código "JUR-999" que você possa encaixar');
  });

  it("texto com milhares de '![' sem fechar é conferido sem travar", async () => {
    const p = { ...processoCompleto(), instrucoesGerais: "![](".repeat(12_000) };
    const inicio = performance.now();
    await importar(ana, p);
    expect(performance.now() - inicio).toBeLessThan(3000);
  });

  it("só o administrador escolhe o setor do processo", async () => {
    const p = { ...processoCompleto(), setor: "OBR" };
    const daAna = await importar(ana, p);
    expect(daAna.rascunho.setorId).toBe(sup);
    expect(daAna.avisos.join(" ")).toContain("só o administrador");
    const doAdmin = await importar(admin, p);
    expect(doAdmin.rascunho.setorId).toBe(obr);
  });

  it("o exemplo das instruções para o Claude importa sem nenhum problema", async () => {
    const { textoInstrucoes } = await import("@/lib/importacao/instrucoes");
    const setores = await m.db.setor.findMany({ orderBy: { ordem: "asc" } });
    const texto = textoInstrucoes({
      geradoEm: "22/10/2026",
      setores,
      processos: [{ codigo: "JUR-001", titulo: "Elaboração do contrato", setor: "Jurídico" }],
    });
    const blocos = [...texto.matchAll(/```json\n([\s\S]*?)\n```/g)].map((b) => b[1]);
    const exemplo = JSON.parse(blocos[0]);
    const { rascunho, avisos } = await importar(admin, exemplo, [
      { nome: "arquivos/print-planilha.png", conteudo: PNG },
      { nome: "arquivos/planilha-pedido.xlsx", conteudo: "planilha" },
    ]);
    expect(rascunho.etapas.map((e) => e.tipo)).toEqual(["TAREFA", "DECISAO", "TAREFA", "TAREFA", "TAREFA"]);
    expect(avisos).toEqual([]);
    const sub = JSON.parse(blocos[1]);
    expect((await importar(ana, { titulo: "Com subprocesso", etapas: [sub] }, [])).rascunho.etapas[0].subprocessoId).toBe(jurId);
  });

  it("importa só o .json, com imagem embutida, e o rascunho abre só para quem importou", async () => {
    const json = {
      titulo: "Processo sem arquivos",
      etapas: [{ tipo: "tarefa", titulo: "Fazer a etapa", comoFazer: `![Print](data:image/png;base64,${PNG.toString("base64")})` }],
    };
    const importacao = await m.imp.montarRascunho(ana, m.imp.abrirPacote(Buffer.from(JSON.stringify(json))), "processo.json");
    expect(importacao.rascunho.etapas[0].descricao).toMatch(/\/api\/imagens\/[a-f0-9]{32}/);
    const chave = await m.imp.guardarRascunho(ana, importacao);
    expect((await m.imp.lerRascunho(ana, chave))?.rascunho.titulo).toBe("Processo sem arquivos");
    expect(await m.imp.lerRascunho(admin, chave)).toBeNull();
    expect(await m.imp.lerRascunho(ana, "0".repeat(32))).toBeNull();
  });
});
