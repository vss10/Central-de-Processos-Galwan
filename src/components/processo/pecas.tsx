"use client";

import { Fragment } from "react";
import { percursoSetores, type Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import type { NoEtapa } from "@/lib/tipos";
import { listaFerramentas, previaTexto } from "@/lib/texto";
import { contarPrints } from "@/lib/imagens";
import { Icone } from "../Icone";
import { ChipSetor } from "../basicos";

export function CaixaEtapa({
  no,
  numeracao,
  selecionada,
  aoClicar,
  compacta = false,
  bloqueado = null,
}: {
  no: NoEtapa;
  numeracao?: string;
  selecionada?: boolean;
  aoClicar?: () => void;
  compacta?: boolean;
  bloqueado?: Passo["bloqueado"];
}) {
  const ferramentas = listaFerramentas(no.ferramentas);
  const prints = contarPrints(no.descricao);
  return (
    <button
      type="button"
      className="caixa"
      style={estiloSetor(no.setor.cor)}
      data-selecionada={selecionada || undefined}
      onClick={aoClicar}
    >
      <div className="caixa-topo">
        {compacta && numeracao && <span className="raia-num">{numeracao}</span>}
        {!compacta && <ChipSetor setor={no.setor} />}
        {no.responsavel && !compacta && (
          <span className="info-item">
            <Icone nome="pessoa" tamanho={14} /> {no.tipo === "DECISAO" ? `Decide: ${no.responsavel}` : no.responsavel}
          </span>
        )}
        {no.prazo && (
          <span className="info-item">
            <Icone nome="relogio" tamanho={14} /> {no.prazo}
          </span>
        )}
      </div>
      <div className="caixa-titulo">
        {bloqueado && <Icone nome={bloqueado === "restrito" ? "cadeado" : "subprocesso"} tamanho={14} />}
        {no.tipo === "DECISAO" && <Icone nome="galhos" tamanho={14} />} {no.titulo}
      </div>
      {no.tipo === "DECISAO" && !compacta && (
        <div className="caixa-desc">
          Bifurcação em {no.galhos.length} caminhos: {no.galhos.map((g) => g.titulo).join(" · ")}
        </div>
      )}
      {!compacta && no.descricao && <div className="caixa-desc">{previaTexto(no.descricao)}</div>}
      {compacta && no.responsavel && <div className="suave">{no.responsavel}</div>}
      {(ferramentas.length > 0 || no.anexos.length > 0 || prints > 0) && (
        <div className="caixa-rodape">
          {ferramentas.slice(0, compacta ? 1 : 4).map((f) => (
            <span key={f} className="ferramenta">
              {/claude|skill/i.test(f) ? <Icone nome="skill" tamanho={12} /> : <Icone nome="ferramenta" tamanho={12} />}
              {f}
            </span>
          ))}
          {no.anexos.length > 0 && (
            <span className="anexo-contagem">
              <Icone nome="arquivo" tamanho={14} /> {no.anexos.length}
            </span>
          )}
          {prints > 0 && (
            <span className="anexo-contagem" title={`${prints} ${prints === 1 ? "print" : "prints"} nas instruções`}>
              <Icone nome="imagem" tamanho={14} /> {prints}
            </span>
          )}
        </div>
      )}
    </button>
  );
}

export function Percurso({ passos, atual }: { passos: Passo[]; atual?: number }) {
  const trechos = percursoSetores(passos);
  let inicio = 0;
  return (
    <div className="percurso" aria-label="Percurso entre setores">
      {trechos.map((t, i) => {
        const de = inicio;
        inicio += t.passos;
        const ehAtual = atual !== undefined && atual >= de && atual < inicio;
        return (
          <Fragment key={i}>
            {i > 0 && (
              <span className="percurso-seta" aria-hidden>
                <Icone nome="seta-direita" tamanho={16} />
              </span>
            )}
            <div className="percurso-trecho" style={estiloSetor(t.setor.cor)} data-atual={ehAtual || undefined}>
              <span className="cor">{i + 1}</span>
              <span>
                <strong>{t.setor.nome}</strong>
                <br />
                <small>
                  {t.passos} {t.passos === 1 ? "etapa" : "etapas"}
                </small>
              </span>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
