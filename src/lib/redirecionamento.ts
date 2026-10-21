// Destino depois do login: só caminhos internos. Navegadores tratam "\" como "/" e ignoram
// tabulações e quebras de linha, então "/\evil.com" ou "/\t/evil.com" levariam para fora.
export function destinoSeguro(para: unknown) {
  if (typeof para !== "string" || !para.startsWith("/")) return "/";
  if (/[\\\u0000-\u001f\u007f]/.test(para) || para.startsWith("//")) return "/";
  return para;
}
