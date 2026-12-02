"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { codigosVisiveis, type Desenho, type ProcessoNaLigacao } from "@/lib/mapa";
import { juntarComE } from "@/lib/texto";
import { Icone } from "../Icone";
import { useCamada } from "../useCamada";

type Ligacao = Desenho["ligacoes"][number];
// O balão de uma ligação: com `processo`, os detalhes dele; sem, a lista dos processos da ligação.
type Aberto = { ligacao: Ligacao; processo: ProcessoNaLigacao | null };

const chaveDa = (l: Ligacao) => `${l.a}|${l.b}`;

// As linhas clicáveis, os códigos e o balão. Fica por baixo das caixas dos setores (que vêm depois
// no HTML), e os códigos e o balão, por cima. As linhas visíveis continuam no SVG do MapaRadial;
// aqui vai uma faixa invisível mais larga em cima de cada uma, que recebe o clique.
export function ProcessosDoMapa({
  desenho,
  nomes,
}: {
  desenho: Desenho;
  nomes: Record<string, string>; // id do setor → nome
}) {
  const { largura, altura } = desenho;
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const em = (p: { x: number; y: number }) => ({ left: `${(p.x / largura) * 100}%`, top: `${(p.y / altura) * 100}%` });
  const nome = (id: string) => nomes[id] ?? "";
  const abrir = (ligacao: Ligacao, processo: ProcessoNaLigacao | null) =>
    setAberto((atual) => (atual && chaveDa(atual.ligacao) === chaveDa(ligacao) && atual.processo?.id === processo?.id ? null : { ligacao, processo }));

  return (
    <>
      <svg className="mapa-alvos" viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" aria-hidden>
        {desenho.ligacoes.map((l) => (
          <path
            key={chaveDa(l)}
            className="mapa-alvo"
            d={l.caminho}
            data-ativa={(aberto && chaveDa(aberto.ligacao) === chaveDa(l)) || undefined}
            onClick={() => abrir(l, l.processos.length === 1 ? l.processos[0] : null)}
          />
        ))}
      </svg>

      {desenho.ligacoes.map((l) => {
        const visiveis = codigosVisiveis(l.processos.length);
        const ativa = aberto && chaveDa(aberto.ligacao) === chaveDa(l);
        return (
          <div key={chaveDa(l)} className="mapa-codigos" style={em(l.rotulo)}>
            {l.processos.slice(0, visiveis).map((p) => (
              <button
                key={p.id}
                type="button"
                className="mapa-codigo"
                aria-haspopup="dialog"
                aria-expanded={Boolean(ativa && aberto?.processo?.id === p.id)}
                aria-label={`${p.codigo}, ${p.titulo}: passa por ${nome(l.a)} e ${nome(l.b)}`}
                onClick={() => abrir(l, p)}
              >
                {p.codigo}
              </button>
            ))}
            {l.processos.length > visiveis && (
              <button
                type="button"
                className="mapa-codigo mapa-codigo-mais"
                aria-haspopup="dialog"
                aria-expanded={Boolean(ativa && !aberto?.processo)}
                aria-label={`Mais ${l.processos.length - visiveis} processos entre ${nome(l.a)} e ${nome(l.b)}`}
                onClick={() => abrir(l, null)}
              >
                +{l.processos.length - visiveis}
              </button>
            )}
          </div>
        );
      })}

      {aberto && (
        <Balao
          key={`${chaveDa(aberto.ligacao)}#${aberto.processo?.id ?? "todos"}`}
          aberto={aberto}
          nome={nome}
          posicao={em(aberto.ligacao.rotulo)}
          lado={aberto.ligacao.rotulo.x > largura * 0.55 ? "esquerda" : "direita"}
          aoFechar={() => setAberto(null)}
        />
      )}
    </>
  );
}

function Balao({
  aberto,
  nome,
  posicao,
  lado,
  aoFechar,
}: {
  aberto: Aberto;
  nome: (id: string) => string;
  posicao: { left: string; top: string };
  lado: "esquerda" | "direita";
  aoFechar: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { ligacao, processo } = aberto;
  const entre = `${nome(ligacao.a)} e ${nome(ligacao.b)}`;
  useCamada(ref, aoFechar, { focoInicial: "[data-foco]", travarRolagem: false });

  // Clique fora fecha. Num código ou numa linha, quem decide é o clique deles: o mesmo fecha, outro
  // troca o balão.
  useEffect(() => {
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Element;
      if (ref.current?.contains(alvo) || alvo.closest?.(".mapa-codigo, .mapa-alvo")) return;
      aoFechar();
    };
    document.addEventListener("pointerdown", fora, true);
    return () => document.removeEventListener("pointerdown", fora, true);
  }, [aoFechar]);

  return (
    <div
      ref={ref}
      className="mapa-balao"
      data-lado={lado}
      style={posicao}
      role="dialog"
      aria-label={processo ? `${processo.codigo}, ${processo.titulo}` : `Processos entre ${entre}`}
      tabIndex={-1}
    >
      <div className="mapa-balao-topo">
        {processo ? <span className="codigo">{processo.codigo}</span> : <span className="rotulo">Processos entre {entre}</span>}
        <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} aria-label="Fechar" data-fechar>
          <Icone nome="fechar" tamanho={16} />
        </button>
      </div>
      {processo ? (
        <>
          <h3 className="mapa-balao-titulo">{processo.titulo}</h3>
          <p className="mapa-balao-meta">Do setor {nome(processo.dono)}</p>
          {processo.resumo && <p className="mapa-balao-resumo">{processo.resumo}</p>}
          {processo.setores.length > 1 && <p className="mapa-balao-meta">Passa por {juntarComE(processo.setores)}</p>}
          <Link href={`/processos/${processo.id}`} className="btn btn-primario btn-sm mapa-balao-abrir" data-foco>
            Abrir processo
          </Link>
        </>
      ) : (
        <ul className="mapa-balao-lista">
          {ligacao.processos.map((p, i) => (
            <li key={p.id}>
              <span className="codigo">{p.codigo}</span>
              <div>
                <strong>{p.titulo}</strong>
                {p.resumo && <p className="mapa-balao-resumo mapa-balao-resumo-curto">{p.resumo}</p>}
              </div>
              <Link href={`/processos/${p.id}`} className="btn btn-fantasma btn-sm" data-foco={i === 0 || undefined}>
                Abrir<span className="sr-only"> {p.codigo}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
