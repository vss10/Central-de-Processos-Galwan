"use client";

import { startTransition, useState, useTransition } from "react";
import { confirmarRevisao, mudarPrazoRevisao } from "@/lib/acoes/revisoes";
import { MAXIMO_MESES } from "@/lib/revisoes";
import type { Resultado } from "@/lib/tipos";
import { Icone } from "../Icone";

const semServidor = () => ({ ok: false as const, erro: "Não foi possível falar com o servidor. Tente de novo." });

// "Continua igual": conta como revisão sem registrar versão. A página volta atualizada pela ação.
export function ConfirmarRevisao({ processoId, primario = false }: { processoId: string; primario?: boolean }) {
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  function confirmar() {
    setErro(null);
    iniciar(async () => {
      const r: Resultado = await confirmarRevisao(processoId).catch(semServidor);
      startTransition(() => {
        if (!r.ok) setErro(r.erro);
      });
    });
  }
  return (
    <>
      <button type="button" className={`btn btn-sm ${primario ? "btn-primario" : "btn-secundario"}`} onClick={confirmar} disabled={pendente}>
        <Icone nome="check" tamanho={16} /> {pendente ? "Confirmando…" : "Confirmar que continua igual"}
      </button>
      {erro && (
        <span className="aviso erro revisao-erro" role="alert">
          <Icone nome="alerta" tamanho={16} /> {erro}
        </span>
      )}
    </>
  );
}

// De quantos em quantos meses revisar: qualquer número de 1 a 120, ou "não revisar".
export function PrazoRevisao({ processoId, meses }: { processoId: string; meses: number | null }) {
  const [texto, setTexto] = useState(String(meses ?? 12));
  const [naoRevisar, setNaoRevisar] = useState(meses === null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  const [pendente, iniciar] = useTransition();
  const pedido = naoRevisar ? null : Number(texto);
  const mudou = pedido !== meses;

  function salvar() {
    setErro(null);
    setSalvo(false);
    if (pedido !== null && (!texto.trim() || !Number.isInteger(pedido))) {
      setErro("Digite um número inteiro de meses.");
      return;
    }
    iniciar(async () => {
      const r: Resultado = await mudarPrazoRevisao(processoId, pedido).catch(semServidor);
      startTransition(() => {
        if (r.ok) setSalvo(true);
        else setErro(r.erro);
      });
    });
  }

  return (
    <div className="revisao-prazo">
      <div className="revisao-prazo-linha">
        <label htmlFor={`prazo-${processoId}`}>Revisar a cada</label>
        <input
          id={`prazo-${processoId}`}
          className="input revisao-meses"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAXIMO_MESES}
          step={1}
          value={texto}
          disabled={naoRevisar}
          onChange={(e) => {
            setTexto(e.target.value);
            setSalvo(false);
          }}
        />
        <span>{pedido === 1 ? "mês" : "meses"}</span>
        <label className="revisao-nao">
          <input
            type="checkbox"
            checked={naoRevisar}
            onChange={(e) => {
              setNaoRevisar(e.target.checked);
              setSalvo(false);
            }}
          />{" "}
          Não revisar
        </label>
        {mudou && (
          <button type="button" className="btn btn-secundario btn-sm" onClick={salvar} disabled={pendente}>
            {pendente ? "Salvando…" : "Salvar prazo"}
          </button>
        )}
      </div>
      {salvo && !mudou && (
        <p className="campo-ajuda" role="status">
          Prazo salvo.
        </p>
      )}
      {erro && (
        <p className="aviso erro" role="alert">
          <Icone nome="alerta" tamanho={16} /> {erro}
        </p>
      )}
    </div>
  );
}
