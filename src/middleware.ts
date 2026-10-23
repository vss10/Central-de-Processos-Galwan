import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_SESSAO, lerSessao } from "@/lib/sessao-token";

// Primeira barreira: sem sessão válida, só a tela de login. A checagem completa
// (pessoa ativa, versão da sessão, permissões) acontece no servidor a cada página.
export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // O healthcheck do container responde sem login e não diz nada além de "ok".
  if (pathname === "/api/saude") return NextResponse.next();
  const sessao = await lerSessao(req.cookies.get(COOKIE_SESSAO)?.value);
  const naLogin = pathname === "/login";

  if (!sessao && !naLogin) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("para", pathname + search);
    return NextResponse.redirect(url);
  }

  const headers = new Headers(req.headers);
  headers.set("x-caminho", pathname);
  return NextResponse.next({ request: { headers } });
}

// Os envios de arquivo (api/upload e api/importar) ficam de fora: com middleware, o Next copia o
// corpo inteiro para a memória antes de qualquer checagem, e um envio grande sem login bastaria
// para derrubar a Central. As duas rotas conferem a sessão antes de ler o arquivo.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|marca/|api/upload|api/importar).*)"],
};
