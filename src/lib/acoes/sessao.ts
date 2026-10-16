"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { db } from "../db";
import { apagarCookieSessao, exigirUsuario, gravarCookieSessao } from "../auth";

export type EstadoForm = { erro?: string; ok?: string } | undefined;

// Limite simples de tentativas por e-mail, em memória (suficiente para um único servidor).
const tentativas = new Map<string, { n: number; desde: number }>();
const JANELA_MS = 15 * 60 * 1000;
const MAX_TENTATIVAS = 6;

function destinoSeguro(para: unknown) {
  return typeof para === "string" && para.startsWith("/") && !para.startsWith("//") ? para : "/";
}

export async function entrar(_: EstadoForm, form: FormData): Promise<EstadoForm> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const senha = String(form.get("senha") ?? "");
  if (!email || !senha) return { erro: "Informe e-mail e senha." };

  const agora = Date.now();
  const t = tentativas.get(email);
  if (t && agora - t.desde < JANELA_MS && t.n >= MAX_TENTATIVAS) {
    return { erro: "Muitas tentativas. Aguarde alguns minutos e tente de novo." };
  }

  const u = await db.usuario.findUnique({ where: { email } });
  const valido = u && u.ativo && (await bcrypt.compare(senha, u.senhaHash));
  if (!u || !valido) {
    const atual = t && agora - t.desde < JANELA_MS ? t : { n: 0, desde: agora };
    tentativas.set(email, { n: atual.n + 1, desde: atual.desde });
    return { erro: "E-mail ou senha incorretos." };
  }

  tentativas.delete(email);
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
