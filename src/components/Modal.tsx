"use client";

import { useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icone } from "./Icone";
import { useCamada } from "./useCamada";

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
  useCamada(ref, aoFechar);

  // No body, longe de qualquer ancestral com transform ou contain, que passaria a cortar o fundo fixo.
  return createPortal(
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div ref={ref} className={`modal${largo ? " largo" : ""}`} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}>
        <div className="modal-cabeca">
          <h2>{titulo}</h2>
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} data-fechar aria-label="Fechar">
            <Icone nome="fechar" />
          </button>
        </div>
        <div className="modal-corpo">{children}</div>
        {rodape && <div className="modal-pe">{rodape}</div>}
      </div>
    </div>,
    document.body,
  );
}
