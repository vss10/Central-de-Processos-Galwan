// Limpeza de arquivos que não pertencem a nenhum processo: enviados no editor e descartados,
// ou que ficaram para trás quando processos foram removidos (ex.: limpar-exemplos).
// Anexos de versões antigas continuam valendo — o histórico mantém os arquivos.
import { readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { db } from "./db";
import { CHAVE_ARQUIVO, pastaArquivos } from "./armazenamento";
import { apagarTentativasVencidas } from "./limite-login";

// Prazo para quem está com o editor aberto terminar de salvar.
export const CARENCIA_MS = 24 * 60 * 60 * 1000;

export async function limparArquivosOrfaos(carenciaMs = CARENCIA_MS) {
  const limite = new Date(Date.now() - carenciaMs);

  // O registro de upload só autoriza vincular o arquivo; passado o prazo, deixa de valer.
  const { count: uploadsVencidos } = await db.upload.deleteMany({ where: { criadoEm: { lt: limite } } });

  const pasta = pastaArquivos();
  const nomes = (await readdir(pasta).catch(() => [] as string[])).filter((n) => CHAVE_ARQUIVO.test(n));
  const emUso = new Set<string>();
  for (let i = 0; i < nomes.length; i += 500) {
    const lote = nomes.slice(i, i + 500);
    const [anexos, uploads] = await Promise.all([
      db.anexo.findMany({ where: { arquivo: { in: lote } }, select: { arquivo: true } }),
      db.upload.findMany({ where: { chave: { in: lote } }, select: { chave: true } }),
    ]);
    anexos.forEach((a) => a.arquivo && emUso.add(a.arquivo));
    uploads.forEach((u) => emUso.add(u.chave));
  }

  // Banco sem nenhum anexo e pasta com arquivos: o mais provável é o app ter subido com o banco
  // errado (restauração trocada, migração apontando para outro arquivo). Apagar agora levaria
  // todos os anexos; melhor não apagar nada e avisar.
  const anexosNoBanco = await db.anexo.count({ where: { arquivo: { not: null } } });
  if (anexosNoBanco === 0 && nomes.length > emUso.size) {
    console.error(`[manutenção] O banco não tem nenhum anexo, mas a pasta tem ${nomes.length} arquivo(s). Nada foi apagado: confira se o banco certo está em uso.`);
    const tentativasApagadas = await apagarTentativasVencidas();
    return { uploadsVencidos, arquivosApagados: 0, bytesLiberados: 0, tentativasApagadas };
  }

  let arquivosApagados = 0;
  let bytesLiberados = 0;
  for (const nome of nomes) {
    if (emUso.has(nome)) continue;
    const caminho = path.join(pasta, nome);
    const info = await stat(caminho).catch(() => null);
    if (!info || info.mtime >= limite) continue;
    await unlink(caminho).catch(() => undefined);
    arquivosApagados++;
    bytesLiberados += info.size;
  }

  const tentativasApagadas = await apagarTentativasVencidas();
  return { uploadsVencidos, arquivosApagados, bytesLiberados, tentativasApagadas };
}
