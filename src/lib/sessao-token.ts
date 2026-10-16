// Assinatura da sessão. Usado também no middleware (edge), então só depende de `jose`.
import { SignJWT, jwtVerify } from "jose";

export const COOKIE_SESSAO = "galwan_sessao";
export const DURACAO_SESSAO_S = 60 * 60 * 12;

function segredo() {
  const s = process.env.SESSION_SECRET ?? "";
  if (s.length < 32) throw new Error("SESSION_SECRET ausente ou curto demais (mínimo 32 caracteres).");
  return new TextEncoder().encode(s);
}

export type DadosSessao = { usuarioId: string; versao: number };

export async function assinarSessao(dados: DadosSessao) {
  return new SignJWT({ v: dados.versao })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(dados.usuarioId)
    .setIssuedAt()
    .setExpirationTime(`${DURACAO_SESSAO_S}s`)
    .sign(segredo());
}

export async function lerSessao(token: string | undefined): Promise<DadosSessao | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, segredo(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string") return null;
    return { usuarioId: payload.sub, versao: typeof payload.v === "number" ? payload.v : 0 };
  } catch {
    return null;
  }
}
