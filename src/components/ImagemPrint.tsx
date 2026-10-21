"use client";

// Print dentro do texto: miniatura na largura da coluna; clique abre em tela cheia.
// Tudo em <span>, porque o Markdown coloca a imagem dentro de um parágrafo.
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { urlImagem } from "@/lib/imagens";
import { Icone } from "./Icone";
import { useCamada } from "./useCamada";

export function ImagemPrint({ chave, legenda }: { chave: string; legenda: string }) {
  const [ampliada, setAmpliada] = useState(false);
  const [falhou, setFalhou] = useState(false);

  if (falhou) {
    return (
      <span className="print print-indisponivel">
        <Icone nome="imagem" tamanho={16} /> Print indisponível
      </span>
    );
  }

  return (
    <span className="print">
      <button type="button" className="print-botao" onClick={() => setAmpliada(true)} aria-label={`Ampliar print${legenda ? `: ${legenda}` : ""}`}>
        <img src={urlImagem(chave)} alt={legenda} loading="lazy" onError={() => setFalhou(true)} />
      </button>
      {legenda && <span className="print-legenda">{legenda}</span>}
      {ampliada && createPortal(<PrintAmpliado chave={chave} legenda={legenda} aoFechar={() => setAmpliada(false)} />, document.body)}
    </span>
  );
}

function PrintAmpliado({ chave, legenda, aoFechar }: { chave: string; legenda: string; aoFechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useCamada(ref, aoFechar);
  return (
    <div ref={ref} className="print-ampliado" role="dialog" aria-modal="true" aria-label={legenda || "Print"} tabIndex={-1} onClick={aoFechar}>
      <button type="button" className="btn btn-claro btn-icone print-fechar" onClick={aoFechar} aria-label="Fechar">
        <Icone nome="fechar" />
      </button>
      <img src={urlImagem(chave)} alt={legenda} />
      {legenda && <span className="print-ampliado-legenda">{legenda}</span>}
    </div>
  );
}
