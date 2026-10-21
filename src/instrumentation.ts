// Rotinas de manutenção que rodam dentro do próprio servidor (Next chama `register` ao subir).
// - Limpeza de arquivos órfãos e tentativas de login vencidas: a cada 6 horas.
// - Backup automático: uma vez por dia (BACKUP_AUTOMATICO="false" desliga).
export async function register() {
  // Neste formato o Next descarta o import na compilação para o edge.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { iniciarManutencao } = await import("./lib/manutencao");
    iniciarManutencao();
  }
}
