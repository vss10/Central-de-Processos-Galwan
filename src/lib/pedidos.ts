// Pedidos de acesso esperando resposta de quem pode liberá-los.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { ehAdmin, podeEditar, podeEditarAplicacao, podeVer, podeVerAplicacao, type QuemAcessa } from "./permissoes";

export type PedidoPendente = {
  id: string;
  tipo: "PROCESSO" | "APLICACAO";
  criadoEm: string;
  alvo: { titulo: string; href: string };
  setor: { nome: string };
  solicitante: { nome: string; email: string };
};

// Processos: o mesmo critério de quem muda o acesso (podeEditar), o administrador, o responsável e
// o gestor do setor dono. Aplicações: o administrador e os gestores dos setores que usam e do que
// mantém. Some da lista o pedido cujo setor passou a ver por outro caminho (compartilhado ou aberto
// para toda a Galwan).
export async function pedidosPendentes(u: QuemAcessa): Promise<PedidoPendente[]> {
  const deQuem: Prisma.ProcessoWhereInput = ehAdmin(u)
    ? {}
    : { OR: [{ responsavelId: u.id }, ...(u.papel === "GESTOR" ? [{ setorId: u.setorId }] : [])] };
  const cuidaDeAplicacoes = ehAdmin(u) || u.papel === "GESTOR";
  const [deProcessos, deAplicacoes] = await Promise.all([
    db.pedidoAcesso.findMany({
      where: { status: "PENDENTE", processo: deQuem },
      include: {
        processo: { include: { compartilhamentos: { select: { setorId: true } } } },
        setor: { select: { nome: true } },
        solicitante: { select: { nome: true, email: true } },
      },
    }),
    cuidaDeAplicacoes
      ? db.pedidoAplicacao.findMany({
          where: {
            status: "PENDENTE",
            aplicacao: ehAdmin(u) ? {} : { OR: [{ usadaPor: { some: { setorId: u.setorId } } }, { mantidaPorId: u.setorId }] },
          },
          include: {
            aplicacao: { include: { usadaPor: { select: { setorId: true } }, compartilhamentos: { select: { setorId: true } } } },
            setor: { select: { nome: true } },
            solicitante: { select: { nome: true, email: true } },
          },
        })
      : [],
  ]);
  const quemPediu = (pd: { solicitanteId: string; setorId: string }) => ({ id: pd.solicitanteId, papel: "MEMBRO", setorId: pd.setorId });

  const processos = deProcessos
    .filter((pd) => podeEditar(u, pd.processo) && !podeVer(quemPediu(pd), pd.processo))
    .map((pd) => ({
      id: pd.id,
      tipo: "PROCESSO" as const,
      criadoEm: pd.criadoEm,
      alvo: { titulo: `${pd.processo.codigo} · ${pd.processo.titulo}`, href: `/processos/${pd.processo.id}` },
      setor: pd.setor,
      solicitante: pd.solicitante,
    }));
  const aplicacoes = deAplicacoes
    .filter((pd) => podeEditarAplicacao(u, pd.aplicacao) && !podeVerAplicacao(quemPediu(pd), pd.aplicacao))
    .map((pd) => ({
      id: pd.id,
      tipo: "APLICACAO" as const,
      criadoEm: pd.criadoEm,
      alvo: { titulo: `Aplicação ${pd.aplicacao.nome}`, href: `/aplicacoes#aplicacao-${pd.aplicacao.id}` },
      setor: pd.setor,
      solicitante: pd.solicitante,
    }));
  return [...processos, ...aplicacoes]
    .sort((a, b) => a.criadoEm.getTime() - b.criadoEm.getTime())
    .map((pd) => ({ ...pd, criadoEm: pd.criadoEm.toISOString() }));
}

// O pedido do setor da pessoa que ainda espera resposta, para a página do processo bloqueado
// dizer que ele já foi feito.
export async function pedidoAberto(u: QuemAcessa, processoId: string) {
  return db.pedidoAcesso.findFirst({
    where: { processoId, setorId: u.setorId, status: "PENDENTE" },
    select: { criadoEm: true, solicitante: { select: { id: true, nome: true } } },
  });
}
