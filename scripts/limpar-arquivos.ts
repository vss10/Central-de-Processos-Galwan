// Apaga anexos que não pertencem a nenhum processo (enviados e descartados há mais de 24 h):
// npm run arquivos:limpar. O servidor também faz isso sozinho a cada 6 horas.
try {
  process.loadEnvFile();
} catch {}

import("../src/lib/limpeza")
  .then(async ({ limparArquivosOrfaos }) => {
    const r = await limparArquivosOrfaos();
    console.log(`${r.arquivosApagados} arquivo(s) sem uso apagado(s), ${(r.bytesLiberados / 1048576).toFixed(1)} MB liberados.`);
    console.log(`${r.uploadsVencidos} envio(s) não vinculado(s) expirado(s); ${r.tentativasApagadas} tentativa(s) de login vencida(s) apagada(s).`);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
