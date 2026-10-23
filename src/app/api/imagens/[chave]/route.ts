import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getUsuarioAtual } from "@/lib/auth";
import { podeVer } from "@/lib/permissoes";
import { CHAVE_ARQUIVO, lerArquivo } from "@/lib/armazenamento";
import { TIPO_IMAGEM, tipoDaImagem } from "@/lib/imagens";

const naoEncontrado = () => NextResponse.json({ erro: "Imagem não encontrada." }, { status: 404 });

export async function GET(_req: Request, { params }: { params: Promise<{ chave: string }> }) {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });
  if (u.trocarSenha) return NextResponse.json({ erro: "Troque a senha provisória no seu perfil antes de continuar." }, { status: 403 });

  const { chave } = await params;
  if (!CHAVE_ARQUIVO.test(chave)) return naoEncontrado();

  // Vale se o print está em algum processo que a pessoa pode ver, ou se foi ela quem acabou de
  // enviá-lo (pré-visualização no editor, antes de salvar).
  const anexos = await db.anexo.findMany({
    where: { arquivo: chave, tipo: TIPO_IMAGEM },
    select: { versao: { select: { processo: { include: { compartilhamentos: { select: { setorId: true } } } } } } },
  });
  const liberado =
    anexos.some((a) => podeVer(u, a.versao.processo)) ||
    !!(await db.upload.findFirst({ where: { chave, usuarioId: u.id }, select: { chave: true } }));
  if (!liberado) return naoEncontrado();

  const conteudo = await lerArquivo(chave).catch(() => null);
  if (!conteudo) return naoEncontrado();
  const tipo = tipoDaImagem(conteudo);
  if (!tipo) return naoEncontrado();

  // Sem copiar: o Buffer já é um Uint8Array sobre a mesma memória.
  return new NextResponse(new Uint8Array(conteudo.buffer, conteudo.byteOffset, conteudo.byteLength), {
    headers: {
      "Content-Type": tipo,
      "Content-Length": String(conteudo.length),
      "Content-Disposition": "inline",
      // O arquivo de uma chave nunca muda; "private" porque depende de quem está vendo.
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
