import type { CSSProperties } from "react";

// Paleta das "caixinhas" de setor. Começa pelas cores institucionais e auxiliares do
// design system Galwan e estende com tons de mesma luminosidade para distinguir setores.
// As cores aparecem como faixa, marcador e fundo suave — o texto continua em azul-institucional.
export const PALETA_SETORES = [
  { nome: "Azul institucional", cor: "#1c3b66" },
  { nome: "Azul claro", cor: "#29a3d9" },
  { nome: "Verde", cor: "#21ab73" },
  { nome: "Vermelho institucional", cor: "#a90a12" },
  { nome: "Âmbar", cor: "#d98a14" },
  { nome: "Violeta", cor: "#6e4fa8" },
  { nome: "Petróleo", cor: "#0f8088" },
  { nome: "Bronze", cor: "#9a6b2f" },
  { nome: "Ardósia", cor: "#5b6b7f" },
  { nome: "Azul profundo", cor: "#002142" },
  { nome: "Magenta", cor: "#b83f7a" },
  { nome: "Oliva", cor: "#6f8a2a" },
] as const;

export function estiloSetor(cor: string): CSSProperties {
  return { ["--c" as string]: cor } as CSSProperties;
}
