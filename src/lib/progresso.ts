// Progresso do Executar salvo no navegador. Fica fora do Executor para o Início e o botão
// "Continuar execução" lerem o progresso sem carregar o Executor inteiro.
import type { Escolhas } from "./arvore";

// Progresso salvo neste navegador, por versão: uma versão nova começa do zero (e, com ela, as
// marcações da lista de tarefas, que dependem da posição de cada item no texto).
export const chaveExecucao = (processoId: string, versao: number) => `galwan:execucao:${processoId}:v${versao}`;

// `etapa` (a numeração da etapa atual), `concluida` e `em` servem ao "Continuar" do Início, que
// não tem a árvore do processo para calcular nada disso.
export type ProgressoSalvo = {
  feitos: string[];
  atual: number;
  escolhas: Escolhas;
  itens: Record<string, number[]>; // posições marcadas na lista de tarefas de cada etapa
  instrucoes?: boolean; // instruções gerais abertas ou recolhidas
  etapa?: string;
  concluida: boolean;
  em?: number;
};

export function lerProgresso(chave: string): ProgressoSalvo | null {
  let salvo: unknown;
  try {
    salvo = JSON.parse(localStorage.getItem(chave) ?? "null");
  } catch {
    // Sem acesso ao armazenamento (janela privada) ou progresso ilegível: começa do zero.
    return null;
  }
  if (!salvo || typeof salvo !== "object") return null;
  const s = salvo as Record<string, unknown>;
  if (!Array.isArray(s.feitos)) return null;
  const itens: Record<string, number[]> = {};
  if (s.itens && typeof s.itens === "object") {
    for (const [k, v] of Object.entries(s.itens)) {
      if (Array.isArray(v)) itens[k] = v.filter((n): n is number => typeof n === "number");
    }
  }
  return {
    feitos: s.feitos.filter((f): f is string => typeof f === "string"),
    atual: typeof s.atual === "number" && s.atual >= 0 ? s.atual : 0,
    escolhas: s.escolhas && typeof s.escolhas === "object" ? (s.escolhas as Escolhas) : {},
    itens,
    instrucoes: typeof s.instrucoes === "boolean" ? s.instrucoes : undefined,
    etapa: typeof s.etapa === "string" ? s.etapa : undefined,
    concluida: s.concluida === true,
    em: typeof s.em === "number" ? s.em : undefined,
  };
}
