import { exigirAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { GestaoSetores } from "@/components/admin/GestaoSetores";

export const metadata = { title: "Setores" };

export default async function PaginaSetoresAdmin() {
  await exigirAdmin();
  const setores = await db.setor.findMany({
    include: { _count: { select: { processos: true, usuarios: { where: { ativo: true } } } } },
    orderBy: [{ ordem: "asc" }, { nome: "asc" }],
  });

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1 className="titulo-pagina">
            <b>Setores</b>
          </h1>
          <span className="marcador" />
          <p className="apoio" style={{ marginTop: 12, maxWidth: 720 }}>
            A cor de cada setor pinta as caixinhas das etapas que ele executa — é o que permite enxergar por quais
            departamentos um processo passa.
          </p>
        </div>
      </div>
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
