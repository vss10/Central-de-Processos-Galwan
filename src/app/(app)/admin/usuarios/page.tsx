import { exigirAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { listarSetores } from "@/lib/processos";
import { DescricaoPapeis, GestaoUsuarios } from "@/components/admin/GestaoUsuarios";
import { CabecalhoPagina } from "@/components/basicos";

export const metadata = { title: "Pessoas e acessos" };

export default async function PaginaUsuarios() {
  const admin = await exigirAdmin();
  const [usuarios, setores] = await Promise.all([
    db.usuario.findMany({
      include: { setor: { select: { id: true, nome: true, cor: true, slug: true } }, _count: { select: { processos: true } } },
      orderBy: [{ ativo: "desc" }, { nome: "asc" }],
    }),
    listarSetores(),
  ]);

  return (
    <>
      <CabecalhoPagina
        titulo={
          <>
            Pessoas e <b>acessos</b>
          </>
        }
        apoio={
          <>
            Cada pessoa vê os processos do próprio setor, os compartilhados com ele e os abertos para toda a Galwan.{" "}
            <DescricaoPapeis />
          </>
        }
      />
      <GestaoUsuarios
        adminId={admin.id}
        setores={setores}
        usuarios={usuarios.map((x) => ({
          id: x.id,
          nome: x.nome,
          email: x.email,
          cargo: x.cargo,
          papel: x.papel as "ADMIN" | "GESTOR" | "MEMBRO",
          ativo: x.ativo,
          setor: x.setor,
          processos: x._count.processos,
          ultimoAcesso: x.ultimoAcesso?.toISOString() ?? null,
        }))}
      />
    </>
  );
}
