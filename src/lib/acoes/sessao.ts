"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "../db";
import { estaBloqueado, limparFalhas, registrarFalha } from "../limite-login";
import { destinoSeguro } from "../redirecionamento";
import { apagarCookieSessao, exigirUsuario, gravarCookieSessao } from "../auth";

export type EstadoForm = { erro?: string; ok?: string } | undefined;

// Hash de uma senha qualquer: comparado quando o e-mail não existe, para que a resposta leve
// o mesmo tempo e não revele quais e-mails estão cadastrados.
const HASH_FICTICIO = bcrypt.hashSync("senha-ficticia-para-tempo-constante", 10);

async function ipDaRequisicao() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

export async function entrar(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const senha = String(form.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe e-mail e senha." };

  const ip = await ipDaRequisicao();
  if (await estaBloqueado(email, ip)) {
    return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
  }

  const u = await db.usuario.findUnique({ where: { email } });
  const confere = await bcrypt.compare(senha, u?.senhaHash ?? HASH_FICTICIO);
  if (!u || !u.ativo || !confere) {
    await registrarFalha(email, ip);
    return { erro: "E-mail ou senha incorretos." };
  }

  await limparFalhas(email);
  await db.usuario.update({ where: { id: u.id }, data: { ultimoAcesso: new Date() } });
  await gravarCookieSessao(u.id, u.versaoSessao);
  redirect(u.trocarSenha ? "/perfil?primeiro=1" : destinoSeguro(form.get("para")));
}

export async function sair() {
  await apagarCookieSessao();
  redirect("/login");
}

export async function alterarSenha(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const u = await exigirUsuario();
  const atual = String(form.get("atual") ?? "");
  const nova = String(form.get("nova") ?? "");
  const confirmacao = String(form.get("confirmacao") ?? "");

  if (!(await bcrypt.compare(atual, u.senhaHash))) return { erro: "A senha atual não confere." };
  if (nova.length < 8) return { erro: "A nova senha precisa ter pelo menos 8 caracteres." };
  if (nova !== confirmacao) return { erro: "A confirmação não é igual à nova senha." };
  if (nova === atual) return { erro: "Escolha uma senha diferente da atual." };

  const atualizado = await db.usuario.update({
    where: { id: u.id },
    data: { senhaHash: await bcrypt.hash(nova, 10), trocarSenha: false, versaoSessao: { increment: 1 } },
  });
  await gravarCookieSessao(u.id, atualizado.versaoSessao);
  return { ok: "Senha alterada. As outras sessões abertas foram encerradas." };
}
