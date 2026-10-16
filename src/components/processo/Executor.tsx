"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { achatar } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import type { NoEtapa } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor } from "../basicos";
import { CaminhoSub, DetalheEtapa } from "./GavetaEtapa";
import { Percurso } from "./pecas";

type Props = { processoId: string; codigo: string; titulo: string; versao: number; etapas: NoEtapa[] };

export function Executor({ processoId, codigo, titulo, versao, etapas }: Props) {
  const passos = useMemo(() => achatar(etapas), [etapas]);
  const chave = `galwan:execucao:${processoId}:v${versao}`;
  const [atual, setAtual] = useState(0);
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [final, setFinal] = useState(false);

  // progresso fica salvo neste navegador
  useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(chave) ?? "null");
      if (salvo && Array.isArray(salvo.feitos)) {
        setFeitos(new Set(salvo.feitos));
        if (typeof salvo.atual === "number" && salvo.atual < passos.length) setAtual(salvo.atual);
      }
    } catch {}
  }, [chave, passos.length]);

  useEffect(() => {
    try {
      localStorage.setItem(chave, JSON.stringify({ feitos: [...feitos], atual }));
    } catch {}
  }, [chave, feitos, atual]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select")) return;
      if (e.key === "ArrowRight") irPara(Math.min(atual + 1, passos.length - 1));
      if (e.key === "ArrowLeft") irPara(Math.max(atual - 1, 0));
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  });

  function irPara(i: number) {
    setFinal(false);
    setAtual(i);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function concluir() {
    const novo = new Set(feitos);
    novo.add(passos[atual].numeracao);
    setFeitos(novo);
    if (atual < passos.length - 1) irPara(atual + 1);
    else setFinal(true);
  }

  function desmarcar() {
    const novo = new Set(feitos);
    novo.delete(passos[atual].numeracao);
    setFeitos(novo);
  }

  function recomecar() {
    setFeitos(new Set());
    irPara(0);
  }

  if (!passos.length) {
    return (
      <div className="exec">
        <div className="exec-palco">
          <div className="vazio">
            <h3>Este processo ainda não tem etapas.</h3>
            <Link className="btn btn-primario" href={`/processos/${processoId}`}>
              Voltar ao processo
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const passo = passos[atual];
  const pct = Math.round((feitos.size / passos.length) * 100);
  const feito = feitos.has(passo.numeracao);

  let grupoAnterior = "";

  return (
    <div className="exec">
      <header className="exec-topo">
        <Link href={`/processos/${processoId}`} aria-label="Voltar ao processo">
          <img src="/marca/simbolo-galwan-branco.png" alt="Galwan" />
        </Link>
        <div className="exec-titulo">
          <strong>{titulo}</strong>
          <span>
            {codigo} · versão {versao} · modo passo a passo
          </span>
        </div>
        <span className="exec-contagem" style={{ fontSize: 13, whiteSpace: "nowrap" }}>
          {feitos.size} de {passos.length} concluídas
        </span>
        <button type="button" className="btn btn-claro btn-sm" onClick={recomecar} title="Recomeçar do zero">
          <Icone nome="reiniciar" tamanho={16} />
          <span className="sr-only">Recomeçar</span>
        </button>
        <Link href={`/processos/${processoId}`} className="btn btn-claro btn-sm">
          Sair
        </Link>
      </header>
      <div className="exec-progresso" aria-label={`${pct}% concluído`}>
        <div style={{ width: `${pct}%` }} />
      </div>

      <div className="exec-corpo">
        <nav className="exec-indice" aria-label="Etapas">
          <div className="rotulo" style={{ marginBottom: 8 }}>
            Etapas
          </div>
          <ol className="exec-lista">
            {passos.map((p, i) => {
              const grupo = p.caminho.map((s) => s.codigo).join(" › ");
              const mostrarGrupo = grupo !== grupoAnterior && grupo !== "";
              grupoAnterior = grupo;
              const ultimoSub = p.caminho[p.caminho.length - 1];
              return (
                <Fragment key={p.numeracao}>
                  {mostrarGrupo && ultimoSub && (
                    <li className="exec-grupo" style={estiloSetor(ultimoSub.setor.cor)}>
                      <Icone nome="subprocesso" tamanho={12} /> {ultimoSub.titulo}
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      className="exec-item"
                      style={estiloSetor(p.no.setor.cor)}
                      data-atual={i === atual && !final}
                      data-feito={feitos.has(p.numeracao)}
                      onClick={() => irPara(i)}
                    >
                      <span className="exec-check">{feitos.has(p.numeracao) ? <Icone nome="check" tamanho={12} /> : null}</span>
                      <span className="exec-item-texto">
                        <span className="suave" style={{ fontSize: 11 }}>
                          {p.numeracao}
                        </span>{" "}
                        {p.no.titulo}
                      </span>
                    </button>
                  </li>
                </Fragment>
              );
            })}
          </ol>
          <p className="suave" style={{ marginTop: 16 }}>
            O progresso fica salvo neste navegador. Use as setas ← → do teclado para navegar.
          </p>
        </nav>

        <main className="exec-palco">
          <div>
            <div className="rotulo" style={{ marginBottom: 8 }}>
              Percurso entre setores
            </div>
            <Percurso passos={passos} atual={final ? undefined : atual} />
          </div>

          {final ? (
            <article className="exec-cartao exec-final" style={estiloSetor("#21ab73")}>
              <span className="selo-final">
                <Icone nome="check" tamanho={36} />
              </span>
              <h1>
                Processo <b>concluído.</b>
              </h1>
              <p className="apoio" style={{ marginTop: 10 }}>
                Você percorreu as {passos.length} etapas de {titulo}.
                {feitos.size < passos.length && ` Ficaram ${passos.length - feitos.size} etapa(s) sem marcar.`}
              </p>
              <div className="grupo-botoes" style={{ justifyContent: "center", marginTop: 24 }}>
                <Link className="btn btn-primario" href={`/processos/${processoId}`}>
                  Voltar ao processo
                </Link>
                <button type="button" className="btn btn-secundario" onClick={recomecar}>
                  <Icone nome="reiniciar" tamanho={16} /> Executar de novo
                </button>
              </div>
            </article>
          ) : (
            <article key={passo.numeracao} className="exec-cartao" style={estiloSetor(passo.no.setor.cor)}>
              <div className="exec-contador">
                <span className="exec-numero">{atual + 1}</span>
                <span>
                  <span className="rotulo">
                    Etapa {atual + 1} de {passos.length}
                  </span>
                  <br />
                  <span className="suave">Numeração no processo: {passo.numeracao}</span>
                </span>
                <span style={{ marginLeft: "auto" }} className="grupo-botoes">
                  <ChipSetor setor={passo.no.setor} />
                  {feito && (
                    <span className="selo publico">
                      <Icone nome="check" tamanho={12} /> Concluída
                    </span>
                  )}
                </span>
              </div>
              {passo.caminho.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <CaminhoSub passo={passo} />
                </div>
              )}
              <h1>{passo.no.titulo}</h1>
              <div className="det-linha" style={{ marginBottom: 22 }}>
                {passo.no.responsavel && (
                  <span className="info-item">
                    <Icone nome="pessoa" tamanho={15} /> Quem faz: <b>{passo.no.responsavel}</b>
                  </span>
                )}
                {passo.no.prazo && (
                  <span className="info-item">
                    <Icone nome="relogio" tamanho={15} /> Prazo: <b>{passo.no.prazo}</b>
                  </span>
                )}
              </div>
              <div className="pilha" style={{ gap: 22 }}>
                <DetalheEtapa passo={passo} />
              </div>
            </article>
          )}

          {!final && (
            <div className="exec-acoes">
              <button type="button" className="btn btn-secundario" disabled={atual === 0} onClick={() => irPara(atual - 1)}>
                <Icone nome="seta-esquerda" tamanho={16} /> Anterior
              </button>
              <div className="grupo-botoes">
                {feito ? (
                  <button type="button" className="btn btn-fantasma" onClick={desmarcar}>
                    Desmarcar
                  </button>
                ) : (
                  atual < passos.length - 1 && (
                    <button type="button" className="btn btn-fantasma" onClick={() => irPara(atual + 1)}>
                      Pular
                    </button>
                  )
                )}
                <button type="button" className="btn btn-concluir" onClick={concluir}>
                  <Icone nome="check" tamanho={16} />
                  {atual < passos.length - 1 ? "Concluir e avançar" : "Concluir processo"}
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
