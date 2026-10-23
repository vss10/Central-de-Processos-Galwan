// Formato do arquivo de importação (processo.json). Os nomes dos campos seguem os rótulos do
// editor ("Quando começa", "Quem faz", "Como fazer"...), para quem gera o arquivo e quem revisa
// no editor falarem a mesma língua. As instruções para o Claude (instrucoes.ts) descrevem este
// mesmo formato; mudou aqui, muda lá.
import { z } from "zod";

export const FORMATO = "central-de-processos/1";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const TIPOS_ETAPA: Record<string, string> = {
  tarefa: "tarefa",
  etapa: "tarefa",
  subprocesso: "subprocesso",
  bifurcacao: "bifurcacao",
  decisao: "bifurcacao",
};

const TIPOS_ANEXO: Record<string, string> = {
  skill: "SKILL",
  "skill do claude": "SKILL",
  modelo: "MODELO",
  documento: "DOCUMENTO",
  link: "LINK",
};

// Aceita "Bifurcação", "decisão", "Skill do Claude"...: o que importa é o sentido, não a grafia.
const normalizarTipo = (mapa: Record<string, string>) => (v: unknown) => (typeof v === "string" ? (mapa[semAcento(v)] ?? v) : v);

const texto = (max: number) => z.string().trim().max(max, `passa de ${max} caracteres`).default("");
const opcional = (max: number) => z.string().trim().max(max, `passa de ${max} caracteres`).optional();

const anexo = z
  .object({
    tipo: z.preprocess(
      normalizarTipo(TIPOS_ANEXO),
      z.enum(["SKILL", "MODELO", "DOCUMENTO", "LINK"], { message: 'o tipo precisa ser "skill", "modelo", "documento" ou "link"' }),
    ),
    nome: z.string({ message: "falta o nome" }).trim().min(1, "falta o nome").max(200, "o nome passa de 200 caracteres"),
    paraQueServe: texto(1000),
    arquivo: opcional(400),
    url: opcional(2000),
  })
  .refine((a) => a.arquivo || a.url, { message: 'precisa de "arquivo" (dentro do .zip) ou de "url"' });

const tarefa = z.object({
  tipo: z.literal("tarefa"),
  titulo: z.string({ message: "falta o título" }).trim().min(2, "falta o título").max(200, "o título passa de 200 caracteres"),
  setor: opcional(80),
  quemFaz: texto(140),
  prazo: texto(80),
  ferramentas: texto(400),
  comoFazer: texto(20000),
  anexos: z.array(anexo).max(50, "tem mais de 50 anexos").default([]),
});

const subprocesso = z.object({
  tipo: z.literal("subprocesso"),
  codigo: z.string({ message: 'falta o "codigo" do processo encaixado (ex.: JUR-001)' }).trim().min(1).max(40),
  prazo: texto(80),
  observacao: texto(20000),
});

const comTipo = (mapa: Record<string, string>) => (v: unknown) =>
  v && typeof v === "object" && !Array.isArray(v) ? { ...v, tipo: normalizarTipo(mapa)((v as { tipo?: unknown }).tipo) } : v;

const TIPO_INVALIDO = { message: 'o tipo precisa ser "tarefa", "subprocesso" ou "bifurcacao"' };

const etapaDeCaminho = z.preprocess(
  comTipo(TIPOS_ETAPA),
  z.discriminatedUnion("tipo", [tarefa, subprocesso], {
    errorMap: (issue, ctx) =>
      issue.code === "invalid_union_discriminator"
        ? { message: 'dentro de um caminho, o tipo precisa ser "tarefa" ou "subprocesso" (não há bifurcação dentro de bifurcação)' }
        : { message: ctx.defaultError },
  }),
);

const caminho = z.object({
  nome: z.string({ message: "falta o nome do caminho" }).trim().min(1, "falta o nome do caminho").max(120),
  quandoSeguir: texto(1000),
  etapas: z.array(etapaDeCaminho).max(100).default([]),
});

const bifurcacao = z.object({
  tipo: z.literal("bifurcacao"),
  pergunta: z.string({ message: "falta a pergunta" }).trim().min(2, "falta a pergunta").max(200),
  setor: opcional(80),
  quemDecide: texto(140),
  comoDecidir: texto(20000),
  caminhos: z.array(caminho).min(2, "uma bifurcação precisa de pelo menos dois caminhos").max(12, "tem mais de 12 caminhos"),
});

const etapa = z.preprocess(
  comTipo(TIPOS_ETAPA),
  z.discriminatedUnion("tipo", [tarefa, subprocesso, bifurcacao], {
    errorMap: (issue, ctx) => (issue.code === "invalid_union_discriminator" ? TIPO_INVALIDO : { message: ctx.defaultError }),
  }),
);

export const esquemaArquivo = z.object({
  formato: z.string().max(60).optional(),
  titulo: z.string({ message: "falta o título do processo" }).trim().min(3, "o título do processo precisa de pelo menos 3 caracteres").max(140),
  resumo: texto(600),
  palavrasChave: z.array(z.string().trim().max(40, "uma palavra-chave passa de 40 caracteres")).max(12, "tem mais de 12 palavras-chave").default([]),
  setor: opcional(80),
  objetivo: texto(4000),
  quandoComeca: texto(2000),
  oQueEntrega: texto(2000),
  instrucoesGerais: texto(50000),
  anexos: z.array(anexo).max(100, "tem mais de 100 anexos").default([]),
  etapas: z.array(etapa).min(1, "o processo precisa de pelo menos uma etapa").max(300, "tem mais de 300 etapas"),
});

export type ArquivoImportacao = z.infer<typeof esquemaArquivo>;
export type EtapaArquivo = ArquivoImportacao["etapas"][number];
export type TarefaArquivo = z.infer<typeof tarefa>;
export type SubprocessoArquivo = z.infer<typeof subprocesso>;
export type AnexoArquivo = z.infer<typeof anexo>;

// Caminho do zod (["etapas", 2, "caminhos", 0, "etapas", 1, "titulo"]) em português:
// "Etapa 3, caminho 1, etapa 2 › titulo".
export function ondeEsta(caminhoZod: (string | number)[]): string {
  const partes: string[] = [];
  let campo = "";
  for (let i = 0; i < caminhoZod.length; i++) {
    const p = caminhoZod[i];
    const indice = caminhoZod[i + 1];
    if (typeof p === "string" && typeof indice === "number") {
      const nome = { etapas: "etapa", caminhos: "caminho", anexos: "anexo", palavrasChave: "palavra-chave" }[p] ?? p;
      partes.push(`${nome} ${indice + 1}`);
      i++;
    } else {
      campo = String(p);
    }
  }
  const lugar = [partes.join(", "), campo && `campo "${campo}"`].filter(Boolean).join(" › ");
  return lugar.charAt(0).toUpperCase() + lugar.slice(1);
}

export const normalizarNome = semAcento;
