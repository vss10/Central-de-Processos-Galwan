// Revisão periódica dos processos: quando vence e em que situação está. Cálculo puro, usado também
// no navegador; as consultas do painel ficam em painel.ts.

export const MAXIMO_MESES = 120;
export const AVISO_DIAS = 30;

export type SituacaoRevisao = "EM_DIA" | "VENCE_LOGO" | "VENCIDA" | "SEM_REVISAO";

const DIA = 24 * 60 * 60 * 1000;

// O mesmo dia do mês, N meses depois; se o mês de destino é mais curto, o último dia dele
// (31/01 + 1 mês = 28/02 ou 29/02).
export function vencimentoDaRevisao(revisadoEm: Date, meses: number | null): Date | null {
  if (meses === null) return null;
  const vence = new Date(revisadoEm);
  const dia = vence.getDate();
  vence.setDate(1);
  vence.setMonth(vence.getMonth() + meses);
  const ultimoDia = new Date(vence.getFullYear(), vence.getMonth() + 1, 0).getDate();
  vence.setDate(Math.min(dia, ultimoDia));
  return vence;
}

export function situacaoDaRevisao(revisadoEm: Date, meses: number | null, hoje = new Date()): SituacaoRevisao {
  const vence = vencimentoDaRevisao(revisadoEm, meses);
  if (!vence) return "SEM_REVISAO";
  if (vence.getTime() <= hoje.getTime()) return "VENCIDA";
  return vence.getTime() - hoje.getTime() <= AVISO_DIAS * DIA ? "VENCE_LOGO" : "EM_DIA";
}

// "venceu há 12 dias", "vence hoje", "vence em 5 dias", contando dias de calendário.
export function prazoDaRevisao(vence: Date, hoje = new Date()): string {
  const meiaNoite = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((meiaNoite(vence) - meiaNoite(hoje)) / DIA);
  if (dias === 0) return "vence hoje";
  if (dias === 1) return "vence amanhã";
  if (dias === -1) return "venceu ontem";
  return dias > 0 ? `vence em ${dias} dias` : `venceu há ${-dias} dias`;
}

export const textoDoPrazo = (meses: number | null) =>
  meses === null ? "sem revisão periódica" : meses === 1 ? "a cada mês" : `a cada ${meses} meses`;
