import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { revisoesPendentes } from "@/lib/painel";
import { pedidosPendentes } from "@/lib/pedidos";
import { ehAdmin, filtroConhecidos } from "@/lib/permissoes";
import { Shell } from "@/components/Shell";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  // O perfil abre com a senha provisória (é lá que ela se troca); as outras páginas, não.
  const u = await exigirUsuario({ senhaProvisoria: true });
  const caminho = (await headers()).get("x-caminho") ?? "";
  if (u.trocarSenha && !caminho.startsWith("/perfil")) redirect("/perfil?primeiro=1");

  // A contagem de cada setor bate com a página dele, que lista também os processos com cadeado.
  const [setores, contagens, pedidos, revisoes] = await Promise.all([
    db.setor.findMany({ orderBy: [{ ordem: "asc" }, { nome: "asc" }] }),
    db.processo.groupBy({
      by: ["setorId"],
      where: { AND: [filtroConhecidos(u), { arquivado: false }] },
      _count: { _all: true },
    }),
    pedidosPendentes(u),
    revisoesPendentes(u),
  ]);
  const porSetor = new Map(contagens.map((c) => [c.setorId, c._count._all]));

  return (
    <Shell
      usuario={{ nome: u.nome, email: u.email, papel: u.papel, setor: u.setor.nome, cargo: u.cargo }}
      setores={setores.map((s) => ({ slug: s.slug, nome: s.nome, cor: s.cor, total: porSetor.get(s.id) ?? 0 }))}
      pedidos={pedidos.length}
      painel={{
        // O administrador e os gestores sempre têm o painel; os outros, quando há revisão a fazer.
        sempre: ehAdmin(u) || u.papel === "GESTOR",
        pendentes: revisoes.length,
        vencidas: revisoes.filter((r) => r.situacao === "VENCIDA").length,
      }}
    >
      {children}
    </Shell>
  );
}
