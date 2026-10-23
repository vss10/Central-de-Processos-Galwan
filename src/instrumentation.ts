// Rotinas de manutenção que rodam dentro do próprio servidor (Next chama `register` ao subir).
// - Limpeza de arquivos órfãos e tentativas de login vencidas: a cada 6 horas.
// - Backup automático: uma vez por dia (BACKUP_AUTOMATICO="false" desliga).
export async function register() {
  // Neste formato o Next descarta o import na compilação para o edge.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Sem um segredo de sessão válido ninguém consegue entrar, e o erro só apareceria no login.
    // Melhor não subir: o container reinicia e o log diz por quê.
    const { segredoValido } = await import("./lib/sessao-token");
    if (!segredoValido(process.env.SESSION_SECRET ?? "")) {
      console.error("[início] SESSION_SECRET ausente, curto demais (mínimo 32 caracteres) ou igual ao do .env.example. A Central não vai subir.");
      process.exit(1);
    }
    const { iniciarManutencao } = await import("./lib/manutencao");
    iniciarManutencao();
  }
}
