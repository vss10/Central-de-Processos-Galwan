// Prints colados no texto das instruções (servidor e navegador).
//
// O texto guarda a referência em Markdown: ![legenda](/api/imagens/<chave>). Ao salvar, cada
// chave citada vira um anexo do tipo IMAGEM da versão — sem isso a limpeza automática apagaria
// o arquivo, e o acesso à imagem não teria como seguir a regra do processo.

export const TIPO_IMAGEM = "IMAGEM";
export const TAMANHO_MAXIMO_IMAGEM = 10 * 1024 * 1024;
// SVG fica de fora: pode carregar script.
export const MIMES_IMAGEM = ["image/png", "image/jpeg", "image/webp", "image/gif"];

const PREFIXO = "/api/imagens/";

// Textos provisórios no lugar do print enquanto ele sobe e quando o envio falha; o editor não
// deixa salvar com nenhum dos dois.
export const MARCADOR_ENVIO = "(enviando print ";
export const MARCADOR_FALHA = "(print não enviado ";

export const urlImagem = (chave: string) => `${PREFIXO}${chave}`;

export function chaveDaUrl(src: unknown): string | null {
  if (typeof src !== "string") return null;
  const m = /^\/api\/imagens\/([a-f0-9]{32})$/.exec(src);
  return m ? m[1] : null;
}

export function chavesCitadas(textos: string[]): string[] {
  const chaves = new Set<string>();
  for (const texto of textos) {
    for (const m of texto.matchAll(/!\[[^\]]*\]\(\/api\/imagens\/([a-f0-9]{32})\)/g)) chaves.add(m[1]);
  }
  return [...chaves];
}

// O tipo vem dos primeiros bytes do arquivo, não do que o navegador declarou no envio.
export function tipoDaImagem(b: Uint8Array): string | null {
  const comeca = (...bytes: number[]) => bytes.every((x, i) => b[i] === x);
  if (comeca(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (comeca(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (comeca(0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (comeca(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return "image/webp";
  }
  return null;
}
