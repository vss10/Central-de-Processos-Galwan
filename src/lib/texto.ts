// Funções puras de texto, usadas no servidor e no navegador.

export function previaTexto(md: string, max = 160) {
  const limpo = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[[ xX]\]\s*/g, "")
    .replace(/[#>*_`~|]/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\n+/g, " · ")
    .replace(/\s+/g, " ")
    .trim();
  return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
}

export function listaFerramentas(texto: string) {
  return texto
    .split(/[,;\n]/)
    .map((f) => f.trim())
    .filter(Boolean);
}
