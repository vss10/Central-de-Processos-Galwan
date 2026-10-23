import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { filtroVisiveis } from "@/lib/permissoes";
import { Shell } from "@/components/Shell";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  // O perfil abre com a senha provisória (é lá que ela se troca); as outras páginas, não.
  const u = await exigirUsuario({ senhaProvisoria: true });
  const caminho = (await headers()).get("x-caminho") ?? "";
  if (u.trocarSenha && !caminho.startsWith("/perfil")) redirect("/perfil?primeiro=1");

  const [setores, contagens] = await Promise.all([
    db.setor.findMany({ orderBy: [{ ordem: "asc" }, { nome: "asc" }] }),
    db.processo.groupBy({
      by: ["setorId"],
      where: { AND: [filtroVisiveis(u), { arquivado: false }] },
      _count: { _all: true },
    }),
  ]);
  const porSetor = new Map(contagens.map((c) => [c.setorId, c._count._all]));

  return (
    <Shell
      usuario={{ nome: u.nome, email: u.email, papel: u.papel, setor: u.setor.nome, cargo: u.cargo }}
      setores={setores.map((s) => ({ slug: s.slug, nome: s.nome, cor: s.cor, total: porSetor.get(s.id) ?? 0 }))}
    >
      {children}
    </Shell>
  );
}
