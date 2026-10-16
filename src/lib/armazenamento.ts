import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const TAMANHO_MAXIMO = 50 * 1024 * 1024;

const pasta = () => path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "./storage/uploads");

function caminhoSeguro(chave: string) {
  if (!/^[a-f0-9]{32}$/.test(chave)) throw new Error("Chave de arquivo inválida.");
  return path.join(pasta(), chave);
}

export async function guardarArquivo(conteudo: Buffer) {
  const chave = randomBytes(16).toString("hex");
  await mkdir(pasta(), { recursive: true });
  await writeFile(caminhoSeguro(chave), conteudo);
  return chave;
}

export async function lerArquivo(chave: string) {
  return readFile(caminhoSeguro(chave));
}
