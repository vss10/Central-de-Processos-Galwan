// Remove os processos de exemplo e as pessoas de exemplo criadas pelo seed.
// Pessoas de exemplo que já registraram algo real são apenas desativadas.
try {
  process.loadEnvFile();
} catch {}
import { unlink } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  // Arquivos anexados aos exemplos: apagados do disco depois, se nada mais os usar.
  const arquivos = await db.anexo.findMany({
    where: { versao: { processo: { exemplo: true } }, arquivo: { not: null } },
    select: { arquivo: true },
  });

  const { count } = await db.processo.deleteMany({ where: { exemplo: true } });
  console.log(`${count} processo(s) de exemplo removido(s).`);

  const pasta = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "./storage/uploads");
  let apagados = 0;
  for (const chave of new Set(arquivos.map((a) => a.arquivo!))) {
    if (!/^[a-f0-9]{32}$/.test(chave) || (await db.anexo.findFirst({ where: { arquivo: chave } }))) continue;
    if (await unlink(path.join(pasta, chave)).then(() => true, () => false)) apagados++;
  }
  console.log(`${apagados} arquivo(s) de exemplo apagado(s) do disco.`);

  const pessoas = await db.usuario.findMany({
    where: { email: { endsWith: "@exemplo.galwan" } },
    include: {
      _count: {
        select: {
          processos: true,
          versoes: true,
          anexos: true,
          eventos: true,
          compartilhamentos: true,
          pedidosFeitos: true,
          pedidosRespondidos: true,
          aplicacoes: true,
          compartilhamentosAplicacao: true,
          pedidosAplicacaoFeitos: true,
          pedidosAplicacaoRespondidos: true,
        },
      },
    },
  });
  for (const p of pessoas) {
    const temRegistros = Object.values(p._count).some((n) => n > 0);
    if (temRegistros) {
      await db.usuario.update({ where: { id: p.id }, data: { ativo: false, versaoSessao: { increment: 1 } } });
      console.log(`Desativada (tem registros reais): ${p.email}`);
    } else {
      await db.upload.deleteMany({ where: { usuarioId: p.id } });
      await db.usuario.delete({ where: { id: p.id } });
      console.log(`Removida: ${p.email}`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
