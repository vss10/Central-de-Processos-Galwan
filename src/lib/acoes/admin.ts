"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "../db";
import { exigirAdmin, gerarSenhaProvisoria } from "../auth";
import { slugificar } from "../formatos";
import { ROTULO_PAPEL, type Papel, type Resultado } from "../tipos";

// Registro das ações administrativas (eventos sem processo), visto em Administração › Registro.
function registrar(adminId: string, tipo: string, descricao: string) {
  return db.evento.create({ data: { tipo, descricao, usuarioId: adminId } });
}

const esquemaUsuario = z.object({
  nome: z.string().trim().min(3, "Informe o nome completo.").max(120),
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  setorId: z.string().min(1, "Escolha o setor."),
  papel: z.enum(["ADMIN", "GESTOR", "MEMBRO"]),
  cargo: z.string().trim().max(120),
});

export async function criarUsuario(dados: z.input<typeof esquemaUsuario>): Promise<Resultado<{ senha: string }>> {
  const admin = await exigirAdmin();
  const lido = esquemaUsuario.safeParse(dados);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0].message };
  if (await db.usuario.findUnique({ where: { email: lido.data.email } })) {
    return { ok: false, erro: "Já existe uma pessoa com esse e-mail." };
  }
  const senha = gerarSenhaProvisoria();
  const criado = await db.usuario.create({
    data: { ...lido.data, senhaHash: await bcrypt.hash(senha, 10), trocarSenha: true },
    include: { setor: { select: { nome: true } } },
  });
  await registrar(
    admin.id,
    "PESSOA_CRIADA",
    `cadastrou ${criado.nome} (${criado.email}) em ${criado.setor.nome}, como ${ROTULO_PAPEL[criado.papel as Papel]}`,
  );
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
  const antes = await db.usuario.findUnique({ where: { id }, include: { setor: { select: { nome: true } } } });
  if (!antes) return { ok: false, erro: "Pessoa não encontrada." };
  const depois = await db.usuario.update({ where: { id }, data: lido.data, include: { setor: { select: { nome: true } } } });
  const mudancas = [
    antes.nome !== depois.nome && `nome para ${depois.nome}`,
    antes.email !== depois.email && `e-mail de ${antes.email} para ${depois.email}`,
    antes.setorId !== depois.setorId && `setor de ${antes.setor.nome} para ${depois.setor.nome}`,
    antes.papel !== depois.papel &&
      `papel de ${ROTULO_PAPEL[antes.papel as Papel]} para ${ROTULO_PAPEL[depois.papel as Papel]}`,
    antes.cargo !== depois.cargo && `cargo para "${depois.cargo || "—"}"`,
  ].filter(Boolean);
  if (mudancas.length) await registrar(admin.id, "PESSOA_ALTERADA", `alterou ${depois.nome}: ${mudancas.join("; ")}`);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function redefinirSenha(id: string): Promise<Resultado<{ senha: string }>> {
  const admin = await exigirAdmin();
  if (!(await db.usuario.findUnique({ where: { id } }))) return { ok: false, erro: "Pessoa não encontrada." };
  const senha = gerarSenhaProvisoria();
  const u = await db.usuario.update({
    where: { id },
    data: { senhaHash: await bcrypt.hash(senha, 10), trocarSenha: true, versaoSessao: { increment: 1 } },
  });
  await registrar(admin.id, "SENHA_REDEFINIDA", `gerou uma senha provisória para ${u.nome}`);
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
  await registrar(admin.id, "PESSOA_DESATIVADA", `desativou ${u.nome} (${u.email})`);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reativarUsuario(id: string): Promise<Resultado> {
  const admin = await exigirAdmin();
  if (!(await db.usuario.findUnique({ where: { id } }))) return { ok: false, erro: "Pessoa não encontrada." };
  const u = await db.usuario.update({ where: { id }, data: { ativo: true } });
  await registrar(admin.id, "PESSOA_REATIVADA", `reativou ${u.nome} (${u.email})`);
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
  const admin = await exigirAdmin();
  const lido = esquemaSetor.safeParse(dados);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0].message };
  const { nome, sigla, cor, descricao } = lido.data;
  const slug = slugificar(nome);

  const conflito = await db.setor.findFirst({
    where: { OR: [{ nome }, { sigla }, { slug }], NOT: id ? { id } : undefined },
  });
  if (conflito) return { ok: false, erro: "Já existe um setor com esse nome ou sigla." };

  const atual = id ? await db.setor.findUnique({ where: { id } }) : null;
  if (id && !atual) return { ok: false, erro: "Setor não encontrado." };

  // Cada setor tem cor própria: é ela que mostra no mapa por quais setores o processo passa. Quem
  // ficou com cor repetida antes desta regra pode manter a sua até escolher outra.
  if (!atual || atual.cor.toLowerCase() !== cor.toLowerCase()) {
    const outros = await db.setor.findMany({ where: atual ? { NOT: { id: atual.id } } : {}, select: { nome: true, cor: true } });
    const dono = outros.find((s) => s.cor.toLowerCase() === cor.toLowerCase());
    if (dono) return { ok: false, erro: `Essa cor já é do setor ${dono.nome}. Escolha outra.` };
  }

  if (atual) {
    if (atual.sigla !== sigla) {
      return { ok: false, erro: "A sigla não pode mudar depois de criada — ela compõe o código dos processos." };
    }
    await db.setor.update({ where: { id: atual.id }, data: { nome, slug, cor, descricao } });
    const mudancas = [
      atual.nome !== nome && `nome de ${atual.nome} para ${nome}`,
      atual.cor.toLowerCase() !== cor.toLowerCase() && `cor para ${cor}`,
      atual.descricao !== descricao && "descrição",
    ].filter(Boolean);
    if (mudancas.length) await registrar(admin.id, "SETOR_ALTERADO", `alterou o setor ${nome}: ${mudancas.join("; ")}`);
  } else {
    const ordem = await db.setor.count();
    await db.setor.create({ data: { nome, slug, sigla, cor, descricao, ordem } });
    await registrar(admin.id, "SETOR_CRIADO", `criou o setor ${nome} (${sigla})`);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
