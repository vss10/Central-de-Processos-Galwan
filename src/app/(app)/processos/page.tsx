import { exigirUsuario } from "@/lib/auth";
import { listarProcessos, listarSetores } from "@/lib/processos";
import { Biblioteca } from "@/components/Biblioteca";

export const metadata = { title: "Processos" };

export default async function PaginaProcessos({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const u = await exigirUsuario();
  const [processos, setores] = await Promise.all([listarProcessos(u), listarSetores()]);
  const { filtro } = await searchParams;

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <h1 className="titulo-pagina">
            Todos os <b>processos</b>
          </h1>
          <span className="marcador" />
          <p className="apoio" style={{ marginTop: 12 }}>
            Os processos do seu setor, os compartilhados com ele e os públicos para toda a Galwan.
          </p>
        </div>
      </div>
      <Biblioteca processos={processos} setores={setores} usuarioId={u.id} setorUsuario={u.setorId} filtroInicial={filtro} />
    </>
  );
}
