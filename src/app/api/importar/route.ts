import { NextResponse } from "next/server";
import { getUsuarioAtual } from "@/lib/auth";
import {
  ErroImportacao,
  TAMANHO_MAXIMO_PACOTE,
  abrirPacote,
  guardarRascunho,
  montarRascunho,
  nomeDeOrigem,
} from "@/lib/importacao/importar";

// Recebe o arquivo de importação, confere e guarda o rascunho que o editor vai abrir.
// Erros de conteúdo voltam como lista (`erros`), para a tela mostrar todos de uma vez.
export async function POST(req: Request) {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ ok: false, erros: ["Sua sessão expirou. Entre de novo e importe outra vez."] }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const arquivo = form?.get("arquivo");
  if (!(arquivo instanceof File)) return NextResponse.json({ ok: false, erros: ["Nenhum arquivo enviado."] }, { status: 400 });
  if (arquivo.size === 0) return NextResponse.json({ ok: false, erros: ["O arquivo está vazio."] }, { status: 400 });
  if (arquivo.size > TAMANHO_MAXIMO_PACOTE) {
    return NextResponse.json({ ok: false, erros: ["O arquivo passa do limite de 100 MB."] }, { status: 413 });
  }

  try {
    const origem = nomeDeOrigem(arquivo.name);
    const pacote = abrirPacote(Buffer.from(await arquivo.arrayBuffer()));
    const importacao = await montarRascunho(u, pacote, origem);
    const chave = await guardarRascunho(u, importacao);
    return NextResponse.json({ ok: true, chave });
  } catch (erro) {
    if (erro instanceof ErroImportacao) return NextResponse.json({ ok: false, erros: erro.problemas }, { status: 422 });
    console.error("Falha ao importar processo", erro);
    return NextResponse.json({ ok: false, erros: ["Não foi possível importar agora. Tente de novo em instantes."] }, { status: 500 });
  }
}
