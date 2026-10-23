// Assinatura da sessão. Usado também no middleware (edge), então só depende de `jose`.
import { SignJWT, jwtVerify } from "jose";

// Em HTTPS, o prefixo __Host- faz o navegador só aceitar este cookie vindo deste host, seguro
// e sem Domain: outro site do mesmo domínio (*.galwan.com.br) não consegue gravar uma sessão
// por cima desta.
export const COOKIE_SESSAO = process.env.COOKIE_SECURE === "true" ? "__Host-galwan_sessao" : "galwan_sessao";
export const DURACAO_SESSAO_S = 60 * 60 * 12;

// O valor de exemplo do .env.example tem mais de 32 caracteres e é público: com ele, qualquer
// pessoa que leia o repositório forjaria a sessão de qualquer um.
const SEGREDO_DE_EXEMPLO = "troque-por-um-valor-aleatorio-com-32-ou-mais-caracteres";

export const segredoValido = (s: string) => s.length >= 32 && s !== SEGREDO_DE_EXEMPLO;

function segredo() {
  const s = process.env.SESSION_SECRET ?? "";
  if (!segredoValido(s)) throw new Error("SESSION_SECRET ausente, curto demais (mínimo 32 caracteres) ou igual ao do .env.example.");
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
