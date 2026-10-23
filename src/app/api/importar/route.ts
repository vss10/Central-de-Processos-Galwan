import { NextResponse } from "next/server";
import { getUsuarioAtual } from "@/lib/auth";
import { mesmaOrigem } from "@/lib/origem";
import {
  ErroImportacao,
  TAMANHO_MAXIMO_PACOTE,
  abrirPacote,
  guardarRascunho,
  montarRascunho,
  nomeDeOrigem,
} from "@/lib/importacao/importar";

const recusa = (erros: string[], status: number) => NextResponse.json({ ok: false, erros }, { status });
const LIMITE = `O arquivo passa do limite de ${TAMANHO_MAXIMO_PACOTE / 1024 / 1024} MB.`;

// Conferir uma importação grande é o momento de maior uso de memória da Central (o .zip e os
// arquivos dele ficam na memória). Uma de cada vez mantém o pico dentro do teto do container.
let importando = false;

// Recebe o arquivo de importação, confere e guarda o rascunho que o editor vai abrir.
// Erros de conteúdo voltam como lista (`erros`), para a tela mostrar todos de uma vez.
export async function POST(req: Request) {
  if (!mesmaOrigem(req)) return recusa(["Envio recusado: ele não veio da própria Central."], 403);
  const u = await getUsuarioAtual();
  if (!u) return recusa(["Sua sessão expirou. Entre de novo e importe outra vez."], 401);
  if (u.trocarSenha) return recusa(["Troque a senha provisória no seu perfil antes de importar."], 403);
  // Pelo tamanho declarado, antes de ler o corpo.
  if (Number(req.headers.get("content-length") ?? 0) > TAMANHO_MAXIMO_PACOTE + 1024 * 1024) return recusa([LIMITE], 413);
  if (importando) return recusa(["Outra importação está sendo conferida agora. Tente de novo em alguns segundos."], 429);

  importando = true;
  try {
    const form = await req.formData().catch(() => null);
    const arquivo = form?.get("arquivo");
    if (!(arquivo instanceof File)) return recusa(["Nenhum arquivo enviado."], 400);
    if (arquivo.size === 0) return recusa(["O arquivo está vazio."], 400);
    if (arquivo.size > TAMANHO_MAXIMO_PACOTE) return recusa([LIMITE], 413);

    const origem = nomeDeOrigem(arquivo.name);
    const pacote = abrirPacote(Buffer.from(await arquivo.arrayBuffer()));
    const importacao = await montarRascunho(u, pacote, origem);
    const chave = await guardarRascunho(u, importacao);
    return NextResponse.json({ ok: true, chave });
  } catch (erro) {
    if (erro instanceof ErroImportacao) return recusa(erro.problemas, 422);
    console.error("Falha ao importar processo", erro);
    return recusa(["Não foi possível importar agora. Tente de novo em instantes."], 500);
  } finally {
    importando = false;
  }
}
