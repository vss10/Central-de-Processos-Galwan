"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "../db";
import { exigirUsuario } from "../auth";
import { podeEditarAplicacao } from "../permissoes";
import type { AplicacaoEntrada, Resultado } from "../tipos";

const esquemaAplicacao = z.object({
  aplicacaoId: z.string().nullable(),
  setorId: z.string(),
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

const SEM_PERMISSAO = "Só o administrador e o gestor do setor cadastram e editam as aplicações dele.";

export async function salvarAplicacao(bruto: AplicacaoEntrada): Promise<Resultado<{ id: string }>> {
  const u = await exigirUsuario();
  const lido = esquemaAplicacao.safeParse(bruto);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Dados inválidos." };
  const e = lido.data;

  // O setor dono não muda depois do cadastro.
  const existente = e.aplicacaoId ? await db.aplicacao.findUnique({ where: { id: e.aplicacaoId } }) : null;
  if (e.aplicacaoId && !existente) return { ok: false, erro: "Aplicação não encontrada." };
  const setor = await db.setor.findUnique({ where: { id: existente?.setorId ?? e.setorId } });
  if (!setor) return { ok: false, erro: "Setor inválido." };
  if (!podeEditarAplicacao(u, { setorId: setor.id })) return { ok: false, erro: SEM_PERMISSAO };

  const validos = await db.setor.findMany({ where: { id: { in: e.setoresIds } }, select: { id: true } });
  const compartilhar = e.visibilidade === "PUBLICO" ? [] : validos.map((s) => s.id).filter((id) => id !== setor.id);
  const dados = { nome: e.nome, descricao: e.descricao, url: e.url, visibilidade: e.visibilidade };

  const id = await db.$transaction(async (tx) => {
    const a = existente
      ? await tx.aplicacao.update({ where: { id: existente.id }, data: dados })
      : await tx.aplicacao.create({ data: { ...dados, setorId: setor.id, criadoPorId: u.id } });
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
        descricao: `${existente ? "alterou" : "cadastrou"} a aplicação ${a.nome}, do setor ${setor.nome}`,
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
  const a = await db.aplicacao.findUnique({ where: { id: aplicacaoId }, include: { setor: { select: { nome: true } } } });
  if (!a) return { ok: false, erro: "Aplicação não encontrada." };
  if (!podeEditarAplicacao(u, a)) return { ok: false, erro: SEM_PERMISSAO };
  await db.$transaction([
    db.aplicacao.delete({ where: { id: a.id } }),
    db.evento.create({
      data: { tipo: "APLICACAO_REMOVIDA", descricao: `removeu a aplicação ${a.nome}, do setor ${a.setor.nome}`, usuarioId: u.id },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}
