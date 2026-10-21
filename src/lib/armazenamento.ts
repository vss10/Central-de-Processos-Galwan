import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const TAMANHO_MAXIMO = 50 * 1024 * 1024;

export const pastaArquivos = () => path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "./storage/uploads");

export const CHAVE_ARQUIVO = /^[a-f0-9]{32}$/;

function caminhoSeguro(chave: string) {
  if (!CHAVE_ARQUIVO.test(chave)) throw new Error("Chave de arquivo inválida.");
  return path.join(pastaArquivos(), chave);
}

export async function guardarArquivo(conteudo: Buffer) {
  const chave = randomBytes(16).toString("hex");
  await mkdir(pastaArquivos(), { recursive: true });
  await writeFile(caminhoSeguro(chave), conteudo);
  return chave;
}

export async function lerArquivo(chave: string) {
  return readFile(caminhoSeguro(chave));
}
