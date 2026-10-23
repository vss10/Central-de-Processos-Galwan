import { notFound, redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { TIPO_IMAGEM } from "@/lib/imagens";
import { podeEditar } from "@/lib/permissoes";
import { listarSetores, resumosPorIds } from "@/lib/processos";
import { EditorProcesso, type EtapaEd } from "@/components/editor/EditorProcesso";
import type { AnexoEd } from "@/components/editor/EditorAnexos";
import type { TipoAnexo, TipoEtapa } from "@/lib/tipos";

export const metadata = { title: "Registrar nova versão" };

export default async function PaginaEditar({ params }: { params: Promise<{ id: string }> }) {
  const u = await exigirUsuario();
  const { id } = await params;
  const p = await db.processo.findUnique({
    where: { id },
    include: {
      compartilhamentos: { select: { setorId: true } },
      versoes: {
        orderBy: { numero: "desc" },
        take: 1,
        include: {
          etapas: { orderBy: { ordem: "asc" }, include: { galhos: { orderBy: { ordem: "asc" } } } },
          anexos: { where: { tipo: { not: TIPO_IMAGEM } }, orderBy: { criadoEm: "asc" } },
        },
      },
    },
  });
  if (!p || !p.versoes[0]) notFound();
  if (!podeEditar(u, p) || p.arquivado) redirect(`/processos/${p.id}`);

  const v = p.versoes[0];
  const subs = await resumosPorIds(u, v.etapas.flatMap((e) => (e.subprocessoId ? [e.subprocessoId] : [])));

  // Ordenadas por posição: dentro de cada lugar (tronco ou galho) a ordem da lista é a do processo.
  const etapas: EtapaEd[] = v.etapas.map((e) => {
    const sub = e.subprocessoId ? subs.get(e.subprocessoId) : undefined;
    return {
      chave: e.id,
      tipo: (e.tipo === "DECISAO" ? "DECISAO" : sub ? "SUBPROCESSO" : "TAREFA") as TipoEtapa,
      galhoChave: e.galhoId,
      galhos: e.galhos.map((g) => ({ chave: g.id, titulo: g.titulo, descricao: g.descricao })),
      titulo: sub?.titulo ?? e.titulo,
      descricao: e.descricao,
      responsavel: e.responsavel,
      prazo: e.prazo,
      ferramentas: e.ferramentas,
      setorId: e.setorId,
      subprocessoId: sub ? e.subprocessoId : null,
      sub: sub && {
        codigo: sub.codigo,
        titulo: sub.titulo,
        setor: sub.setor,
        numeros: sub.numeros,
      },
    };
  });

  const anexos: AnexoEd[] = v.anexos.map((a) => ({
    chave: a.id,
    tipo: a.tipo as TipoAnexo,
    nome: a.nome,
    descricao: a.descricao,
    arquivo: a.arquivo,
    arquivoNome: a.arquivoNome,
    mime: a.mime,
    tamanho: a.tamanho,
    url: a.url,
    etapaChave: a.etapaId,
  }));

  return (
    <EditorProcesso
      processoId={p.id}
      codigo={p.codigo}
      numeroVersao={p.versaoAtual + 1}
      setores={await listarSetores()}
      podeEscolherSetor={false}
      inicial={{
        titulo: p.titulo,
        resumo: p.resumo,
        tags: p.tags.split(",").filter(Boolean).join(", "),
        setorId: p.setorId,
        objetivo: v.objetivo,
        gatilho: v.gatilho,
        resultado: v.resultado,
        instrucoes: v.instrucoes,
        mudancas: "",
        etapas,
        anexos,
      }}
    />
  );
}
