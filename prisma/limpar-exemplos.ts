// Remove os processos de exemplo e as pessoas de exemplo criadas pelo seed.
// Pessoas de exemplo que já registraram algo real são apenas desativadas.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

async function main() {
  const { count } = await db.processo.deleteMany({ where: { exemplo: true } });
  console.log(`${count} processo(s) de exemplo removido(s).`);

  const pessoas = await db.usuario.findMany({
    where: { email: { endsWith: "@exemplo.galwan" } },
    include: { _count: { select: { processos: true, versoes: true, anexos: true, eventos: true, compartilhamentos: true } } },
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
