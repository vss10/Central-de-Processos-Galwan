import { notFound, redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { carregarProcesso } from "@/lib/processos";
import { Executor } from "@/components/processo/Executor";

export const metadata = { title: "Executar passo a passo" };

export default async function PaginaExecutar({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirUsuario();
  if (u.trocarSenha) redirect("/perfil?primeiro=1");
  const { id } = await params;
  const dados = await carregarProcesso(u, id);
  if (!dados) notFound();
  if (dados.proibido) redirect(`/processos/${id}`);

  return (
    <Executor
      processoId={dados.processo.id}
      codigo={dados.processo.codigo}
      titulo={dados.versao.titulo}
      versao={dados.versao.numero}
      instrucoes={dados.versao.instrucoes}
      etapas={dados.etapas}
    />
  );
}
