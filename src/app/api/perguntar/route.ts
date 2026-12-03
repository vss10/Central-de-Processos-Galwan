import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { montarAcervo } from "@/lib/assistente/acervo";
import { entradaPergunta, type EventoResposta } from "@/lib/assistente/conversa";
import { INSTRUCOES, MODELO, assistenteConfigurado, quemPergunta } from "@/lib/assistente/instrucoes";
import { consumoDaResposta, type Consumo } from "@/lib/assistente/uso";
import { getUsuarioAtual } from "@/lib/auth";
import { db } from "@/lib/db";

// O assistente do mapa. A cada pergunta, o acervo é montado só com o que a pessoa pode ver
// (acervo.ts) e a resposta volta em streaming, uma linha de JSON por evento (conversa.ts). A chave
// da API fica aqui no servidor e nunca vai para o navegador.

const TAMANHO_MAXIMO = 512 * 1024;

type Situacao = "RESPONDIDA" | "RECUSADA" | "ERRO" | "INTERROMPIDA";

// O administrador recebe o motivo técnico, para consertar; os outros, o que fazer.
function mensagemDeErro(erro: unknown, admin: boolean) {
  if (erro instanceof Anthropic.AuthenticationError || erro instanceof Anthropic.PermissionDeniedError) {
    return admin
      ? "A chave da API foi recusada. Confira ANTHROPIC_API_KEY no .env e reinicie a Central."
      : "O assistente está fora do ar. Avise o TI.";
  }
  if (erro instanceof Anthropic.RateLimitError) return "Muitas perguntas ao mesmo tempo. Tente de novo daqui a pouco.";
  if (erro instanceof Anthropic.InternalServerError) return "O serviço do Claude está instável agora. Tente de novo daqui a pouco.";
  if (erro instanceof Anthropic.APIConnectionError) {
    return admin
      ? "O servidor da Central não conseguiu falar com a API da Anthropic. Confira a internet do servidor."
      : "O assistente não conseguiu responder agora. Tente de novo daqui a pouco.";
  }
  if (erro instanceof Anthropic.APIError && admin) return `A API recusou a pergunta: ${erro.apiMessage ?? erro.message}`;
  return "O assistente não conseguiu responder. Tente de novo; se continuar, avise o TI.";
}

export async function POST(req: Request) {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada. Entre de novo." }, { status: 401 });
  if (u.trocarSenha) return NextResponse.json({ erro: "Troque a senha provisória no seu perfil antes de continuar." }, { status: 403 });
  if (!assistenteConfigurado()) return NextResponse.json({ erro: "O assistente ainda não foi configurado." }, { status: 503 });
  // Só JSON: de outro site, o navegador precisa pedir licença antes de enviar, e não recebe.
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ erro: "Envie a pergunta em JSON." }, { status: 415 });
  }
  if (Number(req.headers.get("content-length") ?? 0) > TAMANHO_MAXIMO) {
    return NextResponse.json({ erro: "A conversa ficou longa demais. Comece uma nova conversa." }, { status: 413 });
  }

  const lido = entradaPergunta.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: lido.error.issues[0]?.message ?? "Pergunta inválida." }, { status: 400 });
  const { mensagens } = lido.data;
  const pergunta = mensagens[mensagens.length - 1].texto;
  const admin = u.papel === "ADMIN";
  const acervo = await montarAcervo(u);

  const stream = new Anthropic().beta.messages.stream(
    {
      model: MODELO,
      max_tokens: 16000,
      // Se o modelo recusar a pergunta, a API tenta na mesma chamada o modelo que a Anthropic
      // recomenda para aquele tipo de recusa.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "medium" },
      // Dois pontos de cache: o fim do acervo, que serve para qualquer conversa desta pessoa, e o
      // fim da conversa, que a próxima pergunta dela reaproveita.
      cache_control: { type: "ephemeral" },
      system: [
        { type: "text", text: INSTRUCOES },
        { type: "text", text: `${acervo}\n\n${quemPergunta(u, new Date())}`, cache_control: { type: "ephemeral" } },
      ],
      messages: mensagens.map((m) => ({ role: m.papel === "pessoa" ? "user" : "assistant", content: m.texto })),
    },
    { signal: req.signal },
  );

  const codificador = new TextEncoder();
  let cancelado = false;
  const corpo = new ReadableStream<Uint8Array>({
    async start(controller) {
      const enviar = (evento: EventoResposta) => {
        if (!cancelado) controller.enqueue(codificador.encode(`${JSON.stringify(evento)}\n`));
      };
      let situacao: Situacao = "RESPONDIDA";
      let consumo: Consumo | null = null;
      let fim: EventoResposta | null = null;
      try {
        for await (const evento of stream) {
          if (evento.type === "content_block_delta" && evento.delta.type === "text_delta") {
            enviar({ tipo: "texto", texto: evento.delta.text });
          }
        }
        const final = await stream.finalMessage();
        consumo = consumoDaResposta(final.usage, final.model);
        const recusada = final.stop_reason === "refusal";
        if (recusada) situacao = "RECUSADA";
        fim = { tipo: "fim", recusada, cortada: final.stop_reason === "max_tokens" };
      } catch (erro) {
        // Interrompida ou com erro no meio, conta o que a API já tinha informado de consumo.
        const parcial = stream.currentMessage;
        if (parcial) consumo = consumoDaResposta(parcial.usage, parcial.model);
        if (cancelado || req.signal.aborted || erro instanceof Anthropic.APIUserAbortError) {
          situacao = "INTERROMPIDA";
        } else {
          situacao = "ERRO";
          const detalhe = erro instanceof Anthropic.APIError ? `${erro.status ?? "sem status"} ${erro.name} ${erro.requestID ?? ""}` : erro;
          console.error("[assistente] falha ao responder:", detalhe);
          fim = { tipo: "erro", mensagem: mensagemDeErro(erro, admin) };
        }
      }
      await db.perguntaAssistente.create({ data: { usuarioId: u.id, pergunta, situacao, ...(consumo ?? { modelo: MODELO }) } });
      if (fim) enviar(fim);
      if (!cancelado) controller.close();
    },
    cancel() {
      cancelado = true;
      stream.abort();
    },
  });

  return new Response(corpo, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      // no-transform pede a quem estiver no caminho (compressão, proxy) que não mexa na resposta, que
      // precisa chegar aos poucos.
      "Cache-Control": "no-store, no-transform",
    },
  });
}
