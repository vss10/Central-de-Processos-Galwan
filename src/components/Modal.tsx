"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icone } from "./Icone";

export function Modal({
  titulo,
  aoFechar,
  children,
  rodape,
  largo = false,
}: {
  titulo: string;
  aoFechar: () => void;
  children: ReactNode;
  rodape?: ReactNode;
  largo?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    const primeiro = ref.current?.querySelector<HTMLElement>("input, select, textarea, button:not([data-fechar])");
    primeiro?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    document.addEventListener("keydown", tecla);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = "";
      anterior?.focus();
    };
  }, [aoFechar]);

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div ref={ref} className={`modal${largo ? " largo" : ""}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="modal-cabeca">
          <h2>{titulo}</h2>
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} data-fechar aria-label="Fechar">
            <Icone nome="fechar" />
          </button>
        </div>
        <div className="modal-corpo">{children}</div>
        {rodape && <div className="modal-pe">{rodape}</div>}
      </div>
    </div>
  );
}
