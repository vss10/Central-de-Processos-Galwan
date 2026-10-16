import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getUsuarioAtual } from "@/lib/auth";
import { podeVer } from "@/lib/permissoes";
import { lerArquivo } from "@/lib/armazenamento";

const TIPOS_TEXTO = /\.(md|markdown|txt|json|ya?ml|csv)$/i;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });

  const { id } = await params;
  const anexo = await db.anexo.findUnique({
    where: { id },
    include: { versao: { select: { processo: { include: { compartilhamentos: { select: { setorId: true } } } } } } },
  });
  if (!anexo || !anexo.arquivo || !podeVer(u, anexo.versao.processo)) {
    return NextResponse.json({ erro: "Anexo não encontrado." }, { status: 404 });
  }

  const conteudo = await lerArquivo(anexo.arquivo).catch(() => null);
  if (!conteudo) return NextResponse.json({ erro: "Arquivo indisponível no servidor." }, { status: 410 });

  const nome = anexo.arquivoNome ?? "arquivo";
  // Pré-visualização só para arquivos de texto, sempre como texto puro (nunca HTML).
  if (new URL(req.url).searchParams.get("ver") === "1" && TIPOS_TEXTO.test(nome)) {
    return new NextResponse(new Uint8Array(conteudo), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" },
    });
  }

  const ascii = nome.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return new NextResponse(new Uint8Array(conteudo), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Content-Length": String(conteudo.length),
      "X-Content-Type-Options": "nosniff",
    },
  });
}
