import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { COOKIE_SESSAO, DURACAO_SESSAO_S, assinarSessao, lerSessao } from "./sessao-token";

export type UsuarioAtual = Prisma.UsuarioGetPayload<{ include: { setor: true } }>;

export const getUsuarioAtual = cache(async (): Promise<UsuarioAtual | null> => {
  const sessao = await lerSessao((await cookies()).get(COOKIE_SESSAO)?.value);
  if (!sessao) return null;
  const u = await db.usuario.findUnique({ where: { id: sessao.usuarioId }, include: { setor: true } });
  if (!u || !u.ativo || u.versaoSessao !== sessao.versao) return null;
  return u;
});

// Com a senha provisória ainda não trocada, só o perfil (onde se troca) abre; o resto manda
// para lá. A regra fica aqui, e não só no layout, porque o layout não roda de novo quando a
// pessoa navega pelo menu, e as ações e páginas passam todas por esta função. As rotas /api
// conferem `trocarSenha` por conta própria.
export async function exigirUsuario(opcoes: { senhaProvisoria?: boolean } = {}) {
  const u = await getUsuarioAtual();
  if (!u) redirect("/login");
  if (u.trocarSenha && !opcoes.senhaProvisoria) redirect("/perfil?primeiro=1");
  return u;
}

export async function exigirAdmin() {
  const u = await exigirUsuario();
  if (u.papel !== "ADMIN") redirect("/");
  return u;
}

export async function gravarCookieSessao(usuarioId: string, versao: number) {
  const token = await assinarSessao({ usuarioId, versao });
  (await cookies()).set(COOKIE_SESSAO, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: DURACAO_SESSAO_S,
  });
}

export async function apagarCookieSessao() {
  (await cookies()).delete(COOKIE_SESSAO);
}

// Senha provisória legível (sem caracteres ambíguos).
export function gerarSenhaProvisoria() {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => alfabeto[b % alfabeto.length]).join("");
}
