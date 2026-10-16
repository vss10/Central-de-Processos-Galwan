import { exigirUsuario } from "@/lib/auth";
import { listarSetores } from "@/lib/processos";
import { EditorProcesso } from "@/components/editor/EditorProcesso";

export const metadata = { title: "Documentar processo" };

export default async function PaginaNovoProcesso() {
  const u = await exigirUsuario();
  const setores = await listarSetores();

  return (
    <EditorProcesso
      processoId={null}
      codigo={null}
      numeroVersao={1}
      setores={setores}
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
        etapas: [],
        anexos: [],
      }}
    />
  );
}
