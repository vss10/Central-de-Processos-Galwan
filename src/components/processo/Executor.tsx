"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  LETRAS,
  achatar,
  escolhasAte,
  passosDepoisDaEscolha,
  percursoSetores,
  restritosNoPercurso,
  totalDePassos,
  type Escolhas,
  type Passo,
} from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { plural } from "@/lib/formatos";
import { chavesCitadas } from "@/lib/imagens";
import { chaveExecucao, lerProgresso, type ProgressoSalvo } from "@/lib/progresso";
import { previaTexto } from "@/lib/texto";
import type { NoEtapa, SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, FaixaPercurso, Markdown } from "../basicos";
import { atalhoPermitido } from "../useCamada";
import { CaminhoSub, DetalheEtapa, temContexto } from "./GavetaEtapa";

type Props = {
  processoId: string;
  codigo: string;
  titulo: string;
  versao: number;
  instrucoes: string;
  etapas: NoEtapa[];
  etapaInicial?: string; // numeração vinda do painel da etapa ("Executar a partir desta etapa")
};

// Identifica a etapa pelo lugar e pelo registro: se um subprocesso encaixado mudar, as marcações
// antigas deixam de valer em vez de apontar para outra etapa.
const marca = (p: Passo) => `${p.numeracao}:${p.no.id}`;

const NOVAS_MS = 700;

function ouLetras(n: number) {
  const letras = [...LETRAS.slice(0, n)];
  return letras.length < 2 ? (letras[0] ?? "") : `${letras.slice(0, -1).join(", ")} ou ${letras[letras.length - 1]}`;
}

// Um subprocesso restrito é uma parte que outro setor faz: quem executa só marca que foi feita.
// Por isso as contagens dizem quantas partes restritas há entre os itens.
const partesRestritas = (n: number) => plural(n, "parte restrita", "partes restritas");

function fraseSemMarcar(etapas: number, partes: number) {
  const itens = [etapas > 0 && plural(etapas, "etapa", "etapas"), partes > 0 && partesRestritas(partes)].filter(Boolean);
  return `${itens.join(" e ")} ${etapas + partes === 1 ? "ficou" : "ficaram"} sem marcar`;
}

function fraseConcluido(etapas: number, partes: number, titulo: string) {
  if (!partes) return `Você concluiu ${etapas === 1 ? "a etapa" : `as ${etapas} etapas`} de ${titulo}.`;
  if (!etapas) return `Você marcou ${partesRestritas(partes)} de ${titulo}.`;
  return `Você concluiu ${plural(etapas, "etapa", "etapas")} e marcou ${partesRestritas(partes)} de ${titulo}.`;
}

// Etapas sem marcar no fim, agrupadas por setor na ordem em que o processo passa por eles.
function porSetor(itens: { p: Passo; i: number }[]) {
  const grupos = new Map<string, { setor: SetorMini; itens: { p: Passo; i: number }[] }>();
  for (const item of itens) {
    const s = item.p.no.setor;
    const grupo = grupos.get(s.id) ?? { setor: s, itens: [] };
    grupo.itens.push(item);
    grupos.set(s.id, grupo);
  }
  return [...grupos.values()];
}

export function Executor({ processoId, codigo, titulo, versao, instrucoes, etapas, etapaInicial }: Props) {
  const chave = chaveExecucao(processoId, versao);
  // Caminho escolhido em cada bifurcação. Até a escolha, a lista de passos termina na bifurcação.
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const passos = useMemo(() => achatar(etapas, escolhas, { pararSemEscolha: true }), [etapas, escolhas]);
  const [atualSalvo, setAtual] = useState(0);
  const atual = Math.min(atualSalvo, Math.max(passos.length - 1, 0));
  const [feitos, setFeitos] = useState<Set<string>>(new Set());
  const [itens, setItens] = useState<Record<string, number[]>>({});
  const [final, setFinal] = useState(false);
  const [carregado, setCarregado] = useState(false);
  const [confirmarRecomeco, setConfirmarRecomeco] = useState(false);
  // Instruções gerais: abertas só no começo da execução e, depois, recolhidas numa linha, para a
  // etapa subir na tela. null enquanto a pessoa não abre nem recolhe por conta própria.
  const [instrucoesEscolha, setInstrucoesEscolha] = useState<boolean | null>(null);
  // Etapas que acabaram de entrar no percurso com a escolha de um caminho, destacadas por um instante.
  const [recemChegadas, setRecemChegadas] = useState<Set<string>>(new Set());
  const [focarTitulo, setFocarTitulo] = useState(false);
  const refTitulo = useRef<HTMLHeadingElement>(null);

  const ultimo = passos[passos.length - 1];
  const pendente = ultimo?.no.tipo === "DECISAO" && !escolhas[ultimo.no.id] ? ultimo : null;
  const previstos = useMemo(
    () => (pendente ? passosDepoisDaEscolha(etapas, escolhas, passos.length) : []),
    [pendente, etapas, escolhas, passos.length],
  );
  const total = useMemo(() => totalDePassos(etapas, escolhas), [etapas, escolhas]);
  const restritos = useMemo(() => restritosNoPercurso(etapas, escolhas), [etapas, escolhas]);

  // progresso fica salvo neste navegador
  useEffect(() => {
    const salvo = lerProgresso(chave);
    let lidas: Escolhas = salvo?.escolhas ?? {};
    if (salvo) {
      setFeitos(new Set(salvo.feitos));
      setItens(salvo.itens);
      setAtual(salvo.atual);
      setInstrucoesEscolha(salvo.instrucoes ?? null);
    }
    // Vindo do painel da etapa: abre nela, com os caminhos que levam até lá, e mantém o que já
    // estava marcado. O endereço perde o ?etapa, para recarregar a página não voltar a ela.
    if (etapaInicial) {
      const comCaminho = { ...lidas, ...escolhasAte(etapas, etapaInicial) };
      const i = achatar(etapas, comCaminho, { pararSemEscolha: true }).findIndex((p) => p.numeracao === etapaInicial);
      if (i >= 0) {
        lidas = comCaminho;
        setAtual(i);
      }
      window.history.replaceState(null, "", window.location.pathname);
    }
    setEscolhas(lidas);
    setCarregado(true);
  }, [chave, etapas, etapaInicial]);

  const concluidas = passos.filter((p) => feitos.has(marca(p))).length;
  const todasMarcadas = !pendente && concluidas === passos.length;
  const verInstrucoes = instrucoesEscolha ?? (atual === 0 && concluidas === 0);

  // Só grava depois de ler o que estava salvo, para não apagar o progresso ao abrir.
  useEffect(() => {
    if (!carregado) return;
    const progresso: ProgressoSalvo = {
      feitos: [...feitos],
      atual,
      escolhas,
      itens,
      instrucoes: instrucoesEscolha ?? undefined,
      etapa: passos[atual]?.numeracao,
      concluida: todasMarcadas,
      em: Date.now(),
    };
    try {
      localStorage.setItem(chave, JSON.stringify(progresso));
    } catch {
      // Sem espaço ou sem acesso ao armazenamento: a execução segue, só não fica salva.
    }
  }, [chave, feitos, atual, escolhas, itens, instrucoesEscolha, passos, todasMarcadas, carregado]);

  useEffect(() => {
    if (!confirmarRecomeco) return;
    const t = setTimeout(() => setConfirmarRecomeco(false), 5000);
    return () => clearTimeout(t);
  }, [confirmarRecomeco]);

  useEffect(() => {
    if (!recemChegadas.size) return;
    const t = setTimeout(() => setRecemChegadas(new Set()), NOVAS_MS);
    return () => clearTimeout(t);
  }, [recemChegadas]);

  // Quando o botão usado some ou se desabilita (o caminho escolhido, a barra de ações no fim e na
  // bifurcação sem escolha, o "Pular" e o "Desmarcar" na última etapa, o "Anterior" na primeira, o
  // cartão final), o foco vai para o título da tela nova, e não para o BODY.
  useEffect(() => {
    if (!focarTitulo) return;
    refTitulo.current?.focus({ preventScroll: true });
    setFocarTitulo(false);
  }, [focarTitulo, atual, final]);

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
    const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: semMovimento ? "auto" : "smooth" });
  }

  function marcarFeito(p: Passo) {
    // Concluída a primeira etapa, as instruções gerais recolhem, mesmo se a pessoa as tinha aberto.
    if (!feitos.size) setInstrucoesEscolha(null);
    setFeitos((f) => new Set(f).add(marca(p)));
  }

  function concluir() {
    marcarFeito(passos[atual]);
    if (atual < passos.length - 1) {
      // Na bifurcação ainda sem escolha, a barra fica só com o "Anterior".
      const seguinte = passos[atual + 1];
      if (seguinte.no.tipo === "DECISAO" && !escolhas[seguinte.no.id]) setFocarTitulo(true);
      irPara(atual + 1);
    } else {
      setFinal(true);
      setFocarTitulo(true);
    }
  }

  // Escolher o caminho conclui a bifurcação e leva à primeira etapa do caminho (ou ao que vem depois).
  function escolherCaminho(galhoId: string) {
    const decisao = passos[atual];
    const novas = { ...escolhas, [decisao.no.id]: galhoId };
    setEscolhas(novas);
    marcarFeito(decisao);
    const seguintes = achatar(etapas, novas, { pararSemEscolha: true });
    // As etapas comuns aos caminhos já estavam no índice como previstas: não são novas.
    const jaVistas = new Set(previstos.map(marca));
    setRecemChegadas(new Set(seguintes.slice(atual + 1).map(marca).filter((m) => !jaVistas.has(m))));
    setFocarTitulo(true);
    if (atual < seguintes.length - 1) irPara(atual + 1);
    else setFinal(true);
  }

  function desmarcar() {
    const novo = new Set(feitos);
    novo.delete(marca(passos[atual]));
    setFeitos(novo);
    // Na última etapa não há "Pular" para tomar o lugar do "Desmarcar".
    if (atual === passos.length - 1) setFocarTitulo(true);
  }

  function recomecar() {
    // "Executar de novo" fica no cartão final, que sai da tela.
    if (final) setFocarTitulo(true);
    setConfirmarRecomeco(false);
    setFeitos(new Set());
    setItens({});
    setEscolhas({});
    setInstrucoesEscolha(null);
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
  const escolhaPendente = decisao && !escolhas[passo.no.id];
  const feito = feitos.has(marca(passo));
  const restrito = passo.bloqueado === "restrito";
  const totalTexto = total.min === total.max ? `${total.max}` : `${total.min} a ${total.max}`;
  const totalCurto = total.min === total.max ? `${total.max}` : `${total.min}–${total.max}`;

  // Troca de mãos: quem recebe depois desta etapa, e de quem esta etapa recebeu.
  const proximo = passos[atual + 1];
  const passaPara = proximo && proximo.no.setor.id !== passo.no.setor.id ? proximo.no.setor : null;
  const anterior = passos[atual - 1];
  const chegouDe = anterior && anterior.no.setor.id !== passo.no.setor.id ? anterior.no.setor : null;

  const trechos = percursoSetores(passos);
  const feitosPorTrecho = trechos.map(
    (t) => passos.slice(t.inicio, t.inicio + t.passos).filter((p) => feitos.has(marca(p))).length,
  );
  const semMarcar = passos.map((p, i) => ({ p, i })).filter(({ p }) => !feitos.has(marca(p)));
  const restritosSemMarcar = semMarcar.filter(({ p }) => p.bloqueado === "restrito").length;
  const textoSemMarcar = fraseSemMarcar(semMarcar.length - restritosSemMarcar, restritosSemMarcar);
  const restritosFeitos = passos.filter((p) => p.bloqueado === "restrito" && feitos.has(marca(p))).length;
  // Com bifurcação ainda sem escolha, o total já conta as partes restritas de qualquer caminho:
  // "até", quando nem todo caminho tem o mesmo número.
  const incluiAte = restritos.min === restritos.max ? "inclui" : "inclui até";
  const inclui = restritos.max ? `${incluiAte} ${partesRestritas(restritos.max)}` : "";
  const contagemLonga = inclui
    ? `${concluidas} de ${totalTexto} concluídas · ${inclui}`
    : `${concluidas} de ${totalTexto} etapas concluídas`;
  const prints = chavesCitadas([instrucoes]).length;

  // No restrito, a ação é marcar como feito pelo outro setor, e não concluir.
  const inicioPassagem = restrito ? "Depois desta parte" : "Ao concluir";
  const rotuloConcluir = restrito
    ? `Marcar como feito pelo setor ${passo.no.setor.nome}`
    : atual === passos.length - 1
      ? "Concluir processo"
      : passaPara
        ? `Concluir e passar para ${passaPara.nome}`
        : "Concluir e avançar";

  const anuncio = !carregado
    ? ""
    : final
      ? todasMarcadas
        ? "Processo concluído."
        : `Chegou ao fim do processo. ${textoSemMarcar}.`
      : `${restrito ? `Parte restrita ${passo.numeracao} (${atual + 1} de ${totalTexto})` : `Etapa ${passo.numeracao}, ${atual + 1} de ${totalTexto}`}: ${passo.no.titulo}. ${passo.no.setor.nome}.${
          passaPara ? ` ${inicioPassagem}, o processo passa para o setor ${passaPara.nome}.` : ""
        }`;

  const m = marca(passo);
  const marcaveis = {
    marcados: itens[m] ?? [],
    alternar: (posicao: number) =>
      setItens((atuais) => {
        const lista = atuais[m] ?? [];
        return { ...atuais, [m]: lista.includes(posicao) ? lista.filter((x) => x !== posicao) : [...lista, posicao] };
      }),
  };

  const linhaCaminho = pendente && (
    <li className="exec-grupo exec-grupo-galho" key="caminho-pendente">
      <Icone nome="galhos" tamanho={12} /> Caminho {ouLetras(pendente.no.galhos.length)}
    </li>
  );

  let grupoAnterior = "";
  let galhoAnterior = "";

  return (
    <div className="exec">
      <p className="sr-only" aria-live="polite">
        {anuncio}
      </p>
      <header className="exec-topo">
        <Link href={`/processos/${processoId}`} aria-label="Voltar ao processo">
          <img src="/marca/simbolo-galwan-branco.png" alt="Galwan" />
        </Link>
        <div className="exec-titulo">
          <strong>{titulo}</strong>
          {/* No celular, o contador curto ("0/7") não diz que o total inclui partes restritas: a
              linha de baixo do título diz, no lugar da versão. */}
          <span>
            {codigo}
            <span className="exec-titulo-versao" data-trocar={inclui ? true : undefined}> · versão {versao}</span>
            {inclui && (
              <span className="exec-titulo-inclui">
                {" "}
                · {incluiAte} <span>{partesRestritas(restritos.max)}</span>
              </span>
            )}
            <span className="exec-titulo-modo"> · execução guiada</span>
          </span>
        </div>
        <span
          className="exec-contagem"
          role="progressbar"
          aria-label="Progresso da execução"
          aria-valuemin={0}
          aria-valuemax={total.max}
          aria-valuenow={concluidas}
          aria-valuetext={contagemLonga}
        >
          <span className="exec-contagem-longa">{contagemLonga}</span>
          <span className="exec-contagem-curta">
            {concluidas}/{totalCurto}
          </span>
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

      <div className="exec-corpo">
        <nav className="exec-indice" aria-label="Etapas">
          <div className="rotulo exec-indice-titulo">Etapas</div>
          <ol className="exec-lista">
            {[...passos, ...previstos].map((p, k) => {
              const previsto = k >= passos.length;
              const grupo = p.ocorrencias.join(" › ");
              const mostrarGrupo = grupo !== grupoAnterior && grupo !== "";
              grupoAnterior = grupo;
              const ultimoSub = p.caminho[p.caminho.length - 1];
              const galho = p.galhos[p.galhos.length - 1];
              const chaveGalho = galho ? `${galho.decisaoId}:${galho.galhoId}` : "";
              const mostrarGalho = chaveGalho !== galhoAnterior && chaveGalho !== "";
              galhoAnterior = chaveGalho;
              const pFeito = feitos.has(marca(p));
              const texto = (
                <>
                  <span className="exec-check">{pFeito ? <Icone nome="check" tamanho={12} /> : null}</span>
                  <span className="exec-item-texto">
                    <span className="suave exec-item-num">{p.numeracao}</span>{" "}
                    {p.bloqueado === "restrito" && (
                      <>
                        <Icone nome="cadeado" tamanho={12} /> <span className="sr-only">Parte restrita: </span>
                      </>
                    )}
                    {p.no.titulo}
                    {pFeito && <span className="sr-only">, concluída</span>}
                    {previsto && <span className="sr-only">, depois do caminho escolhido</span>}
                  </span>
                </>
              );
              return (
                <Fragment key={marca(p)}>
                  {k === passos.length && linhaCaminho}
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
                    {previsto ? (
                      <span className="exec-previsto" style={estiloSetor(p.no.setor.cor)}>
                        {texto}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="exec-item"
                        style={estiloSetor(p.no.setor.cor)}
                        data-atual={k === atual && !final}
                        data-feito={pFeito}
                        data-tipo={p.no.tipo}
                        data-novo={recemChegadas.has(marca(p)) || undefined}
                        aria-current={k === atual && !final ? "step" : undefined}
                        onClick={() => irPara(k)}
                      >
                        {texto}
                      </button>
                    )}
                  </li>
                </Fragment>
              );
            })}
            {!previstos.length && linhaCaminho}
          </ol>
          <p className="suave exec-indice-dica">
            O progresso fica salvo neste navegador. Use as setas ← → do teclado para navegar.
          </p>
        </nav>

        <main className="exec-palco">
          {/* No celular o índice lateral some; este seletor faz o papel dele. */}
          <label className="exec-seletor">
            <span className="rotulo">Ir para a etapa</span>
            <select className="select" value={final ? "" : atual} onChange={(e) => irPara(Number(e.target.value))}>
              {final && <option value="">{todasMarcadas ? "Processo concluído" : "Fim do processo"}</option>}
              {passos.map((p, i) => (
                <option key={marca(p)} value={i}>
                  {feitos.has(marca(p)) ? "(concluída) " : ""}
                  {p.numeracao} · {p.no.titulo}
                  {p.bloqueado === "restrito" ? " (parte restrita)" : ""}
                </option>
              ))}
            </select>
          </label>

          <FaixaPercurso
            variante="execucao"
            trechos={trechos}
            atual={final ? undefined : atual}
            feitos={feitosPorTrecho}
            depois={percursoSetores(previstos)}
            aoEscolherTrecho={(t) => irPara(t.inicio)}
          />

          {instrucoes.trim() && (
            <section className="exec-instrucoes">
              <button
                type="button"
                className="exec-instrucoes-cabeca"
                aria-expanded={verInstrucoes}
                onClick={() => setInstrucoesEscolha(!verInstrucoes)}
              >
                <Icone nome="documento" tamanho={16} />
                <span className="exec-instrucoes-titulo">Instruções gerais do processo</span>
                {!verInstrucoes && (
                  <span className="exec-instrucoes-previa" aria-hidden>
                    {previaTexto(instrucoes, 90)}
                  </span>
                )}
                {!verInstrucoes && prints > 0 && (
                  <span className="exec-instrucoes-prints">{plural(prints, "print", "prints")}</span>
                )}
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
            <article className="exec-cartao exec-final" data-completo={todasMarcadas || undefined} style={estiloSetor("var(--verde)")}>
              <span className="selo-final">
                <Icone nome={todasMarcadas ? "check" : "bandeira"} tamanho={36} />
              </span>
              <h1 ref={refTitulo} tabIndex={-1}>
                {todasMarcadas ? (
                  <>
                    Processo <b>concluído.</b>
                  </>
                ) : (
                  <>
                    Chegou ao <b>fim do processo</b>
                  </>
                )}
              </h1>
              <p className="apoio exec-final-apoio">
                {todasMarcadas
                  ? fraseConcluido(passos.length - restritosFeitos, restritosFeitos, titulo)
                  : `${textoSemMarcar}. Se alguma ainda precisa ser feita, abra pela lista.`}
              </p>
              {!todasMarcadas && (
                <ul className="exec-sem-marcar" aria-label="Etapas sem marcar">
                  {porSetor(semMarcar).map((g) => (
                    <li key={g.setor.id}>
                      <ChipSetor setor={g.setor} />
                      <ul>
                        {g.itens.map(({ p, i }) => (
                          <li key={marca(p)}>
                            <button
                              type="button"
                              className="exec-item"
                              style={estiloSetor(p.no.setor.cor)}
                              onClick={() => {
                                irPara(i);
                                setFocarTitulo(true);
                              }}
                            >
                              <span className="exec-item-texto">
                                <span className="suave exec-item-num">{p.numeracao}</span> {p.no.titulo}
                              </span>
                              <Icone nome="seta-direita" tamanho={16} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              <div className="grupo-botoes exec-final-acoes">
                <Link className="btn btn-primario" href={`/processos/${processoId}`}>
                  Voltar ao processo
                </Link>
                <button type="button" className="btn btn-secundario" onClick={recomecar}>
                  <Icone nome="reiniciar" tamanho={16} /> Executar de novo
                </button>
              </div>
            </article>
          ) : (
            <article
              key={passo.numeracao}
              className="exec-cartao"
              style={estiloSetor(passo.no.setor.cor)}
              data-passagem={chegouDe ? true : undefined}
            >
              {chegouDe && (
                <p className="exec-chegada" style={{ ["--c-de" as string]: chegouDe.cor }}>
                  <span className="fluxo-passagem-marca" aria-hidden />
                  <span className="exec-chegada-texto" aria-hidden>
                    Passagem: {chegouDe.nome} <Icone nome="seta-direita" tamanho={14} /> <b>{passo.no.setor.nome}</b>
                  </span>
                  <span className="sr-only">
                    Passagem de {chegouDe.nome} para {passo.no.setor.nome}
                  </span>
                </p>
              )}
              <div className="exec-contador">
                <span className="exec-numero">{passo.numeracao}</span>
                {/* A posição é progresso entre todos os itens, e não "a quinta de sete partes restritas". */}
                <span className="rotulo">
                  {restrito ? `${atual + 1} de ${totalTexto} · Parte restrita` : `Etapa ${atual + 1} de ${totalTexto}`}
                </span>
                <span className="grupo-botoes exec-cartao-setor">
                  <ChipSetor setor={passo.no.setor} />
                  {feito && (
                    <span className="selo concluida">
                      <Icone nome="check" tamanho={12} /> Concluída
                    </span>
                  )}
                </span>
              </div>
              {temContexto(passo) && (
                <div className="exec-contexto">
                  <CaminhoSub passo={passo} />
                </div>
              )}
              <h1 ref={refTitulo} tabIndex={-1}>
                {passo.no.titulo}
              </h1>
              <div className="det-linha exec-linha">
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
              {escolhaPendente && <p className="exec-escolha-aviso">Escolha um caminho para continuar.</p>}
              <div className="pilha exec-detalhe">
                <DetalheEtapa
                  passo={passo}
                  escolhido={escolhas[passo.no.id]}
                  aoEscolher={decisao ? escolherCaminho : undefined}
                  marcaveis={marcaveis}
                />
              </div>
            </article>
          )}

          {!final && passaPara && (
            <div
              className="exec-passagem"
              style={{ ...estiloSetor(passaPara.cor), ["--c-de" as string]: passo.no.setor.cor }}
            >
              <span className="fluxo-passagem-marca" aria-hidden />
              <p>
                {inicioPassagem}, o processo passa para o setor <b>{passaPara.nome}</b>: {proximo.numeracao} {proximo.no.titulo}
                {proximo.no.responsavel && ` (${proximo.no.responsavel})`}
              </p>
            </div>
          )}

          {!final && (
            <div className="exec-acoes" data-escolha-pendente={escolhaPendente || undefined}>
              <button
                type="button"
                className="btn btn-secundario exec-anterior"
                disabled={atual === 0}
                onClick={() => {
                  irPara(atual - 1);
                  if (atual - 1 === 0) setFocarTitulo(true);
                }}
              >
                <Icone nome="seta-esquerda" tamanho={16} /> Anterior
              </button>
              {!escolhaPendente && (
                <div className="grupo-botoes">
                  {feito ? (
                    <button type="button" className="btn btn-fantasma" onClick={desmarcar}>
                      Desmarcar
                    </button>
                  ) : (
                    atual < passos.length - 1 && (
                      <button
                        type="button"
                        className="btn btn-fantasma"
                        onClick={() => {
                          irPara(atual + 1);
                          if (atual + 1 === passos.length - 1) setFocarTitulo(true);
                        }}
                      >
                        Pular
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    className={`btn exec-concluir ${restrito ? "btn-secundario" : "btn-concluir"}`}
                    onClick={concluir}
                  >
                    <Icone nome="check" tamanho={16} />
                    <span className="exec-concluir-texto">{rotuloConcluir}</span>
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
