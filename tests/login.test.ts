import { describe, expect, it } from "vitest";
import { JANELA_MS, bloqueado, proximoRegistro } from "@/lib/limite-login";
import { destinoSeguro } from "@/lib/redirecionamento";

describe("limite de tentativas", () => {
  const agora = Date.UTC(2026, 9, 16, 12);
  const registro = (tentativas: number, haMs: number) => ({ tentativas, desde: new Date(agora - haMs) });

  it("libera abaixo do limite", () => expect(bloqueado(registro(5, 1000), 6, agora)).toBe(false));
  it("bloqueia ao atingir o limite dentro da janela", () => expect(bloqueado(registro(6, 1000), 6, agora)).toBe(true));
  it("libera depois que a janela passa", () => expect(bloqueado(registro(50, JANELA_MS), 6, agora)).toBe(false));
  it("sem registro, libera", () => expect(bloqueado(null, 6, agora)).toBe(false));

  it("conta dentro da janela, mantendo o início", () => {
    const r = registro(2, 1000);
    expect(proximoRegistro(r, agora)).toEqual({ tentativas: 3, desde: r.desde });
  });
  it("recomeça a contagem com a janela vencida", () =>
    expect(proximoRegistro(registro(9, JANELA_MS + 1), agora)).toEqual({ tentativas: 1, desde: new Date(agora) }));
});

describe("destino depois do login", () => {
  it.each(["/", "/processos/abc", "/processos?aba=fluxo"])("aceita caminho interno %s", (c) =>
    expect(destinoSeguro(c)).toBe(c));
  it.each(["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "https://evil.com", "evil.com", "", null, 42])(
    "recusa %s",
    (c) => expect(destinoSeguro(c)).toBe("/"),
  );
});
