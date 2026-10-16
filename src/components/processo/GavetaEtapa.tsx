"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { Icone } from "../Icone";
import { ChipSetor, Markdown } from "../basicos";
import { ListaAnexos } from "../ListaAnexos";
import { listaFerramentas } from "@/lib/texto";

export function DetalheEtapa({ passo }: { passo: Passo }) {
  const { no, bloqueado } = passo;
  const ferramentas = listaFerramentas(no.ferramentas);
  return (
    <>
      {bloqueado === "restrito" && no.sub && (
        <div className="aviso">
          <Icone nome="cadeado" />
          <span>
            Esta etapa é conduzida pelo setor <b>{no.sub.setor.nome}</b> ({no.sub.codigo}). O passo a passo dela não
            está compartilhado com o seu setor — peça acesso ao responsável pelo processo.
          </span>
        </div>
      )}
      {bloqueado === "ciclo" && (
        <div className="aviso atencao">
          <Icone nome="alerta" /> Este subprocesso já aparece acima nesta mesma cadeia.
        </div>
      )}
      {bloqueado === "vazio" && no.sub && (
        <div className="aviso">
          <Icone nome="info" />
          <span>
            O processo <Link href={`/processos/${no.sub.processoId}`}>{no.sub.titulo}</Link> ainda não tem etapas
            registradas.
          </span>
        </div>
      )}
      {ferramentas.length > 0 && (
        <section className="det-secao">
          <h3 className="rotulo">Ferramentas e apoio</h3>
          <div className="grupo-botoes">
            {ferramentas.map((f) => (
              <span key={f} className="ferramenta">
                <Icone nome={/claude|skill/i.test(f) ? "skill" : "ferramenta"} tamanho={13} /> {f}
              </span>
            ))}
          </div>
        </section>
      )}
      {no.descricao && (
        <section className="det-secao">
          <h3 className="rotulo">Como fazer</h3>
          <Markdown texto={no.descricao} />
        </section>
      )}
      {no.anexos.length > 0 && (
        <section className="det-secao">
          <h3 className="rotulo">Anexos desta etapa</h3>
          <ListaAnexos anexos={no.anexos} />
        </section>
      )}
      {!bloqueado && !no.descricao && !ferramentas.length && !no.anexos.length && (
        <p className="suave">Nenhuma instrução detalhada foi registrada para esta etapa.</p>
      )}
    </>
  );
}

export function CaminhoSub({ passo }: { passo: Passo }) {
  if (!passo.caminho.length) return null;
  return (
    <div className="caminho-sub">
      <span>Dentro de</span>
      {passo.caminho.map((s, i) => (
        <span key={i} style={{ display: "contents" }}>
          {i > 0 && <Icone nome="chevron-direita" tamanho={12} />}
          <Link href={`/processos/${s.processoId}`} style={estiloSetor(s.setor.cor)}>
            {s.codigo} · {s.titulo}
          </Link>
        </span>
      ))}
    </div>
  );
}

export function GavetaEtapa({
  passo,
  total,
  aoFechar,
  aoNavegar,
}: {
  passo: Passo;
  total: number;
  aoFechar: () => void;
  aoNavegar: (indice: number) => void;
}) {
  const { no } = passo;

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") aoFechar();
      if (e.key === "ArrowRight" && passo.indice < total - 1) aoNavegar(passo.indice + 1);
      if (e.key === "ArrowLeft" && passo.indice > 0) aoNavegar(passo.indice - 1);
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [passo.indice, total, aoFechar, aoNavegar]);

  return (
    <>
      <div className="gaveta-fundo" onClick={aoFechar} />
      <aside className="gaveta" style={estiloSetor(no.setor.cor)} role="dialog" aria-label={no.titulo}>
        <div className="det-faixa" />
        <div className="det-cabeca">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span className="rotulo">
              Etapa {passo.numeracao} · {passo.indice + 1} de {total}
            </span>
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} aria-label="Fechar">
              <Icone nome="fechar" />
            </button>
          </div>
          <h2>{no.titulo}</h2>
          <div className="det-linha">
            <ChipSetor setor={no.setor} />
            {no.responsavel && (
              <span className="info-item">
                <Icone nome="pessoa" tamanho={14} /> {no.responsavel}
              </span>
            )}
            {no.prazo && (
              <span className="info-item">
                <Icone nome="relogio" tamanho={14} /> {no.prazo}
              </span>
            )}
          </div>
          {passo.caminho.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <CaminhoSub passo={passo} />
            </div>
          )}
        </div>
        <div className="det-corpo">
          <DetalheEtapa passo={passo} />
        </div>
        <div className="det-pe">
          <button
            type="button"
            className="btn btn-secundario btn-sm"
            disabled={passo.indice === 0}
            onClick={() => aoNavegar(passo.indice - 1)}
          >
            <Icone nome="seta-esquerda" tamanho={16} /> Anterior
          </button>
          <button
            type="button"
            className="btn btn-primario btn-sm"
            disabled={passo.indice >= total - 1}
            onClick={() => aoNavegar(passo.indice + 1)}
          >
            Próxima etapa <Icone nome="seta-direita" tamanho={16} />
          </button>
        </div>
      </aside>
    </>
  );
}
