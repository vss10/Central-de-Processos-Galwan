import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getUsuarioAtual } from "@/lib/auth";
import { SemEspaco, TAMANHO_MAXIMO, conferirEspaco, guardarArquivo } from "@/lib/armazenamento";
import { mesmaOrigem } from "@/lib/origem";

// Folga para o envelope do formulário em volta do arquivo.
const FOLGA_FORMULARIO = 1024 * 1024;

export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return NextResponse.json({ erro: "Envio recusado: ele não veio da própria Central." }, { status: 403 });
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });
  if (u.trocarSenha) return NextResponse.json({ erro: "Troque a senha provisória no seu perfil antes de continuar." }, { status: 403 });
  // Pelo tamanho declarado, antes de ler o corpo.
  if (Number(req.headers.get("content-length") ?? 0) > TAMANHO_MAXIMO + FOLGA_FORMULARIO) {
    return NextResponse.json({ erro: "O arquivo passa do limite de 50 MB." }, { status: 413 });
  }

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) return NextResponse.json({ erro: "Nenhum arquivo enviado." }, { status: 400 });
  if (arquivo.size === 0) return NextResponse.json({ erro: "O arquivo está vazio." }, { status: 400 });
  if (arquivo.size > TAMANHO_MAXIMO) {
    return NextResponse.json({ erro: "O arquivo passa do limite de 50 MB." }, { status: 413 });
  }
  try {
    await conferirEspaco(arquivo.size, u.id);
  } catch (erro) {
    if (erro instanceof SemEspaco) return NextResponse.json({ erro: erro.message }, { status: 507 });
    throw erro;
  }

  const chave = await guardarArquivo(Buffer.from(await arquivo.arrayBuffer()));
  const nome = arquivo.name.slice(0, 260) || "arquivo";
  const mime = arquivo.type || "application/octet-stream";
  await db.upload.create({ data: { chave, nome, mime, tamanho: arquivo.size, usuarioId: u.id } });

  return NextResponse.json({ chave, nome, mime, tamanho: arquivo.size });
}
