import { exigirUsuario } from "@/lib/auth";
import { aplicacoesParaVincular } from "@/lib/aplicacoes";
import { listarSetores } from "@/lib/processos";
import { EditorProcesso } from "@/components/editor/EditorProcesso";

export const metadata = { title: "Documentar processo" };

export default async function PaginaNovoProcesso() {
  const u = await exigirUsuario();
  const [setores, aplicacoes] = await Promise.all([listarSetores(), aplicacoesParaVincular(u)]);

  return (
    <EditorProcesso
      processoId={null}
      codigo={null}
      numeroVersao={1}
      setores={setores}
      aplicacoes={aplicacoes}
      podeEscolherSetor={u.papel === "ADMIN"}
      inicial={{
        titulo: "",
        resumo: "",
        tags: "",
        setorId: u.setorId,
        objetivo: "",
        gatilho: "",
        resultado: "",
        instrucoes: "",
        mudancas: "",
        aplicacoes: [],
        etapas: [],
        anexos: [],
      }}
    />
  );
}
