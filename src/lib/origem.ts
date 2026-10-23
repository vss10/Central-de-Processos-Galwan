// Os envios de arquivo só aceitam pedidos da própria Central. O cookie de sessão (SameSite=Lax)
// também vai em pedidos que outro site do mesmo domínio (*.galwan.com.br) faz o navegador
// disparar. As server actions o Next já confere; as rotas de envio conferem aqui.
export function mesmaOrigem(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origem = req.headers.get("origin");
  // Sem Origin não é um navegador em outro site: o navegador sempre manda Origin num POST.
  if (!origem) return true;
  try {
    return new URL(origem).host === req.headers.get("host");
  } catch {
    return false;
  }
}
