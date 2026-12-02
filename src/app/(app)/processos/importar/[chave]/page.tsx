import Link from "next/link";
import { exigirUsuario } from "@/lib/auth";
import { aplicacoesParaVincular } from "@/lib/aplicacoes";
import { lerRascunho } from "@/lib/importacao/importar";
import { listarSetores, resumosPorIds } from "@/lib/processos";
import { Vazio } from "@/components/basicos";
import { EditorProcesso, type EtapaEd } from "@/components/editor/EditorProcesso";

export const metadata = { title: "Revisar processo importado" };

export default async function PaginaRevisarImportacao({ params }: { params: Promise<{ chave: string }> }) {
  const u = await exigirUsuario();
  const { chave } = await params;
  const importacao = await lerRascunho(u, chave);

  if (!importacao) {
    return (
      <Vazio titulo="Esta importação não está mais disponível.">
        <p>O rascunho de uma importação vale por 24 horas e só abre para quem enviou o arquivo. Envie o arquivo de novo.</p>
        <Link href="/processos/importar" className="btn btn-primario">
          Importar processo
        </Link>
      </Vazio>
    );
  }

  const { rascunho } = importacao;
  // Os dados de exibição dos subprocessos são calculados agora, com a permissão de quem abre.
  const subs = await resumosPorIds(u, rascunho.etapas.flatMap((e) => (e.subprocessoId ? [e.subprocessoId] : [])));
  const etapas: EtapaEd[] = rascunho.etapas.map((e) => {
    const sub = e.subprocessoId ? subs.get(e.subprocessoId) : undefined;
    return sub ? { ...e, titulo: sub.titulo, sub: { codigo: sub.codigo, titulo: sub.titulo, setor: sub.setor, numeros: sub.numeros } } : e;
  });

  return (
    <EditorProcesso
      processoId={null}
      codigo={null}
      numeroVersao={1}
      setores={await listarSetores()}
      aplicacoes={await aplicacoesParaVincular(u)}
      podeEscolherSetor={u.papel === "ADMIN"}
      inicial={{ ...rascunho, aplicacoes: [], etapas }}
      importacao={{ origem: importacao.origem, avisos: importacao.avisos }}
    />
  );
}
