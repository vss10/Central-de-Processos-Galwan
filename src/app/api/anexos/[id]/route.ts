import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getUsuarioAtual } from "@/lib/auth";
import { podeVer } from "@/lib/permissoes";
import { caminhoDoArquivo } from "@/lib/armazenamento";

const TIPOS_TEXTO = /\.(md|markdown|txt|json|ya?ml|csv)$/i;
// A pré-visualização mostra o começo do arquivo; o resto se vê baixando.
const BYTES_PREVIA = 1024 * 1024;

// O arquivo vai em partes, direto do disco: um anexo de 50 MB não precisa caber na memória
// do container para cada pessoa que baixa.
const emPartes = (caminho: string, fim?: number) =>
  Readable.toWeb(createReadStream(caminho, fim === undefined ? {} : { end: fim })) as ReadableStream<Uint8Array>;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });
  if (u.trocarSenha) return NextResponse.json({ erro: "Troque a senha provisória no seu perfil antes de continuar." }, { status: 403 });

  const { id } = await params;
  const anexo = await db.anexo.findUnique({
    where: { id },
    include: { versao: { select: { processo: { include: { compartilhamentos: { select: { setorId: true } } } } } } },
  });
  if (!anexo || !anexo.arquivo || !podeVer(u, anexo.versao.processo)) {
    return NextResponse.json({ erro: "Anexo não encontrado." }, { status: 404 });
  }

  const caminho = caminhoDoArquivo(anexo.arquivo);
  const info = await stat(caminho).catch(() => null);
  if (!info) return NextResponse.json({ erro: "Arquivo indisponível no servidor." }, { status: 410 });

  const nome = anexo.arquivoNome ?? "arquivo";
  // Pré-visualização só para arquivos de texto, sempre como texto puro (nunca HTML).
  if (new URL(req.url).searchParams.get("ver") === "1" && TIPOS_TEXTO.test(nome)) {
    return new NextResponse(emPartes(caminho, Math.max(0, Math.min(info.size, BYTES_PREVIA) - 1)), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
    });
  }

  const ascii = nome.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return new NextResponse(emPartes(caminho), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Content-Length": String(info.size),
      "X-Content-Type-Options": "nosniff",
      // Quem perde o acesso não continua com o arquivo guardado no navegador.
      "Cache-Control": "private, no-store",
    },
  });
}
