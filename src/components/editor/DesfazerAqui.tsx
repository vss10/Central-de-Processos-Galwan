"use client";

// Faixa que fica no lugar do que foi removido (etapa, print, anexo), com o foco no "Desfazer":
// quem removeu continua no mesmo ponto da página e desfaz sem ir procurar um aviso.
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Icone } from "../Icone";

export function DesfazerAqui({
  texto,
  aoDesfazer,
  aoDispensar,
}: {
  texto: ReactNode;
  aoDesfazer: () => void;
  aoDispensar: () => void;
}) {
  const id = useId();
  const botao = useRef<HTMLButtonElement>(null);

  // O que tinha o foco (o menu da etapa, o botão Remover) acabou de sair da tela.
  useEffect(() => botao.current?.focus(), []);

  return (
    <div className="desfazer-aqui">
      <Icone nome="lixeira" tamanho={16} />
      <span id={id}>{texto}</span>
      <button ref={botao} type="button" className="btn btn-secundario btn-sm" onClick={aoDesfazer} aria-describedby={id}>
        Desfazer
      </button>
      <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoDispensar} aria-label="Dispensar aviso">
        <Icone nome="fechar" tamanho={14} />
      </button>
    </div>
  );
}
