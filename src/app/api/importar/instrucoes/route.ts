import { NextResponse } from "next/server";
import { getUsuarioAtual } from "@/lib/auth";
import { dataHora } from "@/lib/formatos";
import { listarProcessos, listarSetores } from "@/lib/processos";
import { textoInstrucoes } from "@/lib/importacao/instrucoes";

// Instruções para o Claude gerar o arquivo de importação, com os setores e os processos que
// esta pessoa pode encaixar como subprocesso.
export async function GET() {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });
  if (u.trocarSenha) return NextResponse.json({ erro: "Troque a senha provisória no seu perfil antes de continuar." }, { status: 403 });

  const [setores, processos] = await Promise.all([
    listarSetores(),
    listarProcessos(u, { arquivado: false }, { orderBy: { codigo: "asc" } }),
  ]);
  const texto = textoInstrucoes({
    geradoEm: dataHora(new Date()),
    setores,
    processos: processos.map((p) => ({ codigo: p.codigo, titulo: p.titulo, setor: p.setor.nome })),
  });

  return new NextResponse(texto, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": 'attachment; filename="instrucoes-importacao-central.md"',
      "Cache-Control": "private, no-store",
    },
  });
}
