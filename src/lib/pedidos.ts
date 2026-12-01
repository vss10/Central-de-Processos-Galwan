// Pedidos de acesso esperando resposta de quem pode liberá-los.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { ehAdmin, podeEditar, podeVer, type QuemAcessa } from "./permissoes";

export type PedidoPendente = {
  id: string;
  criadoEm: string;
  processo: { id: string; codigo: string; titulo: string };
  setor: { nome: string };
  solicitante: { nome: string; email: string };
};

// O mesmo critério de quem muda o acesso de um processo (podeEditar): o administrador, o
// responsável e o gestor do setor dono. Some da lista o pedido cujo setor passou a ver o processo
// por outro caminho (compartilhado pelo painel Acesso ou aberto para toda a Galwan).
export async function pedidosPendentes(u: QuemAcessa): Promise<PedidoPendente[]> {
  const deQuem: Prisma.ProcessoWhereInput = ehAdmin(u)
    ? {}
    : { OR: [{ responsavelId: u.id }, ...(u.papel === "GESTOR" ? [{ setorId: u.setorId }] : [])] };
  const lista = await db.pedidoAcesso.findMany({
    where: { status: "PENDENTE", processo: deQuem },
    orderBy: { criadoEm: "asc" },
    include: {
      processo: { include: { compartilhamentos: { select: { setorId: true } } } },
      setor: { select: { nome: true } },
      solicitante: { select: { nome: true, email: true } },
    },
  });
  return lista
    .filter((pd) => podeEditar(u, pd.processo))
    .filter((pd) => !podeVer({ id: pd.solicitanteId, papel: "MEMBRO", setorId: pd.setorId }, pd.processo))
    .map((pd) => ({
      id: pd.id,
      criadoEm: pd.criadoEm.toISOString(),
      processo: { id: pd.processo.id, codigo: pd.processo.codigo, titulo: pd.processo.titulo },
      setor: pd.setor,
      solicitante: pd.solicitante,
    }));
}

// O pedido do setor da pessoa que ainda espera resposta, para a página do processo bloqueado
// dizer que ele já foi feito.
export async function pedidoAberto(u: QuemAcessa, processoId: string) {
  return db.pedidoAcesso.findFirst({
    where: { processoId, setorId: u.setorId, status: "PENDENTE" },
    select: { criadoEm: true, solicitante: { select: { id: true, nome: true } } },
  });
}
