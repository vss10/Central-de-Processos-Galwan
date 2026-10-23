// Backup do banco e dos anexos, juntos, numa pasta com data e hora.
//
// - Banco (SQLite): cópia consistente com VACUUM INTO, segura com o sistema em uso.
//   Com Postgres, use o pg_dump do servidor de banco — aqui só os anexos são copiados.
// - Anexos: só os que algum processo usa (arquivo enviado e descartado não precisa de backup).
//   Os arquivos nunca são reescritos (cada envio ganha um nome novo), então o que já estava no
//   backup anterior entra como link físico, sem ocupar espaço de novo.
// - O backup é montado numa pasta provisória e só ganha o nome final quando termina: um backup
//   que falhou no meio não conta como "o último" nem empurra os bons para fora da rotação.
// - Mantém os BACKUP_MANTER mais recentes (padrão 14) e apaga os mais antigos.
import { copyFile, link, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";
import { CHAVE_ARQUIVO, pastaArquivos } from "./armazenamento";

const PREFIXO = "backup-";
const PROVISORIO = ".em-andamento-";

export const pastaBackups = () => path.resolve(process.cwd(), process.env.BACKUP_DIR ?? "./backups");
const manter = () => Math.max(1, Number.parseInt(process.env.BACKUP_MANTER ?? "14", 10) || 14);

function carimbo(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export async function listarBackups() {
  const nomes = await readdir(pastaBackups()).catch(() => [] as string[]);
  return nomes.filter((n) => n.startsWith(PREFIXO)).sort();
}

export async function horaDoUltimoBackup() {
  const ultimo = (await listarBackups()).at(-1);
  if (!ultimo) return null;
  return (await stat(path.join(pastaBackups(), ultimo)).catch(() => null))?.mtime ?? null;
}

export async function fazerBackup() {
  const raiz = pastaBackups();
  await mkdir(raiz, { recursive: true });
  // Sobra de um backup que parou no meio (servidor reiniciado, disco cheio).
  for (const nome of await readdir(raiz)) {
    if (nome.startsWith(PROVISORIO)) await rm(path.join(raiz, nome), { recursive: true, force: true });
  }

  const anterior = (await listarBackups()).at(-1);
  const nomeFinal = `${PREFIXO}${carimbo()}`;
  const provisorio = path.join(raiz, `${PROVISORIO}${nomeFinal}`);
  const destinoArquivos = path.join(provisorio, "uploads");
  await mkdir(destinoArquivos, { recursive: true });

  let banco: string | null = null;
  if ((process.env.DATABASE_URL ?? "").startsWith("file:")) {
    banco = path.join(provisorio, "central.db");
    await db.$executeRawUnsafe(`VACUUM INTO '${banco.replace(/'/g, "''")}'`);
  }

  const usados = new Set(
    (await db.anexo.findMany({ where: { arquivo: { not: null } }, select: { arquivo: true }, distinct: ["arquivo"] })).map((a) => a.arquivo!),
  );
  const origem = pastaArquivos();
  const nomes = (await readdir(origem).catch(() => [] as string[])).filter((n) => CHAVE_ARQUIVO.test(n) && usados.has(n));
  let copiados = 0;
  let reaproveitados = 0;
  for (const nome of nomes) {
    const alvo = path.join(destinoArquivos, nome);
    const doAnterior = anterior ? path.join(raiz, anterior, "uploads", nome) : null;
    if (doAnterior && (await link(doAnterior, alvo).then(() => true).catch(() => false))) {
      reaproveitados++;
      continue;
    }
    await copyFile(path.join(origem, nome), alvo);
    copiados++;
  }

  const destino = path.join(raiz, nomeFinal);
  await rename(provisorio, destino);
  if (banco) banco = path.join(destino, "central.db");

  const todos = await listarBackups();
  const removidos = todos.slice(0, Math.max(0, todos.length - manter()));
  for (const nome of removidos) await rm(path.join(raiz, nome), { recursive: true, force: true });

  return { pasta: destino, banco, arquivos: nomes.length, copiados, reaproveitados, removidos: removidos.length };
}
