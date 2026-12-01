"use client";

import { useState, useTransition } from "react";
import { pedirAcesso } from "@/lib/acoes/pedidos";
import { Icone } from "../Icone";

// `jaPedido`: o aviso de que o setor da pessoa já pediu, quando a página já sabe disso.
export function PedirAcesso({ processoId, jaPedido = null, compacto = false }: { processoId: string; jaPedido?: string | null; compacto?: boolean }) {
  const [mensagem, setMensagem] = useState(jaPedido);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  if (mensagem) {
    return (
      <p className="pedido-enviado" role="status">
        <Icone nome="check" tamanho={16} /> {mensagem}
      </p>
    );
  }
  return (
    <div className="pedir-acesso">
      <button
        type="button"
        className={`btn ${compacto ? "btn-secundario btn-sm" : "btn-primario"}`}
        disabled={enviando}
        onClick={() =>
          iniciar(async () => {
            setErro(null);
            const r = await pedirAcesso(processoId);
            if (r.ok) setMensagem(r.mensagem);
            else setErro(r.erro);
          })
        }
      >
        <Icone nome="compartilhar" tamanho={16} /> {enviando ? "Enviando…" : "Pedir acesso"}
      </button>
      {erro && (
        <p className="campo-erro" role="alert">
          <Icone nome="alerta" tamanho={14} />
          {erro}
        </p>
      )}
    </div>
  );
}
