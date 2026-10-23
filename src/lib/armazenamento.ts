import { randomBytes } from "node:crypto";
import { mkdir, readFile, statfs, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";

export const TAMANHO_MAXIMO = 50 * 1024 * 1024;

// O disco da VPS é o mesmo do CRM, do e-mail e dos sites. A Central deixa de aceitar arquivos
// bem antes de ele encher, e cada pessoa tem uma cota diária: nem uma conta comprometida
// consegue encher o disco num laço de envios.
const LIVRE_MINIMO = 10 * 1024 * 1024 * 1024;
const COTA_DIARIA = 1024 * 1024 * 1024;

export const pastaArquivos = () => path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "./storage/uploads");

export const CHAVE_ARQUIVO = /^[a-f0-9]{32}$/;

export function caminhoDoArquivo(chave: string) {
  if (!CHAVE_ARQUIVO.test(chave)) throw new Error("Chave de arquivo inválida.");
  return path.join(pastaArquivos(), chave);
}

export class SemEspaco extends Error {}

// Antes de gravar `bytes` em nome de alguém: cabe na cota de 24 horas e no disco?
export async function conferirEspaco(bytes: number, usuarioId: string) {
  const desde = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const { _sum } = await db.upload.aggregate({ where: { usuarioId, criadoEm: { gte: desde } }, _sum: { tamanho: true } });
  if ((_sum.tamanho ?? 0) + bytes > COTA_DIARIA) {
    throw new SemEspaco("Você passou do limite de 1 GB de arquivos enviados em 24 horas. Tente de novo amanhã ou fale com o administrador.");
  }
  await mkdir(pastaArquivos(), { recursive: true });
  const disco = await statfs(pastaArquivos());
  if (disco.bavail * disco.bsize - bytes < LIVRE_MINIMO) {
    throw new SemEspaco("O servidor está com pouco espaço em disco e não está aceitando arquivos agora. Avise o administrador.");
  }
}

export async function guardarArquivo(conteudo: Buffer) {
  const chave = randomBytes(16).toString("hex");
  await mkdir(pastaArquivos(), { recursive: true });
  await writeFile(caminhoDoArquivo(chave), conteudo);
  return chave;
}

export async function lerArquivo(chave: string) {
  return readFile(caminhoDoArquivo(chave));
}
