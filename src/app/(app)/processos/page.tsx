import { exigirUsuario } from "@/lib/auth";
import { listarProcessos, listarSetores } from "@/lib/processos";
import { Biblioteca } from "@/components/Biblioteca";
import { CabecalhoPagina } from "@/components/basicos";

export const metadata = { title: "Processos" };

export default async function PaginaProcessos({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string; setores?: string }>;
}) {
  const u = await exigirUsuario();
  const [processos, setores] = await Promise.all([listarProcessos(u, {}, { comRestritos: true }), listarSetores()]);
  const { filtro, setores: setoresIniciais } = await searchParams;

  return (
    <>
      <CabecalhoPagina
        titulo={
          <>
            Todos os <b>processos</b>
          </>
        }
        apoio="Os processos do seu setor, os compartilhados com ele e os abertos para toda a Galwan. Os de outros setores aparecem com cadeado: abra para pedir acesso."
      />
      <Biblioteca
        processos={processos}
        setores={setores}
        usuarioId={u.id}
        setorUsuario={u.setorId}
        filtroInicial={filtro}
        setoresIniciais={setoresIniciais}
      />
    </>
  );
}
