"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "../db";
import { exigirUsuario } from "../auth";
import { podeEditar } from "../permissoes";
import { MAXIMO_MESES, textoDoPrazo } from "../revisoes";
import type { Resultado } from "../tipos";

// O processo e quem pede, ou a mensagem que explica por que não dá.
async function processoEditavel(processoId: string) {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({ where: { id: processoId }, include: { compartilhamentos: { select: { setorId: true } } } });
  if (!p) return "Processo não encontrado.";
  if (!podeEditar(u, p)) return "Só o responsável, o gestor do setor e o administrador revisam este processo.";
  if (p.arquivado) return "Este processo está arquivado. Reative-o antes de revisar.";
  return { u, p };
}

// "Continua igual": conta como revisão sem registrar versão.
export async function confirmarRevisao(processoId: string): Promise<Resultado> {
  const r = await processoEditavel(processoId);
  if (typeof r === "string") return { ok: false, erro: r };
  const { u, p } = r;
  await db.$transaction([
    db.processo.update({ where: { id: p.id }, data: { revisadoEm: new Date() } }),
    db.evento.create({ data: { tipo: "REVISOU", descricao: "confirmou que o processo continua igual", processoId: p.id, usuarioId: u.id } }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}

const esquemaPrazo = z
  .number({ invalid_type_error: "Digite quantos meses." })
  .int("Use um número inteiro de meses.")
  .min(1, "O prazo é de pelo menos 1 mês.")
  .max(MAXIMO_MESES, `O prazo vai até ${MAXIMO_MESES} meses (10 anos).`)
  .nullable();

// `meses` vazio: não pedir revisão periódica. A data da última revisão não muda.
export async function mudarPrazoRevisao(processoId: string, meses: number | null): Promise<Resultado> {
  const lido = esquemaPrazo.safeParse(meses);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Prazo inválido." };
  const r = await processoEditavel(processoId);
  if (typeof r === "string") return { ok: false, erro: r };
  const { u, p } = r;
  if (p.revisarACadaMeses === lido.data) return { ok: true };
  await db.$transaction([
    db.processo.update({ where: { id: p.id }, data: { revisarACadaMeses: lido.data } }),
    db.evento.create({
      data: {
        tipo: "PRAZO_REVISAO",
        descricao: lido.data === null ? "deixou de pedir revisão periódica" : `passou a pedir revisão ${textoDoPrazo(lido.data)}`,
        processoId: p.id,
        usuarioId: u.id,
      },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}
