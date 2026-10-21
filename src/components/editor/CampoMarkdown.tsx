"use client";

import { useId, useState } from "react";
import { Markdown } from "../basicos";

export function CampoMarkdown({
  rotulo,
  ajuda,
  valor,
  aoMudar,
  placeholder,
  linhas = 5,
}: {
  rotulo: string;
  ajuda?: string;
  valor: string;
  aoMudar: (v: string) => void;
  placeholder?: string;
  linhas?: number;
}) {
  const id = useId();
  const [previa, setPrevia] = useState(false);
  return (
    <div className="campo">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <label htmlFor={previa ? undefined : id} id={`${id}-rotulo`} className="campo-rotulo" style={{ fontSize: 13, fontWeight: 600 }}>
          {rotulo}
        </label>
        <div className="visoes" style={{ padding: 2 }}>
          <button type="button" className="visao" style={{ height: 26, fontSize: 12 }} aria-pressed={!previa} onClick={() => setPrevia(false)}>
            Escrever
          </button>
          <button type="button" className="visao" style={{ height: 26, fontSize: 12 }} aria-pressed={previa} onClick={() => setPrevia(true)}>
            Visualizar
          </button>
        </div>
      </div>
      {previa ? (
        <div className="input" role="region" aria-labelledby={`${id}-rotulo`} style={{ minHeight: linhas * 24 + 18, padding: "10px 14px" }}>
          {valor.trim() ? <Markdown texto={valor} /> : <span className="suave">Nada escrito ainda.</span>}
        </div>
      ) : (
        <textarea
          id={id}
          className="textarea"
          rows={linhas}
          value={valor}
          placeholder={placeholder}
          onChange={(e) => aoMudar(e.target.value)}
        />
      )}
      {ajuda && <span className="campo-ajuda">{ajuda}</span>}
    </div>
  );
}
