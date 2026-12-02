// Consultas de leitura das aplicações, já filtradas pelas permissões de quem acessa.
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { dataHora } from "./formatos";
import { mini } from "./montar-arvore";
import {
  filtroAplicacoesConhecidas,
  podeEditarAplicacao,
  podeSaberQueExiste,
  podeVerAplicacao,
  type QuemAcessa,
} from "./permissoes";
import { avisoJaPedido } from "./texto";
import type { AplicacaoCartao, AplicacaoParaVincular, Visibilidade } from "./tipos";

type QuemVe = QuemAcessa & { setor: { nome: string } };

const selectSetor = { id: true, nome: true, slug: true, sigla: true, cor: true } satisfies Prisma.SetorSelect;

// Os setores que usam, na ordem do menu de setores.
const selectUsadaPor = {
  select: { setorId: true, setor: { select: selectSetor } },
  orderBy: [{ setor: { ordem: "asc" } }, { setor: { nome: "asc" } }],
} satisfies Prisma.Aplicacao$usadaPorArgs;

// Por nome; as páginas agrupam por setor. A oculta só chega a quem a vê.
export async function listarAplicacoes(u: QuemVe, where: Prisma.AplicacaoWhereInput = {}): Promise<AplicacaoCartao[]> {
  const lista = await db.aplicacao.findMany({
    where: { AND: [filtroAplicacoesConhecidas(u), where] },
    include: {
      usadaPor: selectUsadaPor,
      mantidaPor: { select: selectSetor },
      compartilhamentos: { select: { setorId: true } },
    },
    orderBy: { nome: "asc" },
  });
  const restritas = lista.filter((a) => !podeVerAplicacao(u, a)).map((a) => a.id);
  const [abertos, usos] = await Promise.all([
    restritas.length
      ? db.pedidoAplicacao.findMany({
          where: { aplicacaoId: { in: restritas }, setorId: u.setorId, status: "PENDENTE" },
          orderBy: { criadoEm: "asc" },
          select: { aplicacaoId: true, criadoEm: true, solicitante: { select: { id: true, nome: true } } },
        })
      : [],
    processosQueUsam(u, lista.map((a) => a.id)),
  ]);
  const pedidoDe = new Map<string, (typeof abertos)[number]>();
  for (const pd of abertos) if (!pedidoDe.has(pd.aplicacaoId)) pedidoDe.set(pd.aplicacaoId, pd);

  return lista.map((a) => {
    const restrita = !podeVerAplicacao(u, a);
    const editavel = podeEditarAplicacao(u, a);
    const pd = pedidoDe.get(a.id);
    const usadaPor = a.usadaPor.map((s) => mini(s.setor));
    return {
      id: a.id,
      nome: a.nome,
      descricao: a.descricao,
      usadaPor,
      mantidaPor: mini(a.mantidaPor),
      observacaoManutencao: a.observacaoManutencao,
      visibilidade: a.visibilidade as Visibilidade,
      url: restrita ? null : a.url,
      restrita,
      editavel,
      compartilhadoCom: editavel ? a.compartilhamentos.map((c) => c.setorId) : [],
      jaPedido: pd
        ? avisoJaPedido(
            pd.solicitante.id === u.id ? null : pd.solicitante.nome,
            u.setor.nome,
            dataHora(pd.criadoEm),
            usadaPor.map((s) => s.nome),
            true,
          )
        : null,
      usadaEm: usos.get(a.id) ?? [],
    };
  });
}

// Por aplicação, os processos ativos cuja versão vigente a usa, no processo inteiro ou em alguma
// etapa. Ficam de fora os ocultos que a pessoa não vê; os com cadeado aparecem, como na biblioteca.
async function processosQueUsam(u: QuemAcessa, aplicacoesIds: string[]) {
  const porAplicacao = new Map<string, { id: string; codigo: string; titulo: string }[]>();
  if (!aplicacoesIds.length) return porAplicacao;
  const selectVersao = {
    select: {
      numero: true,
      processo: {
        select: {
          id: true,
          codigo: true,
          titulo: true,
          versaoAtual: true,
          setorId: true,
          visibilidade: true,
          compartilhamentos: { select: { setorId: true } },
        },
      },
    },
  } satisfies Prisma.VersaoDefaultArgs;
  const ativo = { processo: { arquivado: false } };
  const [nasEtapas, noProcesso] = await Promise.all([
    db.etapaAplicacao.findMany({
      where: { aplicacaoId: { in: aplicacoesIds }, etapa: { versao: ativo } },
      select: { aplicacaoId: true, etapa: { select: { versao: selectVersao } } },
    }),
    db.versaoAplicacao.findMany({
      where: { aplicacaoId: { in: aplicacoesIds }, versao: ativo },
      select: { aplicacaoId: true, versao: selectVersao },
    }),
  ]);
  const vinculos = [
    ...noProcesso,
    ...nasEtapas.map((v) => ({ aplicacaoId: v.aplicacaoId, versao: v.etapa.versao })),
  ];
  for (const { aplicacaoId, versao } of vinculos) {
    const p = versao.processo;
    if (versao.numero !== p.versaoAtual || !podeSaberQueExiste(u, p)) continue;
    const lista = porAplicacao.get(aplicacaoId) ?? [];
    if (!lista.some((x) => x.id === p.id)) lista.push({ id: p.id, codigo: p.codigo, titulo: p.titulo });
    porAplicacao.set(aplicacaoId, lista);
  }
  for (const lista of porAplicacao.values()) lista.sort((a, b) => a.codigo.localeCompare(b.codigo));
  return porAplicacao;
}

// O que o editor de processos oferece para vincular ao processo e às etapas.
export async function aplicacoesParaVincular(u: QuemAcessa): Promise<AplicacaoParaVincular[]> {
  const lista = await db.aplicacao.findMany({
    where: filtroAplicacoesConhecidas(u),
    select: { id: true, nome: true, usadaPor: selectUsadaPor },
    orderBy: { nome: "asc" },
  });
  return lista.map((a) => ({ id: a.id, nome: a.nome, usadaPor: a.usadaPor.map((s) => mini(s.setor)) }));
}
