// Consultas do painel da documentação: revisões, setores sem processo e etapas sem "Quem faz". Só os
// processos que a pessoa cuida (o mesmo critério de quem edita).
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { ehAdmin, podeEditar, type QuemAcessa } from "./permissoes";
import { situacaoDaRevisao, vencimentoDaRevisao } from "./revisoes";
import type { SetorMini } from "./tipos";

// Processos que a pessoa cuida: o administrador, todos; o gestor, os do setor e os de que é
// responsável; os outros, só os de que são responsáveis. O podeEditar, depois, tira o responsável
// que mudou de setor e não vê mais o processo. Arquivados e exemplos não entram.
function cuidados(u: QuemAcessa): Prisma.ProcessoWhereInput {
  const deQuem = ehAdmin(u) ? {} : { OR: [{ responsavelId: u.id }, ...(u.papel === "GESTOR" ? [{ setorId: u.setorId }] : [])] };
  return { AND: [deQuem, { arquivado: false, exemplo: false }] };
}

const selectSetor = { id: true, nome: true, slug: true, sigla: true, cor: true } satisfies Prisma.SetorSelect;

const selectCuidado = {
  id: true,
  codigo: true,
  titulo: true,
  setorId: true,
  visibilidade: true,
  responsavelId: true,
  revisadoEm: true,
  revisarACadaMeses: true,
  compartilhamentos: { select: { setorId: true } },
  setor: { select: selectSetor },
  responsavel: { select: { nome: true } },
} satisfies Prisma.ProcessoSelect;

export type RevisaoPendente = {
  id: string;
  codigo: string;
  titulo: string;
  setor: SetorMini;
  responsavel: string;
  revisadoEm: string;
  vence: string;
  situacao: "VENCE_LOGO" | "VENCIDA";
};

// Vencidas e as que vencem em até 30 dias, da mais atrasada para a mais folgada.
export async function revisoesPendentes(u: QuemAcessa, hoje = new Date()): Promise<RevisaoPendente[]> {
  const lista = await db.processo.findMany({
    where: { AND: [cuidados(u), { revisarACadaMeses: { not: null } }] },
    select: selectCuidado,
  });
  return lista
    .filter((p) => podeEditar(u, p))
    .flatMap((p) => {
      const situacao = situacaoDaRevisao(p.revisadoEm, p.revisarACadaMeses, hoje);
      if (situacao !== "VENCIDA" && situacao !== "VENCE_LOGO") return [];
      const vence = vencimentoDaRevisao(p.revisadoEm, p.revisarACadaMeses)!;
      return [
        {
          id: p.id,
          codigo: p.codigo,
          titulo: p.titulo,
          setor: p.setor,
          responsavel: p.responsavel.nome,
          revisadoEm: p.revisadoEm.toISOString(),
          vence: vence.toISOString(),
          situacao,
        },
      ];
    })
    .sort((a, b) => a.vence.localeCompare(b.vence));
}

export type SetorSemProcesso = { setor: SetorMini; pessoas: number; gestores: string[] };

// Setores sem nenhum processo ativo (exemplos não contam). Só o administrador vê.
export async function setoresSemProcesso(): Promise<SetorSemProcesso[]> {
  const setores = await db.setor.findMany({
    where: { processos: { none: { arquivado: false, exemplo: false } } },
    orderBy: [{ ordem: "asc" }, { nome: "asc" }],
    select: {
      ...selectSetor,
      _count: { select: { usuarios: { where: { ativo: true } } } },
      usuarios: { where: { ativo: true, papel: "GESTOR" }, orderBy: { nome: "asc" }, select: { nome: true } },
    },
  });
  return setores.map(({ _count, usuarios, ...setor }) => ({ setor, pessoas: _count.usuarios, gestores: usuarios.map((g) => g.nome) }));
}

export type ProcessoComLacuna = {
  id: string;
  codigo: string;
  titulo: string;
  setor: SetorMini;
  semQuem: number;
  etapas: number;
  primeiraEtapaId: string;
};

// Tarefas sem "Quem faz" e bifurcações sem "Quem decide" na versão vigente (a de maior número). Um
// subprocesso encaixado não tem esse campo: quem faz está no próprio subprocesso.
export async function processosComLacuna(u: QuemAcessa): Promise<ProcessoComLacuna[]> {
  const lista = await db.processo.findMany({
    where: cuidados(u),
    select: {
      ...selectCuidado,
      versoes: {
        orderBy: { numero: "desc" },
        take: 1,
        select: { etapas: { where: { tipo: { not: "SUBPROCESSO" } }, orderBy: { ordem: "asc" }, select: { id: true, responsavel: true } } },
      },
    },
  });
  return lista
    .filter((p) => podeEditar(u, p))
    .flatMap((p) => {
      const etapas = p.versoes[0]?.etapas ?? [];
      const sem = etapas.filter((e) => !e.responsavel.trim());
      if (!sem.length) return [];
      return [{ id: p.id, codigo: p.codigo, titulo: p.titulo, setor: p.setor, semQuem: sem.length, etapas: etapas.length, primeiraEtapaId: sem[0].id }];
    })
    .sort((a, b) => b.semQuem - a.semQuem || a.codigo.localeCompare(b.codigo));
}
