// Tokens e custo estimado de uma resposta, para o registro de uso do assistente.
import type Anthropic from "@anthropic-ai/sdk";
import { MODELO } from "./instrucoes";

// Preço de tabela da API em dólares por milhão de tokens (dezembro de 2026). Gravar no cache de 5
// minutos custa 1,25 vez a entrada. Os outros modelos são os que podem assumir quando o Opus 5.5
// recusa a pergunta; um modelo fora da lista conta pelo preço do mais caro dela.
const PRECOS: Record<string, { entrada: number; saida: number; cacheLido: number }> = {
  "claude-opus-5-5": { entrada: 4, saida: 20, cacheLido: 0.2 },
  "claude-opus-5": { entrada: 5, saida: 25, cacheLido: 0.5 },
  "claude-opus-4-8": { entrada: 5, saida: 25, cacheLido: 0.5 },
};
const PRECO_DESCONHECIDO = PRECOS["claude-opus-5"];

export type Consumo = {
  modelo: string;
  tokensEntrada: number;
  tokensCacheGravado: number;
  tokensCacheLido: number;
  tokensSaida: number;
  custoUsd: number;
};

type Tentativa = { modelo: string; entrada: number; cacheGravado: number; cacheLido: number; saida: number };

function custo(t: Tentativa) {
  const p = PRECOS[t.modelo] ?? PRECO_DESCONHECIDO;
  return (t.entrada * p.entrada + t.cacheGravado * p.entrada * 1.25 + t.cacheLido * p.cacheLido + t.saida * p.saida) / 1_000_000;
}

// Quando outro modelo assume, `usage` cobre só a tentativa que respondeu; `iterations` traz todas,
// cada uma com o modelo que rodou. `modelo` é o da mensagem (o que respondeu).
export function consumoDaResposta(usage: Anthropic.Beta.Messages.BetaUsage, modelo: string): Consumo {
  const tentativas: Tentativa[] = (usage.iterations ?? []).flatMap((it) =>
    it.type === "message" || it.type === "fallback_message"
      ? [
          {
            modelo: it.model ?? MODELO,
            entrada: it.input_tokens,
            cacheGravado: it.cache_creation_input_tokens,
            cacheLido: it.cache_read_input_tokens,
            saida: it.output_tokens,
          },
        ]
      : [],
  );
  if (!tentativas.length) {
    tentativas.push({
      modelo,
      entrada: usage.input_tokens,
      cacheGravado: usage.cache_creation_input_tokens ?? 0,
      cacheLido: usage.cache_read_input_tokens ?? 0,
      saida: usage.output_tokens,
    });
  }
  const soma = (campo: keyof Omit<Tentativa, "modelo">) => tentativas.reduce((total, t) => total + t[campo], 0);
  return {
    modelo,
    tokensEntrada: soma("entrada"),
    tokensCacheGravado: soma("cacheGravado"),
    tokensCacheLido: soma("cacheLido"),
    tokensSaida: soma("saida"),
    custoUsd: tentativas.reduce((total, t) => total + custo(t), 0),
  };
}
