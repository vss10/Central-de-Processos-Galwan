import Link from "next/link";

// Endereços fora das páginas do sistema (sem a barra lateral).
export default function NaoEncontrado() {
  return (
    <main className="pagina-solta">
      <img src="/marca/logo-galwan.png" alt="Galwan" width={150} />
      <div className="vazio" style={{ marginTop: 32 }}>
        <h3>Não encontramos esta página.</h3>
        <p>O endereço pode estar incompleto ou ter mudado.</p>
        <Link href="/" className="btn btn-primario" style={{ marginTop: 8 }}>
          Ir para a Central de Processos
        </Link>
      </div>
    </main>
  );
}
