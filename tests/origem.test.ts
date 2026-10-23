// Os envios de arquivo só aceitam pedidos da própria Central (CSRF a partir de outro site do
// mesmo domínio, que leva o cookie SameSite=Lax junto).
import { describe, expect, it } from "vitest";
import { mesmaOrigem } from "@/lib/origem";

const pedido = (cabecalhos: Record<string, string>) => new Request("https://processos.galwan.com.br/api/upload", { method: "POST", headers: cabecalhos });

describe("origem dos envios de arquivo", () => {
  it("aceita o pedido da própria Central", () => {
    expect(mesmaOrigem(pedido({ host: "processos.galwan.com.br", origin: "https://processos.galwan.com.br", "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(mesmaOrigem(pedido({ host: "localhost:3000", origin: "http://localhost:3000" }))).toBe(true);
  });

  it("recusa o pedido de outro site, inclusive de outro subdomínio da Galwan", () => {
    expect(mesmaOrigem(pedido({ host: "processos.galwan.com.br", origin: "https://www.galwan.com.br", "sec-fetch-site": "same-site" }))).toBe(false);
    expect(mesmaOrigem(pedido({ host: "processos.galwan.com.br", origin: "https://crm.galwan.com.br" }))).toBe(false);
    expect(mesmaOrigem(pedido({ host: "processos.galwan.com.br", "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(mesmaOrigem(pedido({ host: "processos.galwan.com.br", origin: "null" }))).toBe(false);
  });

  it("sem Origin nem Sec-Fetch-Site não é navegador de outro site: passa, e o login decide", () =>
    expect(mesmaOrigem(pedido({ host: "processos.galwan.com.br" }))).toBe(true));
});
