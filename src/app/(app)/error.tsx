"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Icone } from "@/components/Icone";

export default function ErroPagina({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="vazio pagina-aviso" role="alert">
      <Icone nome="alerta" tamanho={28} />
      <h3>Não foi possível abrir esta página.</h3>
      <p>
        Pode ser uma falha momentânea do servidor. Tente de novo; se continuar, avise o administrador da Central
        {error.digest ? (
          <>
            {" "}
            informando o código <code>{error.digest}</code>
          </>
        ) : null}
        .
      </p>
      <div className="grupo-botoes">
        <button type="button" className="btn btn-primario" onClick={reset}>
          <Icone nome="reiniciar" tamanho={16} /> Tentar de novo
        </button>
        <Link href="/" className="btn btn-secundario">
          Ir para o início
        </Link>
      </div>
    </div>
  );
}
