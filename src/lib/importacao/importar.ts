// Importação de processos: lê o arquivo (.zip com processo.json e arquivos, ou só o .json),
// confere tudo e monta o rascunho que o editor abre já preenchido. Nada vira processo aqui: quem
// importa revisa no editor e salva, e o salvar passa pelas regras de sempre (salvarProcesso).
// Os arquivos entram como envios de quem importou, do mesmo jeito que no editor; se ninguém
// salvar, a limpeza automática apaga tudo depois de 24 horas.
import type { ZodErrorMap } from "zod";
import { db } from "../db";
import { CHAVE_ARQUIVO, SemEspaco, TAMANHO_MAXIMO, conferirEspaco, guardarArquivo, lerArquivo } from "../armazenamento";
import { TAMANHO_MAXIMO_IMAGEM, tipoDaImagem, urlImagem } from "../imagens";
import { podeVer, type QuemAcessa } from "../permissoes";
import type { AnexoEntrada, EtapaEntrada } from "../tipos";
import { ErroZip, lerZip } from "./zip";
import {
  FORMATO,
  esquemaArquivo,
  normalizarNome,
  ondeEsta,
  type AnexoArquivo,
  type ArquivoImportacao,
  type SubprocessoArquivo,
  type TarefaArquivo,
} from "./formato";

export const TAMANHO_MAXIMO_PACOTE = 50 * 1024 * 1024;
export const MIME_RASCUNHO = "application/x-central-rascunho+json";
// O que fica na memória ao conferir: o .zip, os arquivos descompactados e o processo.json. Os
// tetos mantêm uma importação grande bem dentro do 1 GB do container.
const LIMITES_ZIP = { arquivos: 300, total: 100 * 1024 * 1024, porArquivo: TAMANHO_MAXIMO };
const MAX_JSON = 5 * 1024 * 1024;
const MAX_CAMPOS = 20000;
const MAX_PROBLEMAS = 15;
// Os mesmos tetos do salvar: acima deles o editor abriria um rascunho que não pode ser salvo.
const MAX_ETAPAS = 300;
const MAX_ANEXOS = 300;

export class ErroImportacao extends Error {
  constructor(readonly problemas: string[]) {
    super(problemas[0]);
  }
}

export type Pacote = { json: unknown; arquivos: Map<string, Buffer> };

// O que o editor recebe como "inicial", menos os dados de exibição dos subprocessos, que a
// página calcula na hora com a permissão de quem abre.
export type Rascunho = {
  titulo: string;
  resumo: string;
  tags: string;
  setorId: string;
  objetivo: string;
  gatilho: string;
  resultado: string;
  instrucoes: string;
  mudancas: string;
  etapas: EtapaEntrada[];
  anexos: AnexoEntrada[];
};

export type Importacao = { origem: string; avisos: string[]; rascunho: Rascunho };

// ---------------------------------------------------------------------------- leitura do arquivo

const ASSINATURA_ZIP = [Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from([0x50, 0x4b, 0x05, 0x06])];

export function abrirPacote(dados: Buffer): Pacote {
  if (dados.length > TAMANHO_MAXIMO_PACOTE) throw new ErroImportacao([`O arquivo passa do limite de ${TAMANHO_MAXIMO_PACOTE / 1024 / 1024} MB.`]);
  if (!ASSINATURA_ZIP.some((a) => dados.subarray(0, 4).equals(a))) {
    return { json: lerJson(dados, "O arquivo"), arquivos: new Map() };
  }

  let todos: Map<string, Buffer>;
  try {
    todos = lerZip(dados, LIMITES_ZIP);
  } catch (erro) {
    if (erro instanceof ErroZip) throw new ErroImportacao([erro.message]);
    throw erro;
  }

  // O processo.json fica na raiz, ou numa pasta só: no Windows, compactar a pasta inteira põe
  // o nome dela na frente de tudo.
  const candidatos = [...todos.keys()].filter((n) => n.split("/").pop()?.toLowerCase() === "processo.json");
  if (!candidatos.length) throw new ErroImportacao(["O .zip não tem o arquivo processo.json."]);
  const nivel = (n: string) => n.split("/").length;
  const raiz = candidatos.reduce((a, b) => (nivel(b) < nivel(a) ? b : a));
  if (candidatos.filter((c) => nivel(c) === nivel(raiz)).length > 1) {
    throw new ErroImportacao(["O .zip tem mais de um processo.json. Importe um processo por vez."]);
  }
  const prefixo = raiz.slice(0, raiz.length - "processo.json".length);
  const arquivos = new Map<string, Buffer>();
  for (const [nome, conteudo] of todos) {
    if (nome !== raiz && nome.startsWith(prefixo)) arquivos.set(nome.slice(prefixo.length), conteudo);
  }
  return { json: lerJson(todos.get(raiz)!, "O processo.json"), arquivos };
}

function lerJson(dados: Buffer, nome: string): unknown {
  if (dados.length > MAX_JSON) {
    throw new ErroImportacao([`${nome} passa de 5 MB. Um processo cabe em bem menos: os arquivos vão na pasta arquivos/, não dentro do texto.`]);
  }
  const texto = dados.toString("utf8").replace(/^﻿/, "");
  if (!texto.trimStart().startsWith("{")) {
    throw new ErroImportacao([`${nome} não é um processo.json nem um .zip. Envie o .zip gerado pelo Claude ou o processo.json.`]);
  }
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch (erro) {
    throw new ErroImportacao([`${nome} tem um erro de JSON (${(erro as Error).message}). Peça ao Claude para gerar o arquivo de novo.`]);
  }
  conferirTamanho(json, nome);
  return json;
}

// Antes do esquema: um processo.json com um milhão de itens vazios faria o zod gerar um milhão de
// erros e estourar a memória. Um processo de verdade tem poucos milhares de campos.
function conferirTamanho(json: unknown, nome: string) {
  let campos = 0;
  const pilha: unknown[] = [json];
  while (pilha.length) {
    const v = pilha.pop();
    const filhos = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : [];
    campos += filhos.length;
    if (campos > MAX_CAMPOS) {
      throw new ErroImportacao([`${nome} tem mais de ${MAX_CAMPOS.toLocaleString("pt-BR")} campos. Um processo cabe em bem menos: peça ao Claude para gerar o arquivo de novo.`]);
    }
    for (const f of filhos) pilha.push(f);
  }
}

// ---------------------------------------------------------------------------- conferência

const NOMES_TIPO: Record<string, string> = {
  string: "um texto",
  number: "um número",
  boolean: "verdadeiro ou falso",
  array: "uma lista",
  object: "um objeto",
  null: "vazio (null)",
};

// Traduz as mensagens genéricas do zod. A mensagem própria de um campo, escrita no esquema
// ("falta o título"), passa direto: este mapa tem prioridade sobre ela.
const mapaErros: ZodErrorMap = (issue, ctx) => {
  const generica = ctx.defaultError === "Required" || /^(Expected |Invalid |String must|Array must)/.test(ctx.defaultError);
  if (!generica) return { message: ctx.defaultError };
  if (issue.code === "invalid_type") {
    if (issue.received === "undefined") return { message: "está faltando" };
    return { message: `precisa ser ${NOMES_TIPO[issue.expected] ?? issue.expected}, e veio ${NOMES_TIPO[issue.received] ?? issue.received}` };
  }
  if (issue.code === "too_small") {
    return { message: issue.type === "array" ? `precisa de pelo menos ${issue.minimum} item` : `precisa de pelo menos ${issue.minimum} caracteres` };
  }
  if (issue.code === "too_big") {
    return { message: issue.type === "array" ? `passa de ${issue.maximum} itens` : `passa de ${issue.maximum} caracteres` };
  }
  return { message: ctx.defaultError };
};

const comLetraMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// Quantificadores limitados e sem "(" no endereço: sem isso, um texto com milhares de "![" ou
// "![](" sem fechar faria a busca voltar ao começo a cada um (tempo quadrático), travando a Central.
const IMAGEM_NO_TEXTO = /!\[([^\]\n]{0,300})\]\(\s*<?([^()\s<>]{1,60000})>?(?:\s+["'][^"'\n]{0,300}["'])?\s*\)/g;

const EXTENSOES: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  zip: "application/zip",
  skill: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

const mimeDoNome = (nome: string) => EXTENSOES[nome.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

type Arquivo = { nome: string; conteudo: Buffer; mime: string };

export async function montarRascunho(u: QuemAcessa, pacote: Pacote, origem: string): Promise<Importacao> {
  const lido = esquemaArquivo.safeParse(pacote.json, { errorMap: mapaErros });
  if (!lido.success) {
    const { issues } = lido.error;
    const problemas = issues.slice(0, MAX_PROBLEMAS).map((i) => {
      const onde = ondeEsta(i.path);
      return onde ? `${onde}: ${i.message}.` : `${comLetraMaiuscula(i.message)}.`;
    });
    if (issues.length > MAX_PROBLEMAS) problemas.push(`E mais ${issues.length - MAX_PROBLEMAS} problema(s) parecidos.`);
    throw new ErroImportacao(problemas);
  }
  const p: ArquivoImportacao = lido.data;
  const problemas: string[] = [];
  const avisos: string[] = [];
  if (p.formato && p.formato !== FORMATO) {
    problemas.push(`O arquivo diz "formato": "${p.formato}", mas a Central lê "${FORMATO}". Gere o arquivo de novo com as instruções atuais.`);
  }

  // Setores pela sigla ou pelo nome, sem diferença de acento e maiúscula.
  const setores = await db.setor.findMany({ select: { id: true, nome: true, sigla: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }] });
  const setorPorNome = new Map<string, (typeof setores)[number]>();
  for (const s of setores) {
    setorPorNome.set(normalizarNome(s.sigla), s);
    setorPorNome.set(normalizarNome(s.nome), s);
  }
  const listaSetores = setores.map((s) => `${s.sigla} (${s.nome})`).join(", ");
  const setorDe = (valor: string | undefined, onde: string) => {
    if (!valor) return null;
    const s = setorPorNome.get(normalizarNome(valor));
    if (!s) problemas.push(`${onde}: o setor "${valor}" não existe na Central. Use a sigla de um destes: ${listaSetores}.`);
    return s?.id ?? null;
  };

  let setorId = u.setorId;
  const setorPedido = setorDe(p.setor, "Processo");
  if (setorPedido && setorPedido !== u.setorId) {
    if (u.papel === "ADMIN") setorId = setorPedido;
    else avisos.push("O arquivo pede outro setor para o processo, mas ele fica no seu setor: só o administrador documenta processo de outro setor.");
  }

  // Subprocessos pelo código, com a mesma regra do editor: só o que a pessoa pode ver.
  const codigos = new Set<string>();
  const subsDoArquivo: SubprocessoArquivo[] = [];
  for (const e of p.etapas) {
    if (e.tipo === "subprocesso") subsDoArquivo.push(e);
    if (e.tipo === "bifurcacao") for (const c of e.caminhos) for (const x of c.etapas) if (x.tipo === "subprocesso") subsDoArquivo.push(x);
  }
  for (const s of subsDoArquivo) codigos.add(s.codigo.toUpperCase());
  const encontrados = codigos.size
    ? await db.processo.findMany({
        where: { codigo: { in: [...codigos] } },
        include: { compartilhamentos: { select: { setorId: true } } },
      })
    : [];
  const subPorCodigo = new Map(encontrados.map((s) => [s.codigo.toUpperCase(), s]));
  const subDe = (s: SubprocessoArquivo, onde: string) => {
    const sub = subPorCodigo.get(s.codigo.toUpperCase());
    // Mesma mensagem para inexistente e sem acesso: a importação não serve para descobrir que códigos existem.
    if (!sub || !podeVer(u, sub)) problemas.push(`${onde}: não há processo com o código "${s.codigo}" que você possa encaixar.`);
    else if (sub.arquivado) problemas.push(`${onde}: o processo ${sub.codigo} está arquivado e não pode ser encaixado.`);
    return sub ?? null;
  };

  // Arquivos do .zip pelo caminho, sem diferença de acento, maiúscula e barra invertida.
  const chaveNome = (n: string) => normalizarNome(n.replace(/\\/g, "/").replace(/^\.?\//, ""));
  const indice = new Map<string, string>();
  for (const n of pacote.arquivos.keys()) indice.set(chaveNome(n), n);
  const usados = new Set<string>();
  const acharArquivo = (ref: string): Arquivo | null => {
    let limpo = ref;
    try {
      limpo = decodeURIComponent(ref);
    } catch {
      // Um "%" solto no nome: procura como veio.
    }
    for (const tentativa of [limpo, `arquivos/${limpo}`]) {
      const nome = indice.get(chaveNome(tentativa));
      if (nome) {
        usados.add(nome);
        const conteudo = pacote.arquivos.get(nome)!;
        return { nome, conteudo, mime: tipoDaImagem(conteudo) ?? mimeDoNome(nome) };
      }
    }
    return null;
  };

  // Prints citados nos textos. Primeiro só confere; os arquivos são gravados depois, se não
  // houver nenhum problema.
  const prints = new Map<string, Arquivo>();
  const conferirTexto = (md: string, onde: string) => {
    for (const [, , src] of md.matchAll(IMAGEM_NO_TEXTO)) {
      if (/^https?:\/\//i.test(src)) {
        avisos.push(`${onde}: a imagem "${src}" é um endereço da internet; virou um link. Para ela aparecer no processo, coloque o arquivo no .zip.`);
        continue;
      }
      if (prints.has(src)) continue;
      if (src.startsWith("/api/imagens/")) {
        problemas.push(`${onde}: o texto cita um print guardado em outra Central (${src}). Coloque a imagem no .zip e cite pelo nome do arquivo.`);
        continue;
      }
      const arquivo = src.startsWith("data:") ? deDataUri(src) : acharArquivo(src);
      if (!arquivo) {
        problemas.push(`${onde}: a imagem "${src.slice(0, 80)}" não está no .zip.`);
        continue;
      }
      const tipo = tipoDaImagem(arquivo.conteudo);
      if (!tipo) problemas.push(`${onde}: "${arquivo.nome}" não é uma imagem PNG, JPEG, WebP ou GIF.`);
      else if (arquivo.conteudo.length > TAMANHO_MAXIMO_IMAGEM) problemas.push(`${onde}: a imagem "${arquivo.nome}" passa de 10 MB.`);
      else prints.set(src, { ...arquivo, mime: tipo });
    }
  };

  const anexosConferidos = new Map<AnexoArquivo, Arquivo | null>();
  const conferirAnexo = (a: AnexoArquivo, onde: string) => {
    if (a.arquivo) {
      const arquivo = acharArquivo(a.arquivo);
      if (!arquivo) problemas.push(`${onde}: o anexo "${a.nome}" aponta para "${a.arquivo}", que não está no .zip.`);
      anexosConferidos.set(a, arquivo);
    } else if (!/^https?:\/\//i.test(a.url ?? "")) {
      problemas.push(`${onde}: o link do anexo "${a.nome}" precisa começar com http:// ou https://.`);
    }
  };

  const conferirTarefa = (t: TarefaArquivo, onde: string) => {
    setorDe(t.setor, onde);
    conferirTexto(t.comoFazer, onde);
    t.anexos.forEach((a, i) => conferirAnexo(a, `${onde}, anexo ${i + 1}`));
  };

  [p.objetivo, p.quandoComeca, p.oQueEntrega].forEach((t) => conferirTexto(t, "Processo"));
  conferirTexto(p.instrucoesGerais, "Instruções gerais");
  p.anexos.forEach((a, i) => conferirAnexo(a, `Anexo ${i + 1} do processo`));
  let totalEtapas = 0;
  let totalAnexos = p.anexos.length;
  p.etapas.forEach((e, i) => {
    totalEtapas++;
    const onde = `Etapa ${i + 1}`;
    if (e.tipo === "tarefa") {
      conferirTarefa(e, `${onde} ("${e.titulo}")`);
      totalAnexos += e.anexos.length;
    } else if (e.tipo === "subprocesso") {
      subDe(e, onde);
      conferirTexto(e.observacao, onde);
    } else {
      const ondeB = `${onde} (bifurcação "${e.pergunta}")`;
      setorDe(e.setor, ondeB);
      conferirTexto(e.comoDecidir, ondeB);
      e.caminhos.forEach((c, j) => {
        const ondeC = `${onde}, caminho ${j + 1} ("${c.nome}")`;
        conferirTexto(c.quandoSeguir, ondeC);
        if (!c.etapas.length) avisos.push(`${ondeC}: o caminho não tem etapas; o processo segue direto para a etapa depois da bifurcação.`);
        c.etapas.forEach((x, k) => {
          totalEtapas++;
          const ondeX = `${ondeC}, etapa ${k + 1}`;
          if (x.tipo === "tarefa") {
            conferirTarefa(x, `${ondeX} ("${x.titulo}")`);
            totalAnexos += x.anexos.length;
          } else {
            subDe(x, ondeX);
            conferirTexto(x.observacao, ondeX);
          }
        });
      });
    }
  });
  if (totalEtapas > MAX_ETAPAS) problemas.push(`O processo tem ${totalEtapas} etapas contando as dos caminhos; o limite é ${MAX_ETAPAS}.`);
  if (totalAnexos > MAX_ANEXOS) problemas.push(`O processo tem ${totalAnexos} anexos; o limite é ${MAX_ANEXOS}.`);
  if (problemas.length) throw new ErroImportacao(limitar(problemas));

  const naoUsados = [...pacote.arquivos.keys()].filter((n) => !usados.has(n));
  if (naoUsados.length) {
    const lista = naoUsados.slice(0, 5).map((n) => `"${n}"`).join(", ");
    avisos.push(
      naoUsados.length > 5
        ? `${naoUsados.length} arquivos do .zip não são citados no processo e ficaram de fora, entre eles ${lista}.`
        : `${lista} ${naoUsados.length === 1 ? "está no .zip mas não é citado" : "estão no .zip mas não são citados"} no processo; ficou de fora.`,
    );
  }

  // Tudo conferido. Antes de gravar, a cota da pessoa e o espaço em disco.
  const aGravar = new Map<string, number>();
  for (const [src, a] of prints) aGravar.set(src.startsWith("data:") ? src : `arquivo:${a.nome}`, a.conteudo.length);
  for (const a of anexosConferidos.values()) if (a) aGravar.set(`arquivo:${a.nome}`, a.conteudo.length);
  try {
    await conferirEspaco([...aGravar.values()].reduce((soma, n) => soma + n, 0), u.id);
  } catch (erro) {
    if (erro instanceof SemEspaco) throw new ErroImportacao([erro.message]);
    throw erro;
  }

  // Grava os arquivos e monta o rascunho.
  const gravados = new Map<string, { chave: string; nome: string; mime: string; tamanho: number }>();
  const gravar = async (id: string, a: Arquivo) => {
    const ja = gravados.get(id);
    if (ja) return ja;
    const chave = await guardarArquivo(a.conteudo);
    const nome = (a.nome.split("/").pop() || "arquivo").slice(0, 260);
    await db.upload.create({ data: { chave, nome, mime: a.mime, tamanho: a.conteudo.length, usuarioId: u.id } });
    const info = { chave, nome, mime: a.mime, tamanho: a.conteudo.length };
    gravados.set(id, info);
    return info;
  };
  // Um arquivo do .zip citado duas vezes (como print e como anexo) é gravado uma vez só; cada
  // imagem embutida é um arquivo próprio.
  const chavesDosPrints = new Map<string, string>();
  for (const [src, a] of prints) {
    chavesDosPrints.set(src, (await gravar(src.startsWith("data:") ? src : `arquivo:${a.nome}`, a)).chave);
  }
  const trocar = (md: string) =>
    md.replace(IMAGEM_NO_TEXTO, (trecho, legenda: string, src: string) => {
      if (/^https?:\/\//i.test(src)) return `[${legenda || "imagem"}](${src})`;
      const chave = chavesDosPrints.get(src);
      return chave ? `![${legenda}](${urlImagem(chave)})` : trecho;
    });

  let contador = 0;
  const novaChave = () => `imp${++contador}`;
  const etapas: EtapaEntrada[] = [];
  const anexos: AnexoEntrada[] = [];
  const vazia = () => ({
    descricao: "",
    responsavel: "",
    prazo: "",
    ferramentas: "",
    aplicacoes: [],
    setorId: null,
    subprocessoId: null,
    galhos: [],
  });
  const idSetor = (valor: string | undefined) => (valor ? (setorPorNome.get(normalizarNome(valor))?.id ?? null) : null);

  const incluirAnexo = async (a: AnexoArquivo, etapaChave: string | null) => {
    const arquivo = anexosConferidos.get(a);
    const gravado = arquivo ? await gravar(`arquivo:${arquivo.nome}`, arquivo) : null;
    anexos.push({
      chave: novaChave(),
      // Um arquivo não pode ser "link" no editor: vira documento.
      tipo: gravado && a.tipo === "LINK" ? "DOCUMENTO" : a.tipo,
      nome: a.nome,
      descricao: a.paraQueServe,
      arquivo: gravado?.chave ?? null,
      arquivoNome: gravado?.nome ?? null,
      mime: gravado?.mime ?? null,
      tamanho: gravado?.tamanho ?? null,
      url: gravado ? null : (a.url ?? null),
      etapaChave,
    });
  };
  const incluirTarefa = async (t: TarefaArquivo, galhoChave: string | null) => {
    const chave = novaChave();
    etapas.push({
      ...vazia(),
      chave,
      tipo: "TAREFA",
      titulo: t.titulo,
      descricao: trocar(t.comoFazer),
      responsavel: t.quemFaz,
      prazo: t.prazo,
      ferramentas: t.ferramentas,
      setorId: idSetor(t.setor),
      galhoChave,
    });
    for (const a of t.anexos) await incluirAnexo(a, chave);
  };
  const incluirSub = (s: SubprocessoArquivo, galhoChave: string | null) => {
    const sub = subPorCodigo.get(s.codigo.toUpperCase())!;
    etapas.push({
      ...vazia(),
      chave: novaChave(),
      tipo: "SUBPROCESSO",
      titulo: sub.titulo,
      descricao: trocar(s.observacao),
      prazo: s.prazo,
      subprocessoId: sub.id,
      galhoChave,
    });
  };

  for (const e of p.etapas) {
    if (e.tipo === "tarefa") await incluirTarefa(e, null);
    else if (e.tipo === "subprocesso") incluirSub(e, null);
    else {
      const galhos = e.caminhos.map((c) => ({ chave: novaChave(), titulo: c.nome, descricao: trocar(c.quandoSeguir) }));
      etapas.push({
        ...vazia(),
        chave: novaChave(),
        tipo: "DECISAO",
        titulo: e.pergunta,
        descricao: trocar(e.comoDecidir),
        responsavel: e.quemDecide,
        setorId: idSetor(e.setor),
        galhoChave: null,
        galhos,
      });
      for (const [j, c] of e.caminhos.entries()) {
        for (const x of c.etapas) {
          if (x.tipo === "tarefa") await incluirTarefa(x, galhos[j].chave);
          else incluirSub(x, galhos[j].chave);
        }
      }
    }
  }
  for (const a of p.anexos) await incluirAnexo(a, null);

  return {
    origem,
    avisos: [...new Set(avisos)],
    rascunho: {
      titulo: p.titulo,
      resumo: p.resumo,
      tags: p.palavrasChave.filter(Boolean).join(", "),
      setorId,
      objetivo: trocar(p.objetivo),
      gatilho: trocar(p.quandoComeca),
      resultado: trocar(p.oQueEntrega),
      instrucoes: trocar(p.instrucoesGerais),
      mudancas: `Primeiro registro do processo, importado do arquivo ${origem}.`,
      etapas,
      anexos,
    },
  };
}

function limitar(problemas: string[]) {
  if (problemas.length <= MAX_PROBLEMAS) return problemas;
  return [...problemas.slice(0, MAX_PROBLEMAS), `E mais ${problemas.length - MAX_PROBLEMAS} problema(s) parecidos.`];
}

// Imagem embutida no texto (data:image/png;base64,...), comum quando o processo vem só em .json.
function deDataUri(src: string): Arquivo | null {
  const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(src);
  if (!m) return null;
  const conteudo = Buffer.from(m[2], "base64");
  return { nome: "imagem embutida no texto", conteudo, mime: tipoDaImagem(conteudo) ?? m[1] };
}

// ---------------------------------------------------------------------------- rascunho

// O nome do arquivo enviado só aparece em textos: sem pastas e com tamanho limitado.
export const nomeDeOrigem = (nome: string) => (nome.split(/[\\/]/).pop() || "arquivo").slice(0, 120);

export async function guardarRascunho(u: QuemAcessa, importacao: Importacao): Promise<string> {
  const conteudo = Buffer.from(JSON.stringify(importacao), "utf8");
  const chave = await guardarArquivo(conteudo);
  await db.upload.create({
    data: { chave, nome: `importação de ${importacao.origem}`.slice(0, 260), mime: MIME_RASCUNHO, tamanho: conteudo.length, usuarioId: u.id },
  });
  return chave;
}

// Só quem importou abre o rascunho, e só enquanto o envio vale (24 horas).
export async function lerRascunho(u: QuemAcessa, chave: string): Promise<Importacao | null> {
  if (!CHAVE_ARQUIVO.test(chave)) return null;
  const upload = await db.upload.findFirst({ where: { chave, usuarioId: u.id, mime: MIME_RASCUNHO }, select: { chave: true } });
  if (!upload) return null;
  const conteudo = await lerArquivo(chave).catch(() => null);
  return conteudo ? (JSON.parse(conteudo.toString("utf8")) as Importacao) : null;
}
