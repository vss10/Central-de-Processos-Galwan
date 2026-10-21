// Backup manual do banco e dos anexos: npm run backup
// Útil para agendar no Agendador de Tarefas do Windows quando o backup automático
// do servidor estiver desligado (BACKUP_AUTOMATICO="false").
try {
  process.loadEnvFile();
} catch {}

import("../src/lib/backup")
  .then(async ({ fazerBackup }) => {
    const r = await fazerBackup();
    console.log(`Backup feito em ${r.pasta}`);
    console.log(`  banco: ${r.banco ? "copiado" : "não copiado (use pg_dump para Postgres)"}`);
    console.log(`  anexos: ${r.arquivos} (${r.copiados} copiados, ${r.reaproveitados} reaproveitados do backup anterior)`);
    if (r.removidos) console.log(`  ${r.removidos} backup(s) antigo(s) removido(s)`);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
