"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { achatar, type Escolhas, type Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import type { NoEtapa } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, Markdown } from "../basicos";
import { atalhoPermitido } from "../useCamada";
import { CaminhoSub, DetalheEtapa, temContexto } from "./GavetaEtapa";
import { Percurso } from "./pecas";

type Props = { processoId: string; codigo: string; titulo: string; versao: number; instrucoes: string; etapas: NoEtapa[] };

// Identifica a etapa pelo lugar e pelo registro: se um subprocesso encaixado mudar, as marcações
// antigas deixam de valer em vez de apontar para outra etapa.
const marca = (p: Passo) => `${p.numeracao}:${p.no.id}`;

export function Executor({ processoId, codigo, titulo, versao, instrucoes, etapas }: Props) {
  const chave = `galwan:execucao:${processoId}:v${versao}`;
  // Caminho escolhido em cada bifurcação. Até a escolha, a lista de passos termina na bifurcação.
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const passos = useMemo(() => achatar(etapas, escolhas, { pararSemEscolha: true }), [etapas, escolhas]);
  const [atualSalvo, setAtual] = useState(0);
  const atual = Math.min(atualSalvo, Math.max(passos.length - 1, 0));
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [final, setFinal] = useState(false);
  const [carregado, setCarregado] = useState(false);
  const [confirmarRecomeco, setConfirmarRecomeco] = useState(false);
  const [verInstrucoes, setVerInstrucoes] = useState(true);

  // progresso fica salvo neste navegador
  useEffect(() => {
    try {
      const salvo = JSON.parse(localStorage.getItem(chave) ?? "null");
      if (salvo && Array.isArray(salvo.feitos)) {
        setFeitos(new Set(salvo.feitos));
        if (salvo.escolhas && typeof salvo.escolhas === "object") setEscolhas(salvo.escolhas);
        if (typeof salvo.atual === "number" && salvo.atual >= 0) setAtual(salvo.atual);
      }
    } catch {}
    setCarregado(true);
  }, [chave]);

  // Só grava depois de ler o que estava salvo, para não apagar o progresso ao abrir.
  useEffect(() => {
    if (!carregado) return;
    try {
      localStorage.setItem(chave, JSON.stringify({ feitos: [...feitos], atual, escolhas }));
    } catch {}
  }, [chave, feitos, atual, escolhas, carregado]);

  useEffect(() => {
    if (!confirmarRecomeco) return;
    const t = setTimeout(() => setConfirmarRecomeco(false), 5000);
    return () => clearTimeout(t);
  }, [confirmarRecomeco]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!atalhoPermitido(e)) return;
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
    novo.add(marca(passos[atual]));
    setFeitos(novo);
    if (atual < passos.length - 1) irPara(atual + 1);
    else setFinal(true);
  }

  // Escolher o caminho conclui a bifurcação e leva à primeira etapa do caminho (ou ao que vem depois).
  function escolherCaminho(galhoId: string) {
    const decisao = passos[atual];
    const novas = { ...escolhas, [decisao.no.id]: galhoId };
    setEscolhas(novas);
    setFeitos((f) => new Set(f).add(marca(decisao)));
    const seguintes = achatar(etapas, novas, { pararSemEscolha: true });
    if (atual < seguintes.length - 1) irPara(atual + 1);
    else setFinal(true);
  }

  function desmarcar() {
    const novo = new Set(feitos);
    novo.delete(marca(passos[atual]));
    setFeitos(novo);
  }

  function recomecar() {
    setConfirmarRecomeco(false);
    setFeitos(new Set());
    setEscolhas({});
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
  const decisao = passo.no.tipo === "DECISAO";
  const escolhido = escolhas[passo.no.id];
  // Ainda há uma bifurcação sem escolha no fim da lista: o total pode crescer.
  const ultimo = passos[passos.length - 1];
  const totalAberto = ultimo.no.tipo === "DECISAO" && !escolhas[ultimo.no.id];
  const concluidas = passos.filter((p) => feitos.has(marca(p))).length;
  const pct = Math.round((concluidas / passos.length) * 100);
  const feito = feitos.has(marca(passo));

  let grupoAnterior = "";
  let galhoAnterior = "";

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
          {concluidas} de {passos.length}
          {totalAberto ? "+" : ""} concluídas
        </span>
        {confirmarRecomeco ? (
          <button type="button" className="btn btn-claro btn-sm" onClick={recomecar} autoFocus>
            <Icone nome="reiniciar" tamanho={16} /> Apagar progresso?
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-claro btn-sm"
            onClick={() => (concluidas ? setConfirmarRecomeco(true) : recomecar())}
            title="Recomeçar do zero"
          >
            <Icone nome="reiniciar" tamanho={16} />
            <span className="sr-only">Recomeçar do zero</span>
          </button>
        )}
        <Link href={`/processos/${processoId}`} className="btn btn-claro btn-sm">
          Sair
        </Link>
      </header>
      <div
        className="exec-progresso"
        role="progressbar"
        aria-label="Progresso da execução"
        aria-valuemin={0}
        aria-valuemax={passos.length}
        aria-valuenow={concluidas}
        aria-valuetext={`${concluidas} de ${passos.length} etapas concluídas`}
      >
        <div style={{ width: `${pct}%` }} />
      </div>

      <div className="exec-corpo">
        <nav className="exec-indice" aria-label="Etapas">
          <div className="rotulo" style={{ marginBottom: 8 }}>
            Etapas
          </div>
          <ol className="exec-lista">
            {passos.map((p, i) => {
              const grupo = p.ocorrencias.join(" › ");
              const mostrarGrupo = grupo !== grupoAnterior && grupo !== "";
              grupoAnterior = grupo;
              const ultimoSub = p.caminho[p.caminho.length - 1];
              const galho = p.galhos[p.galhos.length - 1];
              const chaveGalho = galho ? `${galho.decisaoId}:${galho.galhoId}` : "";
              const mostrarGalho = chaveGalho !== galhoAnterior && chaveGalho !== "";
              galhoAnterior = chaveGalho;
              return (
                <Fragment key={p.numeracao}>
                  {mostrarGalho && galho && (
                    <li className="exec-grupo exec-grupo-galho">
                      <Icone nome="galhos" tamanho={12} /> Caminho {galho.letra} · {galho.titulo}
                    </li>
                  )}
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
                      data-feito={feitos.has(marca(p))}
                      aria-current={i === atual && !final ? "step" : undefined}
                      onClick={() => irPara(i)}
                    >
                      <span className="exec-check">{feitos.has(marca(p)) ? <Icone nome="check" tamanho={12} /> : null}</span>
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
          {totalAberto && (
            <p className="suave exec-pendente">
              <Icone nome="galhos" tamanho={12} /> As próximas etapas aparecem depois da escolha do caminho.
            </p>
          )}
          <p className="suave" style={{ marginTop: 16 }}>
            O progresso fica salvo neste navegador. Use as setas ← → do teclado para navegar.
          </p>
        </nav>

        <main className="exec-palco">
          {/* No celular o índice lateral some; este seletor faz o papel dele. */}
          <label className="exec-seletor">
            <span className="rotulo">Ir para a etapa</span>
            <select className="select" value={final ? "" : atual} onChange={(e) => irPara(Number(e.target.value))}>
              {final && <option value="">Processo concluído</option>}
              {passos.map((p, i) => (
                <option key={marca(p)} value={i}>
                  {feitos.has(marca(p)) ? "(concluída) " : ""}
                  {p.numeracao} · {p.no.titulo}
                </option>
              ))}
            </select>
          </label>
          <div>
            <div className="rotulo" style={{ marginBottom: 8 }}>
              Percurso entre setores
            </div>
            <Percurso passos={passos} atual={final ? undefined : atual} />
          </div>

          {instrucoes.trim() && (
            <section className="exec-instrucoes">
              <button type="button" className="exec-instrucoes-cabeca" aria-expanded={verInstrucoes} onClick={() => setVerInstrucoes((v) => !v)}>
                <Icone nome="documento" tamanho={16} />
                <span>Instruções gerais do processo</span>
                <Icone nome={verInstrucoes ? "chevron-cima" : "chevron-baixo"} tamanho={16} />
              </button>
              {verInstrucoes && (
                <div className="exec-instrucoes-corpo">
                  <Markdown texto={instrucoes} />
                </div>
              )}
            </section>
          )}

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
                {concluidas < passos.length && ` Ficaram ${passos.length - concluidas} etapa(s) sem marcar.`}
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
                    {totalAberto ? "+" : ""}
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
              {temContexto(passo) && (
                <div style={{ marginTop: 16 }}>
                  <CaminhoSub passo={passo} />
                </div>
              )}
              <h1>{passo.no.titulo}</h1>
              <div className="det-linha" style={{ marginBottom: 22 }}>
                {passo.no.responsavel && (
                  <span className="info-item">
                    <Icone nome="pessoa" tamanho={15} /> {decisao ? "Quem decide" : "Quem faz"}: <b>{passo.no.responsavel}</b>
                  </span>
                )}
                {passo.no.prazo && (
                  <span className="info-item">
                    <Icone nome="relogio" tamanho={15} /> Prazo: <b>{passo.no.prazo}</b>
                  </span>
                )}
              </div>
              <div className="pilha" style={{ gap: 22 }}>
                <DetalheEtapa
                  passo={passo}
                  escolhido={escolhas[passo.no.id]}
                  aoEscolher={decisao ? escolherCaminho : undefined}
                  textoEscolha="Seguir por aqui"
                />
              </div>
            </article>
          )}

          {!final && (
            <div className="exec-acoes">
              <button type="button" className="btn btn-secundario" disabled={atual === 0} onClick={() => irPara(atual - 1)}>
                <Icone nome="seta-esquerda" tamanho={16} /> Anterior
              </button>
              {decisao && !escolhido ? (
                <span className="suave exec-escolha-aviso">Escolha um caminho acima para continuar.</span>
              ) : (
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
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
