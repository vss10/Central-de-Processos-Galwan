"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "../db";
import { exigirAdmin, gerarSenhaProvisoria } from "../auth";
import { slugificar } from "../formatos";
import type { Resultado } from "../tipos";

const esquemaUsuario = z.object({
  nome: z.string().trim().min(3, "Informe o nome completo.").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  setorId: z.string().min(1, "Escolha o setor."),
  papel: z.enum(["ADMIN", "GESTOR", "MEMBRO"]),
  cargo: z.string().trim().max(120),
});

export async function criarUsuario(dados: z.input<typeof esquemaUsuario>): Promise<Resultado<{ senha: string }>> {
  await exigirAdmin();
  const lido = esquemaUsuario.safeParse(dados);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0].message };
  if (await db.usuario.findUnique({ where: { email: lido.data.email } })) {
    return { ok: false, erro: "Já existe uma pessoa com esse e-mail." };
  }
  const senha = gerarSenhaProvisoria();
  await db.usuario.create({ data: { ...lido.data, senhaHash: await bcrypt.hash(senha, 10), trocarSenha: true } });
  revalidatePath("/admin/usuarios");
  return { ok: true, senha };
}

export async function atualizarUsuario(id: string, dados: z.input<typeof esquemaUsuario>): Promise<Resultado> {
  const admin = await exigirAdmin();
  const lido = esquemaUsuario.safeParse(dados);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0].message };
  if (id === admin.id && lido.data.papel !== "ADMIN") {
    return { ok: false, erro: "Você não pode remover seu próprio acesso de administrador." };
  }
  const outro = await db.usuario.findUnique({ where: { email: lido.data.email } });
  if (outro && outro.id !== id) return { ok: false, erro: "Já existe uma pessoa com esse e-mail." };
  await db.usuario.update({ where: { id }, data: lido.data });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function redefinirSenha(id: string): Promise<Resultado<{ senha: string }>> {
  await exigirAdmin();
  const senha = gerarSenhaProvisoria();
  await db.usuario.update({
    where: { id },
    data: { senhaHash: await bcrypt.hash(senha, 10), trocarSenha: true, versaoSessao: { increment: 1 } },
  });
  return { ok: true, senha };
}

// Desligamento: transfere os processos sob responsabilidade da pessoa antes de desativá-la,
// para que nenhum processo fique sem dono.
export async function desativarUsuario(id: string, novoResponsavelId: string | null): Promise<Resultado> {
  const admin = await exigirAdmin();
  if (id === admin.id) return { ok: false, erro: "Você não pode desativar a sua própria conta." };
  const u = await db.usuario.findUnique({ where: { id }, include: { _count: { select: { processos: true } } } });
  if (!u) return { ok: false, erro: "Pessoa não encontrada." };

  if (u._count.processos > 0) {
    if (!novoResponsavelId) return { ok: false, erro: "Escolha quem assume os processos dessa pessoa." };
    const novo = await db.usuario.findUnique({ where: { id: novoResponsavelId } });
    if (!novo || !novo.ativo || novo.id === id) return { ok: false, erro: "Escolha uma pessoa ativa para assumir." };
    const processos = await db.processo.findMany({ where: { responsavelId: id }, select: { id: true } });
    await db.$transaction([
      db.processo.updateMany({ where: { responsavelId: id }, data: { responsavelId: novo.id } }),
      db.evento.createMany({
        data: processos.map((p) => ({
          tipo: "RESPONSAVEL",
          processoId: p.id,
          usuarioId: admin.id,
          descricao: `passou a responsabilidade de ${u.nome} para ${novo.nome}`,
        })),
      }),
    ]);
  }
  await db.usuario.update({ where: { id }, data: { ativo: false, versaoSessao: { increment: 1 } } });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reativarUsuario(id: string): Promise<Resultado> {
  await exigirAdmin();
  await db.usuario.update({ where: { id }, data: { ativo: true } });
  revalidatePath("/admin/usuarios");
  return { ok: true };
}

const esquemaSetor = z.object({
  nome: z.string().trim().min(2, "Informe o nome do setor.").max(60),
  sigla: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,5}$/, "A sigla deve ter de 2 a 5 letras (ex.: JUR)."),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor inválida."),
  descricao: z.string().trim().max(400),
});

export async function salvarSetor(id: string | null, dados: z.input<typeof esquemaSetor>): Promise<Resultado> {
  await exigirAdmin();
  const lido = esquemaSetor.safeParse(dados);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0].message };
  const { nome, sigla, cor, descricao } = lido.data;
  const slug = slugificar(nome);

  const conflito = await db.setor.findFirst({
    where: { OR: [{ nome }, { sigla }, { slug }], NOT: id ? { id } : undefined },
  });
  if (conflito) return { ok: false, erro: "Já existe um setor com esse nome ou sigla." };

  if (id) {
    const atual = await db.setor.findUnique({ where: { id } });
    if (atual && atual.sigla !== sigla) {
      return { ok: false, erro: "A sigla não pode mudar depois de criada — ela compõe o código dos processos." };
    }
    await db.setor.update({ where: { id }, data: { nome, slug, cor, descricao } });
  } else {
    const ordem = await db.setor.count();
    await db.setor.create({ data: { nome, slug, sigla, cor, descricao, ordem } });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
