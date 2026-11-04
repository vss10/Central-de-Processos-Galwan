import type { CSSProperties } from "react";

// Paleta das cores de setor. Fica de fora quem já é cor de interface (azul-institucional do
// texto e dos botões, azul-profundo e vermelho-institucional dos fios): um setor com essas cores
// se confundiria com a própria tela. As cores aparecem como faixa, marcador e fundo suave.
// As seis últimas foram escolhidas pela distância perceptual (CIEDE2000) até as outras e até as
// cores da interface, na mesma faixa de luz e saturação das primeiras e com a sigla legível por cima.
export const PALETA_SETORES = [
  { nome: "Azul claro", cor: "#29a3d9" },
  { nome: "Verde", cor: "#21ab73" },
  { nome: "Âmbar", cor: "#d98a14" },
  { nome: "Azul aço", cor: "#4a6fa5" },
  { nome: "Violeta", cor: "#6e4fa8" },
  { nome: "Petróleo", cor: "#0f8088" },
  { nome: "Bronze", cor: "#9a6b2f" },
  { nome: "Ardósia", cor: "#5b6b7f" },
  { nome: "Magenta", cor: "#b83f7a" },
  { nome: "Oliva", cor: "#5f7724" },
  { nome: "Terracota", cor: "#c47466" },
  { nome: "Mostarda", cor: "#b39b2e" },
  { nome: "Verde-folha", cor: "#62a830" },
  { nome: "Turquesa", cor: "#3bb0ac" },
  { nome: "Lavanda", cor: "#9b83c3" },
  { nome: "Orquídea", cor: "#e75fc5" },
] as const;

const HEX = /^#[0-9a-f]{6}$/i;

// Luminância relativa da WCAG 2.
function canal(cor: string, i: number) {
  const v = parseInt(cor.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function luminancia(cor: string) {
  return 0.2126 * canal(cor, 0) + 0.7152 * canal(cor, 1) + 0.0722 * canal(cor, 2);
}

const LUMINANCIA_AZUL_PROFUNDO = luminancia("#002142");

// Texto ou ícone pintado sobre a cor cheia do setor: o que contrastar mais entre branco e
// azul-profundo (sobre o verde, azul-profundo, como o design system pede). Comparar os dois, e não
// só testar se o branco chega a 4,5:1, acerta também as cores de meio-tom cadastradas no admin,
// em que nenhum dos dois chega lá.
export function textoSobre(cor: string) {
  const l = luminancia(cor);
  const comBranco = 1.05 / (l + 0.05);
  const comAzulProfundo = (l + 0.05) / (LUMINANCIA_AZUL_PROFUNDO + 0.05);
  return comBranco >= comAzulProfundo ? "var(--branco)" : "var(--azul-profundo)";
}

// --c-peso multiplica as tintas do setor no CSS: as cores claras (as que pedem texto azul-profundo
// por cima) somem a 3–8% sobre a página e precisam de mais tinta. A cor que não se mede leva 1, para
// o elemento não herdar o peso de um setor claro em volta dele.
export function estiloSetor(cor: string): CSSProperties {
  // Cor que já vem como variável CSS (ex.: var(--verde)) não tem como ser medida aqui.
  if (!HEX.test(cor)) return { ["--c" as string]: cor, ["--c-peso" as string]: "1" } as CSSProperties;
  const texto = textoSobre(cor);
  return {
    ["--c" as string]: cor,
    ["--c-texto" as string]: texto,
    ["--c-peso" as string]: texto === "var(--azul-profundo)" ? "1.6" : "1",
  } as CSSProperties;
}
