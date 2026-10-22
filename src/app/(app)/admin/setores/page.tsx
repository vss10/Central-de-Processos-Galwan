import { exigirAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { GestaoSetores } from "@/components/admin/GestaoSetores";
import { CabecalhoPagina } from "@/components/basicos";

export const metadata = { title: "Setores" };

export default async function PaginaSetoresAdmin() {
  await exigirAdmin();
  const setores = await db.setor.findMany({
    include: { _count: { select: { processos: true, usuarios: { where: { ativo: true } } } } },
    orderBy: [{ ordem: "asc" }, { nome: "asc" }],
  });

  return (
    <>
      <CabecalhoPagina
        titulo={<b>Setores</b>}
        apoio="A cor de cada setor marca as etapas que ele executa. É ela que mostra por quais setores um processo passa."
      />
      <GestaoSetores
        setores={setores.map((s) => ({
          id: s.id,
          nome: s.nome,
          sigla: s.sigla,
          cor: s.cor,
          descricao: s.descricao,
          processos: s._count.processos,
          pessoas: s._count.usuarios,
        }))}
      />
    </>
  );
}
