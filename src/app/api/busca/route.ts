import { NextResponse } from "next/server";
import { getUsuarioAtual } from "@/lib/auth";
import { listarProcessos } from "@/lib/processos";

// Lista enxuta de tudo que a pessoa vê e, com cadeado, do que ela sabe que existe; o filtro
// acontece no navegador (instantâneo e sem acento).
export async function GET() {
  const u = await getUsuarioAtual();
  if (!u) return NextResponse.json({ erro: "Sessão expirada." }, { status: 401 });
  if (u.trocarSenha) return NextResponse.json({ erro: "Troque a senha provisória no seu perfil antes de continuar." }, { status: 403 });
  const processos = await listarProcessos(u, {}, { comRestritos: true });
  return NextResponse.json(
    processos.map((p) => ({
      id: p.id,
      codigo: p.codigo,
      titulo: p.titulo,
      resumo: p.resumo,
      tags: p.tags,
      setor: p.setor,
      arquivado: p.arquivado,
      versao: p.versao,
      numeros: p.numeros,
      restrito: p.restrito,
    })),
  );
}
