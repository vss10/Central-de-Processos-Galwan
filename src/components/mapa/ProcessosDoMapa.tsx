"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { estiloSetor } from "@/lib/cores";
import { chaveDaLigacao, chaveDoRamo, codigosVisiveis, percursoNoMapa, type Desenho, type ProcessoNaLigacao } from "@/lib/mapa";
import { juntarComE } from "@/lib/texto";
import { Icone } from "../Icone";
import { useCamada } from "../useCamada";
import type { NoDoMapa } from "./MapaRadial";
import { useZoomDoMapa } from "./ZoomDoMapa";

// Uma linha com a pilha de códigos: a ligação entre dois setores ou o ramo de um setor só.
type Grupo = {
  chave: string;
  ramo: boolean;
  processos: ProcessoNaLigacao[];
  caminho: string;
  rotulo: { x: number; y: number };
  onde: string; // "passa por Obra e Financeiro" ou "fica só no setor Financeiro", para o leitor de tela
  titulo: string; // título do balão com a lista
};
// O balão de um grupo: com `processo`, os detalhes dele; sem, a lista dos processos do grupo.
type Aberto = { grupo: Grupo; processo: ProcessoNaLigacao | null };

const idsDo = (g: Grupo) => g.processos.map((p) => p.id);

// A parte do mapa que reage ao mouse: as linhas dos processos, os ramos, os códigos, as caixas dos
// setores e o balão. Em cima de cada linha visível vai uma faixa invisível mais larga, que recebe o
// clique. Os códigos e o balão ficam por cima das caixas; as linhas, por baixo.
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
  // Com zoom (o Início), mexer no zoom ou arrastar fecha o balão, que se desenha fora do palco.
  const zoom = useZoomDoMapa();
  const versaoDoZoom = zoom?.versao;
  useEffect(() => setAberto(null), [versaoDoZoom]);
  const em = (p: { x: number; y: number }) => ({ left: `${(p.x / largura) * 100}%`, top: `${(p.y / altura) * 100}%` });
  const nome = (id: string) => setores[id]?.setor.nome ?? "";
  const grupos: Grupo[] = [
    ...desenho.ligacoes.map((l) => ({
      chave: chaveDaLigacao(l),
      ramo: false,
      processos: l.processos,
      caminho: l.caminho,
      rotulo: l.rotulo,
      onde: `passa por ${nome(l.a)} e ${nome(l.b)}`,
      titulo: `Processos entre ${nome(l.a)} e ${nome(l.b)}`,
    })),
    ...desenho.ramos.map((r) => ({
      chave: chaveDoRamo(r),
      ramo: true,
      processos: r.processos,
      caminho: r.caminho,
      rotulo: r.rotulo,
      onde: `fica só no setor ${nome(r.setor)}`,
      titulo: `Processos só do setor ${nome(r.setor)}`,
    })),
  ];
  const abrir = (grupo: Grupo, processo: ProcessoNaLigacao | null) =>
    setAberto((atual) => (atual && atual.grupo.chave === grupo.chave && atual.processo?.id === processo?.id ? null : { grupo, processo }));
  const apontar = (ids: string[]) => ({
    onPointerEnter: () => setApontados(ids),
    onPointerLeave: () => setApontados(null),
    onFocus: () => setApontados(ids),
    onBlur: () => setApontados(null),
  });

  const emDestaque = apontados ?? (aberto ? (aberto.processo ? [aberto.processo.id] : idsDo(aberto.grupo)) : null);
  const percurso = emDestaque ? percursoNoMapa(desenho.ligacoes, emDestaque, desenho.ramos) : null;
  // "sim": faz parte do percurso em destaque; "nao": se apaga enquanto há um percurso em destaque.
  const noPercurso = (dentro: boolean) => (percurso ? (dentro ? "sim" : "nao") : undefined);
  const grupoNoPercurso = (g: Grupo) => Boolean(percurso && (percurso.ligacoes.has(g.chave) || percurso.ramos.has(g.chave)));

  return (
    <>
      <svg className="mapa-linhas" viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" aria-hidden>
        {grupos.map((g) => (
          <g key={g.chave} className={g.ramo ? "mapa-ramo" : undefined} data-percurso={noPercurso(grupoNoPercurso(g))}>
            <path className="mapa-ligacao" d={g.caminho} />
            <path
              className="mapa-alvo"
              d={g.caminho}
              {...apontar(idsDo(g))}
              onClick={() => abrir(g, g.processos.length === 1 ? g.processos[0] : null)}
            />
          </g>
        ))}
      </svg>

      {grupos.map((g) => {
        const visiveis = codigosVisiveis(g.processos.length);
        const escondidos = g.processos.slice(visiveis);
        const ativo = aberto?.grupo.chave === g.chave;
        return (
          <div key={g.chave} className={g.ramo ? "mapa-codigos mapa-codigos-ramo" : "mapa-codigos"} style={em(g.rotulo)}>
            {g.processos.slice(0, visiveis).map((p) => (
              <button
                key={p.id}
                type="button"
                className="mapa-codigo"
                data-percurso={noPercurso(Boolean(percurso?.processos.has(p.id)))}
                aria-haspopup="dialog"
                aria-expanded={Boolean(ativo && aberto?.processo?.id === p.id)}
                aria-label={`${p.codigo}, ${p.titulo}: ${g.onde}`}
                {...apontar([p.id])}
                onClick={() => abrir(g, p)}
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
                aria-expanded={Boolean(ativo && !aberto?.processo)}
                aria-label={`Mais ${escondidos.length} processos: ${g.titulo.toLowerCase()}`}
                {...apontar(idsDo(g))}
                onClick={() => abrir(g, null)}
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

      {aberto && (() => {
        const { rotulo } = aberto.grupo;
        // Com zoom, o balão vai para a camada sem escala, no ponto do código na tela, e se afasta
        // dele o bastante para não cobrir a pílula aumentada.
        const naTela = zoom?.paraTela(rotulo.x / largura, rotulo.y / altura);
        const balao = (
          <Balao
            key={`${aberto.grupo.chave}#${aberto.processo?.id ?? "todos"}`}
            aberto={aberto}
            nome={nome}
            posicao={naTela ? { left: `${naTela.x}px`, top: `${naTela.y}px` } : em(rotulo)}
            lado={(naTela ? naTela.x > zoom!.largura * 0.55 : rotulo.x > largura * 0.55) ? "esquerda" : "direita"}
            afastamento={zoom ? 40 * zoom.escala + 24 : undefined}
            aoFechar={() => setAberto(null)}
          />
        );
        return zoom?.camada ? createPortal(balao, zoom.camada) : balao;
      })()}
    </>
  );
}

function Balao({
  aberto,
  nome,
  posicao,
  lado,
  afastamento,
  aoFechar,
}: {
  aberto: Aberto;
  nome: (id: string) => string;
  posicao: { left: string; top: string };
  afastamento?: number; // px entre o código e o balão (64 sem zoom)
  lado: "esquerda" | "direita";
  aoFechar: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { grupo, processo } = aberto;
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
      style={afastamento ? ({ ...posicao, ["--balao-afastamento" as string]: `${afastamento}px` } as CSSProperties) : posicao}
      role="dialog"
      aria-label={processo ? `${processo.codigo}, ${processo.titulo}` : grupo.titulo}
      tabIndex={-1}
    >
      <div className="mapa-balao-topo">
        {processo ? <span className="codigo">{processo.codigo}</span> : <span className="rotulo">{grupo.titulo}</span>}
        <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} aria-label="Fechar" data-fechar>
          <Icone nome="fechar" tamanho={16} />
        </button>
      </div>
      {processo ? (
        <>
          <h3 className="mapa-balao-titulo">{processo.titulo}</h3>
          <p className="mapa-balao-meta">
            {grupo.ramo ? `Só do setor ${nome(processo.dono)}` : `Do setor ${nome(processo.dono)}`}
          </p>
          {processo.resumo && <p className="mapa-balao-resumo">{processo.resumo}</p>}
          {processo.setores.length > 1 && <p className="mapa-balao-meta">Passa por {juntarComE(processo.setores)}</p>}
          <Link href={`/processos/${processo.id}`} className="btn btn-primario btn-sm mapa-balao-abrir" data-foco>
            Abrir processo
          </Link>
        </>
      ) : (
        <ul className="mapa-balao-lista">
          {grupo.processos.map((p, i) => (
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
