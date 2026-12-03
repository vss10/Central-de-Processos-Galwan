// A conversa com o assistente como ela vai e volta entre o navegador e a rota /api/perguntar.
// Sem banco: o navegador e o servidor usam as mesmas regras.
import { z } from "zod";

export const MAXIMO_PERGUNTA = 4000;
const MAXIMO_RESPOSTA = 40_000;
// Quantas mensagens vão a cada pergunta, contando com ela; as mais antigas ficam de fora.
export const MAXIMO_MENSAGENS = 20;

export type Papel = "pessoa" | "assistente";
export type MensagemConversa = { papel: Papel; texto: string };

// A rota responde uma linha de JSON por evento, enquanto o modelo escreve.
export type EventoResposta =
  | { tipo: "texto"; texto: string }
  | { tipo: "fim"; recusada: boolean; cortada: boolean }
  | { tipo: "erro"; mensagem: string };

const mensagem = z
  .object({ papel: z.enum(["pessoa", "assistente"]), texto: z.string().trim().min(1, "Digite uma pergunta.") })
  .superRefine((m, ctx) => {
    if (m.papel === "pessoa" && m.texto.length > MAXIMO_PERGUNTA) {
      ctx.addIssue({ code: "custom", message: `A pergunta pode ter até ${MAXIMO_PERGUNTA.toLocaleString("pt-BR")} caracteres.` });
    }
    if (m.papel === "assistente" && m.texto.length > MAXIMO_RESPOSTA) {
      ctx.addIssue({ code: "custom", message: "A conversa ficou longa demais. Comece uma nova conversa." });
    }
  });

export const entradaPergunta = z.object({
  mensagens: z
    .array(mensagem)
    .min(1, "Digite uma pergunta.")
    .max(MAXIMO_MENSAGENS, "A conversa ficou longa demais. Comece uma nova conversa.")
    .refine((lista) => lista[0]?.papel === "pessoa" && lista[lista.length - 1]?.papel === "pessoa", {
      message: "A conversa precisa começar e terminar numa pergunta.",
    }),
});

// O que vai para a rota: as últimas mensagens, sem respostas vazias (a que falhou ou foi
// interrompida antes da primeira palavra) e começando numa pergunta, como a API exige.
export function historicoParaEnviar(mensagens: MensagemConversa[]): MensagemConversa[] {
  const recentes = mensagens.filter((m) => m.texto.trim()).slice(-MAXIMO_MENSAGENS);
  const inicio = recentes.findIndex((m) => m.papel === "pessoa");
  return inicio < 0 ? [] : recentes.slice(inicio);
}

const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Os códigos citados viram link para o processo. O que já está entre colchetes, crases ou num
// endereço fica como está, para não desmontar um link ou um trecho de código da resposta.
export function ligarCodigos(texto: string, processos: { codigo: string; id: string }[]) {
  const comCodigo = processos.filter((p) => p.codigo);
  if (!comCodigo.length) return texto;
  const ids = new Map(comCodigo.map((p) => [p.codigo, p.id]));
  const codigos = [...ids.keys()].sort((a, b) => b.length - a.length).map(escapar);
  const padrao = new RegExp(`(?<![\\w\\[/\`-])(${codigos.join("|")})(?![\\w\\]\`-])`, "g");
  return texto.replace(padrao, (codigo) => `[${codigo}](/processos/${ids.get(codigo)})`);
}
