"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { estiloSetor } from "@/lib/cores";
import { chaveDaLigacao, codigosVisiveis, percursoNoMapa, type Desenho, type ProcessoNaLigacao } from "@/lib/mapa";
import { juntarComE } from "@/lib/texto";
import { Icone } from "../Icone";
import { useCamada } from "../useCamada";
import type { NoDoMapa } from "./MapaRadial";

type Ligacao = Desenho["ligacoes"][number];
// O balão de uma ligação: com `processo`, os detalhes dele; sem, a lista dos processos da ligação.
type Aberto = { ligacao: Ligacao; processo: ProcessoNaLigacao | null };

const idsDa = (l: Ligacao) => l.processos.map((p) => p.id);

// A parte do mapa que reage ao mouse: as linhas dos processos, os códigos, as caixas dos setores e o
// balão. Em cima de cada linha visível vai uma faixa invisível mais larga, que recebe o clique. Os
// códigos e o balão ficam por cima das caixas; as linhas, por baixo.
//
// Percurso em destaque: ao apontar um processo (mouse ou teclado num código) ou com o balão dele
// aberto, todas as linhas e setores por onde ele passa ficam fortes, e o resto se apaga. Numa linha
// ou no "+N", são os percursos de todos os processos daquela linha.
export function ProcessosDoMapa({
  desenho,
  setores,
}: {
  desenho: Desenho;
  setores: Record<string, NoDoMapa>; // id do setor → caixa (inclui o do centro, no mini-mapa)
}) {
  const { largura, altura } = desenho;
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [apontados, setApontados] = useState<string[] | null>(null);
  const em = (p: { x: number; y: number }) => ({ left: `${(p.x / largura) * 100}%`, top: `${(p.y / altura) * 100}%` });
  const nome = (id: string) => setores[id]?.setor.nome ?? "";
  const abrir = (ligacao: Ligacao, processo: ProcessoNaLigacao | null) =>
    setAberto((atual) =>
      atual && chaveDaLigacao(atual.ligacao) === chaveDaLigacao(ligacao) && atual.processo?.id === processo?.id ? null : { ligacao, processo },
    );
  const apontar = (ids: string[]) => ({
    onPointerEnter: () => setApontados(ids),
    onPointerLeave: () => setApontados(null),
    onFocus: () => setApontados(ids),
    onBlur: () => setApontados(null),
  });

  const emDestaque = apontados ?? (aberto ? (aberto.processo ? [aberto.processo.id] : idsDa(aberto.ligacao)) : null);
  const percurso = emDestaque ? percursoNoMapa(desenho.ligacoes, emDestaque) : null;
  // "sim": faz parte do percurso em destaque; "nao": se apaga enquanto há um percurso em destaque.
  const noPercurso = (dentro: boolean) => (percurso ? (dentro ? "sim" : "nao") : undefined);

  return (
    <>
      <svg className="mapa-linhas" viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" aria-hidden>
        {desenho.ligacoes.map((l) => (
          <g key={chaveDaLigacao(l)} data-percurso={noPercurso(Boolean(percurso?.ligacoes.has(chaveDaLigacao(l))))}>
            <path className="mapa-ligacao" d={l.caminho} />
            <path
              className="mapa-alvo"
              d={l.caminho}
              {...apontar(idsDa(l))}
              onClick={() => abrir(l, l.processos.length === 1 ? l.processos[0] : null)}
            />
          </g>
        ))}
      </svg>

      {desenho.ligacoes.map((l) => {
        const visiveis = codigosVisiveis(l.processos.length);
        const escondidos = l.processos.slice(visiveis);
        const ativa = aberto && chaveDaLigacao(aberto.ligacao) === chaveDaLigacao(l);
        return (
          <div key={chaveDaLigacao(l)} className="mapa-codigos" style={em(l.rotulo)}>
            {l.processos.slice(0, visiveis).map((p) => (
              <button
                key={p.id}
                type="button"
                className="mapa-codigo"
                data-percurso={noPercurso(Boolean(percurso?.processos.has(p.id)))}
                aria-haspopup="dialog"
                aria-expanded={Boolean(ativa && aberto?.processo?.id === p.id)}
                aria-label={`${p.codigo}, ${p.titulo}: passa por ${nome(l.a)} e ${nome(l.b)}`}
                {...apontar([p.id])}
                onClick={() => abrir(l, p)}
              >
                {p.codigo}
              </button>
            ))}
            {escondidos.length > 0 && (
              <button
                type="button"
                className="mapa-codigo mapa-codigo-mais"
                data-percurso={noPercurso(escondidos.some((p) => percurso?.processos.has(p.id)))}
                aria-haspopup="dialog"
                aria-expanded={Boolean(ativa && !aberto?.processo)}
                aria-label={`Mais ${escondidos.length} processos entre ${nome(l.a)} e ${nome(l.b)}`}
                {...apontar(idsDa(l))}
                onClick={() => abrir(l, null)}
              >
                +{escondidos.length}
              </button>
            )}
          </div>
        );
      })}

      {desenho.nos.map((p) => {
        const no = setores[p.id];
        if (!no) return null;
        return (
          <Link
            key={p.id}
            href={`/setores/${no.setor.slug}`}
            className="mapa-no"
            data-meu={no.meu || undefined}
            data-percurso={noPercurso(Boolean(percurso?.setores.has(p.id)))}
            style={{ ...em(p), ...estiloSetor(no.setor.cor) }}
          >
            {no.meu && <span className="mapa-meu">seu setor</span>}
            <span className="mapa-no-nome">{no.setor.nome}</span>
            <span className="mapa-no-resumo">{no.resumo}</span>
          </Link>
        );
      })}

      {aberto && (
        <Balao
          key={`${chaveDaLigacao(aberto.ligacao)}#${aberto.processo?.id ?? "todos"}`}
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
