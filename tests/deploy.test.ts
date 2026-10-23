// Regras da publicação na VPS que um descuido quebraria sem ninguém ver. A VPS não tem firewall:
// uma porta publicada fora do 127.0.0.1 fica aberta na internet, sem o Apache na frente.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ipDoCliente } from "@/lib/limite-login";

const ler = (...partes: string[]) => readFileSync(path.join(__dirname, "..", ...partes), "utf8");

// As linhas de cada bloco `ports:` do compose.yml.
function portasPublicadas(compose: string) {
  const portas: string[] = [];
  let recuo: number | null = null;
  for (const linha of compose.split(/\r?\n/)) {
    const m = /^(\s*)ports:\s*$/.exec(linha);
    if (m) {
      recuo = m[1].length;
      continue;
    }
    if (recuo === null) continue;
    const item = /^(\s*)-\s*"?([^"#]+?)"?\s*$/.exec(linha);
    if (item && item[1].length > recuo) portas.push(item[2]);
    else if (linha.trim()) recuo = null;
  }
  return portas;
}

describe("publicação na VPS", () => {
  const compose = ler("compose.yml");

  it("o compose só publica portas no 127.0.0.1", () => {
    const portas = portasPublicadas(compose);
    expect(portas.length).toBeGreaterThan(0);
    for (const p of portas) expect(p, p).toMatch(/^127\.0\.0\.1:/);
  });

  it("o Apache encaminha para a mesma porta que o compose publica", () => {
    const padrao = /127\.0\.0\.1:\$\{APP_PORT:-(\d+)\}/.exec(compose)?.[1];
    expect(padrao).toBe("8002");
    const apache = ler("deploy", "apache", "ssl", "processos.galwan.com.br.conf");
    const destinos = [...apache.matchAll(/http:\/\/127\.0\.0\.1:(\d+)\//g)].map((m) => m[1]);
    expect(destinos.length).toBeGreaterThan(0);
    expect(new Set(destinos)).toEqual(new Set([padrao]));
  });

  it("os envios de arquivo não passam pelo middleware, e o Apache deixa passar os 50 MB", () => {
    // Com middleware, o Next copia o corpo inteiro para a memória antes de qualquer checagem:
    // um envio grande sem login derrubaria a Central.
    expect(ler("src", "middleware.ts")).toMatch(/\|api\/upload\|api\/importar\)/);
    expect(ler("next.config.ts")).not.toMatch(/middlewareClientMaxBodySize/);
    const apache = ler("deploy", "apache", "ssl", "processos.galwan.com.br.conf");
    const grande = /<LocationMatch "\^\/api\/\(upload\|importar\)\$">\s*LimitRequestBody (\d+)/.exec(apache)?.[1];
    expect(Number(grande)).toBeGreaterThan(50 * 1024 * 1024);
    expect(Number(grande)).toBeLessThan(60 * 1024 * 1024);
  });

  it("o container roda com um usuário que não existe na VPS e com tetos de memória e disco em memória", () => {
    expect(ler("Dockerfile")).toMatch(/^USER 10001:10001$/m);
    expect(compose).toMatch(/user: "10001:10001"/);
    expect(compose).toMatch(/mem_limit: 1g/);
    for (const area of ["/tmp", "/app/.next/cache", "/app/.next/server/route-cache"]) {
      expect(compose, area).toMatch(new RegExp(`- ${area.replace(/[/.]/g, "\\$&")}:size=\\d+m`));
    }
  });

  it("o serviço do systemd sobe o compose da pasta de produção, sem migrar", () => {
    const servico = ler("deploy", "systemd", "central-prod.service");
    expect(servico).toMatch(/^WorkingDirectory=\/srv\/central\/prod$/m);
    // Os comentários explicam por que não migra; o que vale são as linhas de comando.
    const semComentarios = servico.replace(/^#.*$/gm, "");
    expect(semComentarios).not.toMatch(/migrar|migrate/i);
  });
});

describe("IP de quem faz login", () => {
  it("vale o último item do X-Forwarded-For, que é o que o Apache acrescenta", () => {
    expect(ipDoCliente("1.2.3.4", null)).toBe("1.2.3.4");
    expect(ipDoCliente("10.0.0.1, 200.1.2.3", null)).toBe("200.1.2.3");
    expect(ipDoCliente(" inventado , 200.1.2.3 ", "9.9.9.9")).toBe("200.1.2.3");
  });

  it("sem X-Forwarded-For, usa o X-Real-IP; sem nenhum, não há IP", () => {
    expect(ipDoCliente(null, "9.9.9.9")).toBe("9.9.9.9");
    expect(ipDoCliente("", " ")).toBeNull();
    expect(ipDoCliente(null, null)).toBeNull();
  });
});
