import { describe, expect, it } from "vitest";
import { LIMITES, chaveDoIp, chavesDoLogin } from "@/lib/limite-login";
import { destinoSeguro } from "@/lib/redirecionamento";

describe("chaves do limite de tentativas", () => {
  it("IPv4, inclusive escrito como IPv6, conta pelo endereço", () => {
    expect(chaveDoIp("200.1.2.3")).toBe("200.1.2.3");
    expect(chaveDoIp("::ffff:200.1.2.3")).toBe("200.1.2.3");
  });

  it("IPv6 conta pelo bloco /64, escrito por extenso ou abreviado", () => {
    expect(chaveDoIp("2804:14c:5b:1234:aaaa:bbbb:cccc:dddd")).toBe("2804:14c:5b:1234::/64");
    expect(chaveDoIp("2804:14c:5b:1234::1")).toBe("2804:14c:5b:1234::/64");
    expect(chaveDoIp("2804:14c::1")).toBe("2804:14c:0:0::/64");
    expect(chaveDoIp("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("um login conta no e-mail com o IP, no e-mail e no IP", () =>
    expect(chavesDoLogin("ana@galwan.com.br", "2804:14c:5b:1234::9")).toEqual([
      { chave: "conta-ip:ana@galwan.com.br|2804:14c:5b:1234::/64", limite: LIMITES.contaNoIp },
      { chave: "conta:ana@galwan.com.br", limite: LIMITES.conta },
      { chave: "ip:2804:14c:5b:1234::/64", limite: LIMITES.ip },
    ]));

  it("sem IP, o limite do e-mail com o IP continua valendo", () =>
    expect(chavesDoLogin("ana@galwan.com.br", null).map((c) => c.chave)).toEqual([
      "conta-ip:ana@galwan.com.br|sem-ip",
      "conta:ana@galwan.com.br",
    ]));
});

describe("destino depois do login", () => {
  it.each(["/", "/processos/abc", "/processos?aba=fluxo"])("aceita caminho interno %s", (c) =>
    expect(destinoSeguro(c)).toBe(c));
  it.each(["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com", "evil.com", "", null, 42])(
    "recusa %s",
    (c) => expect(destinoSeguro(c)).toBe("/"),
  );
});
