import { fazerBackup, horaDoUltimoBackup } from "./backup";
import { limparArquivosOrfaos } from "./limpeza";

const HORA = 60 * 60 * 1000;
const INTERVALO_LIMPEZA = 6 * HORA;
const INTERVALO_BACKUP = 24 * HORA;
const VERIFICAR_BACKUP = HORA;

const globalManutencao = globalThis as unknown as { manutencaoIniciada?: boolean };

async function limpar() {
  try {
    const r = await limparArquivosOrfaos();
    if (r.arquivosApagados || r.uploadsVencidos) {
      console.log(`[manutenção] ${r.arquivosApagados} arquivo(s) sem uso apagado(s), ${(r.bytesLiberados / 1048576).toFixed(1)} MB liberados.`);
    }
  } catch (erro) {
    console.error("[manutenção] Falha na limpeza de arquivos:", erro);
  }
}

// Verifica de hora em hora; faz o backup quando o último tem mais de 24 h (ou não existe).
async function talvezBackup() {
  try {
    const ultimo = await horaDoUltimoBackup();
    if (ultimo && Date.now() - ultimo.getTime() < INTERVALO_BACKUP) return;
    const r = await fazerBackup();
    console.log(`[manutenção] Backup feito em ${r.pasta} (${r.arquivos} anexo(s)).`);
  } catch (erro) {
    console.error("[manutenção] Falha no backup automático:", erro);
  }
}

export function iniciarManutencao() {
  if (globalManutencao.manutencaoIniciada) return;
  globalManutencao.manutencaoIniciada = true;

  setTimeout(limpar, 60_000).unref();
  setInterval(limpar, INTERVALO_LIMPEZA).unref();

  if (process.env.BACKUP_AUTOMATICO !== "false") {
    setTimeout(talvezBackup, 2 * 60_000).unref();
    setInterval(talvezBackup, VERIFICAR_BACKUP).unref();
  }
}
