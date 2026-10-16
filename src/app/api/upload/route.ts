import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getUsuarioAtual } from "@/lib/auth";
import { TAMANHO_MAXIMO, guardarArquivo } from "@/lib/armazenamento";

export async function POST(req: Request) {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  if (arquivo.size === 0) return NextResponse.json({ erro: "O arquivo está vazio." }, { status: 400 });
  if (arquivo.size > TAMANHO_MAXIMO) {
    return NextResponse.json({ erro: "O arquivo passa do limite de 50 MB." }, { status: 413 });
  }

  const chave = await guardarArquivo(Buffer.from(await arquivo.arrayBuffer()));
  const nome = arquivo.name.slice(0, 260) || "arquivo";
  const mime = arquivo.type || "application/octet-stream";
  await db.upload.create({ data: { chave, nome, mime, tamanho: arquivo.size, usuarioId: u.id } });

  return NextResponse.json({ chave, nome, mime, tamanho: arquivo.size });
}
