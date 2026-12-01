"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { responderPedido, responderPedidoAplicacao } from "@/lib/acoes/pedidos";
import { relativo } from "@/lib/formatos";
import type { PedidoPendente } from "@/lib/pedidos";
import { Icone } from "./Icone";

export function ListaPedidos({ pedidos }: { pedidos: PedidoPendente[] }) {
  const router = useRouter();
  const [respondendo, iniciar] = useTransition();
  const [emAndamento, setEmAndamento] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");

  function responder(p: PedidoPendente, aprovar: boolean) {
    setErro(null);
    setEmAndamento(p.id);
    iniciar(async () => {
      const r = p.tipo === "APLICACAO" ? await responderPedidoAplicacao(p.id, aprovar) : await responderPedido(p.id, aprovar);
      setEmAndamento(null);
      if (!r.ok) return setErro(r.erro);
      setAnuncio(aprovar ? `Acesso liberado para o setor ${p.setor.nome}.` : `Pedido do setor ${p.setor.nome} recusado.`);
      router.refresh();
    });
  }

  return (
    <>
      <p className="sr-only" role="status">
        {anuncio}
      </p>
      {erro && (
        <div className="aviso erro" role="alert">
          <Icone nome="alerta" /> {erro}
        </div>
      )}
      <ul className="lista-pedidos">
        {pedidos.map((p) => (
          <li key={p.id} className="pedido">
            <div className="pedido-texto">
              <p>
                <b>{p.solicitante.nome}</b> pediu acesso para o setor <b>{p.setor.nome}</b>
              </p>
              <p className="suave">
                <Link href={p.alvo.href}>{p.alvo.titulo}</Link>{" "}
                · {relativo(p.criadoEm)}
              </p>
            </div>
            <div className="grupo-botoes pedido-acoes">
              <button type="button" className="btn btn-fantasma btn-sm" disabled={respondendo} onClick={() => responder(p, false)}>
                Recusar
              </button>
              <button type="button" className="btn btn-primario btn-sm" disabled={respondendo} onClick={() => responder(p, true)}>
                <Icone nome="check" tamanho={16} /> {emAndamento === p.id ? "Liberando…" : `Liberar para ${p.setor.nome}`}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
