"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "../db";
import { exigirUsuario } from "../auth";
import { podeCadastrarAplicacao, podeEditarAplicacao } from "../permissoes";
import { juntarComE, quemMantem } from "../texto";
import type { AplicacaoEntrada, Resultado } from "../tipos";

const esquemaAplicacao = z.object({
  aplicacaoId: z.string().nullable(),
  usadaPorIds: z.array(z.string()).min(1, "Escolha pelo menos um setor que usa a aplicação.").max(100),
  mantidaPorId: z.string(),
  observacaoManutencao: z.string().trim().max(80, "A observação sobre quem mantém passa de 80 caracteres."),
  nome: z.string().trim().min(2, "Dê um nome à aplicação.").max(80, "O nome passa de 80 caracteres."),
  descricao: z.string().trim().max(400, "A descrição passa de 400 caracteres."),
  // Só http e https: um "javascript:" no link viraria código rodando no clique de quem abre.
  url: z
    .string()
    .trim()
    .max(2000, "O link passa de 2.000 caracteres.")
    .regex(/^https?:\/\/[^\s]+$/i, "O link precisa começar com http:// ou https://."),
  visibilidade: z.enum(["SETOR", "PUBLICO", "OCULTO"]),
  setoresIds: z.array(z.string()).max(100),
});

const SEM_PERMISSAO = "Só o administrador e os gestores dos setores que usam e do setor que mantém editam esta aplicação.";
const SEM_CADASTRO = "Só o administrador e os gestores de setor cadastram aplicações.";
const FORA_DO_SETOR = "O seu setor precisa estar entre os que usam ou ser o que mantém a aplicação.";

// "usada por Comercial e Administrativo, mantida pelo setor TI / Opus"
function quemUsaEMantem(usadaPor: { id: string; nome: string }[], mantenedor: { id: string; nome: string }, observacao: string) {
  const usa = `usada por ${juntarComE(usadaPor.map((s) => s.nome))}`;
  const mantemSo = usadaPor.length === 1 && usadaPor[0].id === mantenedor.id && !observacao;
  return mantemSo ? usa : `${usa}, mantida pelo setor ${quemMantem(mantenedor.nome, observacao)}`;
}

export async function salvarAplicacao(bruto: AplicacaoEntrada): Promise<Resultado<{ id: string }>> {
  const u = await exigirUsuario();
  const lido = esquemaAplicacao.safeParse(bruto);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Dados inválidos." };
  const e = lido.data;

  const existente = e.aplicacaoId
    ? await db.aplicacao.findUnique({ where: { id: e.aplicacaoId }, include: { usadaPor: { select: { setorId: true } } } })
    : null;
  if (e.aplicacaoId && !existente) return { ok: false, erro: "Aplicação não encontrada." };
  if (existente ? !podeEditarAplicacao(u, existente) : !podeCadastrarAplicacao(u)) {
    return { ok: false, erro: existente ? SEM_PERMISSAO : SEM_CADASTRO };
  }
  const [usadaPor, mantenedor] = await Promise.all([
    db.setor.findMany({ where: { id: { in: e.usadaPorIds } }, orderBy: [{ ordem: "asc" }, { nome: "asc" }] }),
    db.setor.findUnique({ where: { id: e.mantidaPorId } }),
  ]);
  if (usadaPor.length !== new Set(e.usadaPorIds).size || !mantenedor) return { ok: false, erro: "Setor inválido." };
  const novo = { usadaPor: usadaPor.map((s) => ({ setorId: s.id })), mantidaPorId: mantenedor.id };
  // Vale também na edição: quem edita não pode tirar a aplicação dos setores de que cuida.
  if (!podeEditarAplicacao(u, novo)) return { ok: false, erro: FORA_DO_SETOR };

  // Os setores que usam e o que mantém já veem a aplicação; compartilhar com eles seria redundante.
  const cuidam = new Set([...usadaPor.map((s) => s.id), mantenedor.id]);
  const validos = await db.setor.findMany({ where: { id: { in: e.setoresIds } }, select: { id: true } });
  const compartilhar = e.visibilidade === "PUBLICO" ? [] : validos.map((s) => s.id).filter((id) => !cuidam.has(id));
  const dados = {
    nome: e.nome,
    descricao: e.descricao,
    url: e.url,
    visibilidade: e.visibilidade,
    mantidaPorId: mantenedor.id,
    observacaoManutencao: e.observacaoManutencao,
  };

  const id = await db.$transaction(async (tx) => {
    const a = existente
      ? await tx.aplicacao.update({ where: { id: existente.id }, data: dados })
      : await tx.aplicacao.create({ data: { ...dados, criadoPorId: u.id } });
    await tx.aplicacaoSetor.deleteMany({ where: { aplicacaoId: a.id } });
    await tx.aplicacaoSetor.createMany({ data: usadaPor.map((s) => ({ aplicacaoId: a.id, setorId: s.id })) });
    await tx.compartilhamentoAplicacao.deleteMany({ where: { aplicacaoId: a.id, setorId: { notIn: compartilhar } } });
    for (const setorId of compartilhar) {
      await tx.compartilhamentoAplicacao.upsert({
        where: { aplicacaoId_setorId: { aplicacaoId: a.id, setorId } },
        create: { aplicacaoId: a.id, setorId, criadoPorId: u.id },
        update: {},
      });
    }
    await tx.evento.create({
      data: {
        tipo: existente ? "APLICACAO_ALTERADA" : "APLICACAO_CRIADA",
        descricao: `${existente ? "alterou" : "cadastrou"} a aplicação ${a.nome}, ${quemUsaEMantem(usadaPor, mantenedor, e.observacaoManutencao)}`,
        usuarioId: u.id,
      },
    });
    return a.id;
  });
  revalidatePath("/", "layout");
  return { ok: true, id };
}

export async function removerAplicacao(aplicacaoId: string): Promise<Resultado> {
  const u = await exigirUsuario();
  const a = await db.aplicacao.findUnique({
    where: { id: aplicacaoId },
    include: { usadaPor: { select: { setorId: true, setor: { select: { nome: true } } }, orderBy: { setor: { ordem: "asc" } } } },
  });
  if (!a) return { ok: false, erro: "Aplicação não encontrada." };
  if (!podeEditarAplicacao(u, a)) return { ok: false, erro: SEM_PERMISSAO };
  const usadaPor = juntarComE(a.usadaPor.map((s) => s.setor.nome));
  await db.$transaction([
    db.aplicacao.delete({ where: { id: a.id } }),
    db.evento.create({
      data: { tipo: "APLICACAO_REMOVIDA", descricao: `removeu a aplicação ${a.nome}, usada por ${usadaPor}`, usuarioId: u.id },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}
