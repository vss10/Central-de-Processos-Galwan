// Consultas de leitura das aplicações, já filtradas pelas permissões de quem acessa.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { dataHora } from "./formatos";
import { mini } from "./montar-arvore";
import { filtroAplicacoesConhecidas, podeEditarAplicacao, podeVer, type QuemAcessa } from "./permissoes";
import { avisoJaPedido } from "./texto";
import type { AplicacaoCartao, Visibilidade } from "./tipos";

type QuemVe = QuemAcessa & { setor: { nome: string } };

// Na ordem do menu de setores e, dentro de cada setor, por nome. A oculta só chega a quem a vê.
export async function listarAplicacoes(u: QuemVe, where: Prisma.AplicacaoWhereInput = {}): Promise<AplicacaoCartao[]> {
  const lista = await db.aplicacao.findMany({
    where: { AND: [filtroAplicacoesConhecidas(u), where] },
    include: {
      setor: { select: { id: true, nome: true, slug: true, sigla: true, cor: true } },
      compartilhamentos: { select: { setorId: true } },
    },
    orderBy: [{ setor: { ordem: "asc" } }, { setor: { nome: "asc" } }, { nome: "asc" }],
  });
  const restritas = lista.filter((a) => !podeVer(u, a)).map((a) => a.id);
  const abertos = restritas.length
    ? await db.pedidoAplicacao.findMany({
        where: { aplicacaoId: { in: restritas }, setorId: u.setorId, status: "PENDENTE" },
        orderBy: { criadoEm: "asc" },
        select: { aplicacaoId: true, criadoEm: true, solicitante: { select: { id: true, nome: true } } },
      })
    : [];
  const pedidoDe = new Map<string, (typeof abertos)[number]>();
  for (const pd of abertos) if (!pedidoDe.has(pd.aplicacaoId)) pedidoDe.set(pd.aplicacaoId, pd);

  return lista.map((a) => {
    const restrita = !podeVer(u, a);
    const editavel = podeEditarAplicacao(u, a);
    const pd = pedidoDe.get(a.id);
    return {
      id: a.id,
      nome: a.nome,
      descricao: a.descricao,
      setor: mini(a.setor),
      visibilidade: a.visibilidade as Visibilidade,
      url: restrita ? null : a.url,
      restrita,
      editavel,
      compartilhadoCom: editavel ? a.compartilhamentos.map((c) => c.setorId) : [],
      jaPedido: pd
        ? avisoJaPedido(pd.solicitante.id === u.id ? null : pd.solicitante.nome, u.setor.nome, dataHora(pd.criadoEm), a.setor.nome, true)
        : null,
    };
  });
}

// Setores em que a pessoa pode cadastrar aplicações: todos para o administrador, o próprio para o
// gestor, nenhum para os demais.
export function setoresDeCadastro<S extends { id: string }>(u: QuemAcessa, setores: S[]): S[] {
  return setores.filter((s) => podeEditarAplicacao(u, { setorId: s.id }));
}
