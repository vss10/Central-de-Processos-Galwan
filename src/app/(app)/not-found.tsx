import Link from "next/link";
import { Icone } from "@/components/Icone";

export default function NaoEncontrado() {
  return (
    <div className="vazio" style={{ marginTop: 24 }}>
      <Icone nome="busca" tamanho={28} />
      <h3>Não encontramos esta página.</h3>
      <p style={{ maxWidth: 520 }}>
        O endereço pode estar incompleto, ou o processo e a versão que você procura não existem mais. Use a busca
        (Ctrl K) para encontrá-lo pelo nome ou código.
      </p>
      <div className="grupo-botoes" style={{ justifyContent: "center", marginTop: 8 }}>
        <Link href="/processos" className="btn btn-primario">
          Ver todos os processos
        </Link>
        <Link href="/" className="btn btn-secundario">
          Ir para o início
        </Link>
      </div>
    </div>
  );
}
