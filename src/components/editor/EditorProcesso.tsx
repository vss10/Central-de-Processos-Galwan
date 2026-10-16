"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { salvarProcesso } from "@/lib/acoes/processos";
import { estiloSetor } from "@/lib/cores";
import type { EtapaEntrada, SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, MiniBlocos } from "../basicos";
import type { ItemBusca } from "../BuscaRapida";
import { CampoMarkdown } from "./CampoMarkdown";
import { EditorAnexos, novaChave, type AnexoEd } from "./EditorAnexos";
import { EscolherProcesso } from "./EscolherProcesso";

export type InfoSub = {
  codigo: string;
  titulo: string;
  setor: SetorMini;
  totalEtapas: number;
  blocos: { cor: string; sub: boolean }[];
};

export type EtapaEd = EtapaEntrada & { sub?: InfoSub };

export type DadosEditor = {
  titulo: string;
  resumo: string;
  tags: string;
  setorId: string;
  objetivo: string;
  gatilho: string;
  resultado: string;
  instrucoes: string;
  mudancas: string;
  etapas: EtapaEd[];
  anexos: AnexoEd[];
};

type Props = {
  processoId: string | null;
  codigo: string | null;
  numeroVersao: number;
  setores: SetorMini[];
  podeEscolherSetor: boolean;
  inicial: DadosEditor;
};

const etapaVazia = (): EtapaEd => ({
  chave: novaChave(),
  tipo: "TAREFA",
  titulo: "",
  descricao: "",
  responsavel: "",
  prazo: "",
  ferramentas: "",
  setorId: null,
  subprocessoId: null,
});

export function EditorProcesso({ processoId, codigo, numeroVersao, setores, podeEscolherSetor, inicial }: Props) {
  const router = useRouter();
  const [dados, setDados] = useState<DadosEditor>(inicial);
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set());
  const [escolhendo, setEscolhendo] = useState<{ trocar: string | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [alterado, setAlterado] = useState(false);
  const [salvando, iniciar] = useTransition();
  const novo = !processoId;

  const setorProcesso = setores.find((s) => s.id === dados.setorId) ?? setores[0];
  const porId = useMemo(() => new Map(setores.map((s) => [s.id, s])), [setores]);

  useEffect(() => {
    if (!alterado) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [alterado]);

  function mudar(parcial: Partial<DadosEditor>) {
    setDados((d) => ({ ...d, ...parcial }));
    setAlterado(true);
  }

  function mudarEtapa(chave: string, parcial: Partial<EtapaEd>) {
    setDados((d) => ({ ...d, etapas: d.etapas.map((e) => (e.chave === chave ? { ...e, ...parcial } : e)) }));
    setAlterado(true);
  }

  function mudarAnexos(atualizar: (todos: AnexoEd[]) => AnexoEd[]) {
    setDados((d) => ({ ...d, anexos: atualizar(d.anexos) }));
    setAlterado(true);
  }

  function alternar(chave: string, abrir?: boolean) {
    setAbertas((atual) => {
      const novo = new Set(atual);
      if (abrir ?? !novo.has(chave)) novo.add(chave);
      else novo.delete(chave);
      return novo;
    });
  }

  function adicionarTarefa() {
    const e = etapaVazia();
    mudar({ etapas: [...dados.etapas, e] });
    alternar(e.chave, true);
    setTimeout(() => document.getElementById(`titulo-${e.chave}`)?.focus(), 30);
  }

  function escolherSub(p: ItemBusca) {
    const info: InfoSub = {
      codigo: p.codigo,
      titulo: p.titulo,
      setor: p.setor,
      totalEtapas: p.totalEtapas,
      blocos: p.blocos,
    };
    if (escolhendo?.trocar) {
      mudarEtapa(escolhendo.trocar, { subprocessoId: p.id, titulo: p.titulo, sub: info });
    } else {
      mudar({
        etapas: [...dados.etapas, { ...etapaVazia(), tipo: "SUBPROCESSO", titulo: p.titulo, subprocessoId: p.id, sub: info }],
      });
    }
    setEscolhendo(null);
  }

  function remover(chave: string) {
    mudar({
      etapas: dados.etapas.filter((e) => e.chave !== chave),
      anexos: dados.anexos.filter((a) => a.etapaChave !== chave),
    });
  }

  function duplicar(chave: string) {
    const i = dados.etapas.findIndex((e) => e.chave === chave);
    const copia = { ...dados.etapas[i], chave: novaChave(), titulo: `${dados.etapas[i].titulo} (cópia)` };
    const anexosCopia = dados.anexos
      .filter((a) => a.etapaChave === chave)
      .map((a) => ({ ...a, chave: novaChave(), etapaChave: copia.chave }));
    const etapas = [...dados.etapas];
    etapas.splice(i + 1, 0, copia);
    mudar({ etapas, anexos: [...dados.anexos, ...anexosCopia] });
  }

  function mover(chave: string, delta: number) {
    const i = dados.etapas.findIndex((e) => e.chave === chave);
    const j = i + delta;
    if (j < 0 || j >= dados.etapas.length) return;
    mudar({ etapas: arrayMove(dados.etapas, i, j) });
  }

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function soltar(ev: DragEndEvent) {
    const { active, over } = ev;
    if (!over || active.id === over.id) return;
    const de = dados.etapas.findIndex((e) => e.chave === active.id);
    const para = dados.etapas.findIndex((e) => e.chave === over.id);
    mudar({ etapas: arrayMove(dados.etapas, de, para) });
  }

  function salvar() {
    setErro(null);
    if (dados.titulo.trim().length < 3) return setErro("Dê um título ao processo.");
    const semTitulo = dados.etapas.find((e) => e.tipo === "TAREFA" && e.titulo.trim().length < 2);
    if (semTitulo) {
      alternar(semTitulo.chave, true);
      return setErro(`Dê um título à etapa ${dados.etapas.indexOf(semTitulo) + 1}.`);
    }
    if (dados.anexos.some((a) => a.enviando)) return setErro("Aguarde o envio dos arquivos terminar.");
    if (dados.anexos.some((a) => a.erro)) return setErro("Remova os anexos que falharam no envio antes de salvar.");
    if (!novo && dados.mudancas.trim().length < 3) {
      document.getElementById("mudancas")?.focus();
      return setErro("Conte o que mudou nesta versão — é isso que forma o histórico do processo.");
    }

    iniciar(async () => {
      const r = await salvarProcesso({
        processoId,
        setorId: dados.setorId,
        titulo: dados.titulo,
        resumo: dados.resumo,
        tags: dados.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        objetivo: dados.objetivo,
        gatilho: dados.gatilho,
        resultado: dados.resultado,
        instrucoes: dados.instrucoes,
        mudancas: dados.mudancas,
        etapas: dados.etapas.map(({ sub: _sub, ...e }) => e),
        anexos: dados.anexos.map(({ enviando: _e, erro: _er, ...a }) => ({ ...a, url: a.url && a.url !== "https://" ? a.url : null })),
      });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      setAlterado(false);
      router.push(`/processos/${r.id}`);
      router.refresh();
    });
  }

  const setorDaEtapa = (e: EtapaEd) => (e.tipo === "SUBPROCESSO" && e.sub ? e.sub.setor : (e.setorId && porId.get(e.setorId)) || setorProcesso);

  return (
    <>
      <div className="cabecalho-pagina">
        <div>
          <div className="trilha">
            <Link href="/processos">Processos</Link>
            <Icone nome="chevron-direita" tamanho={12} />
            {processoId ? <Link href={`/processos/${processoId}`}>{codigo}</Link> : <span>Novo</span>}
          </div>
          <h1 className="titulo-pagina">
            {novo ? (
              <>
                Documentar <b>processo</b>
              </>
            ) : (
              <>
                Registrar <b>versão {numeroVersao}</b>
              </>
            )}
          </h1>
          <span className="marcador" />
          <p className="apoio" style={{ marginTop: 12, maxWidth: 720 }}>
            {novo
              ? "Descreva como o processo é feito hoje, monte o passo a passo em blocos e anexe o que for preciso para executá-lo."
              : "A versão atual fica guardada no histórico. Ajuste o que mudou na forma de fazer e conte o motivo da mudança."}
          </p>
        </div>
      </div>

      <div className="editor">
        <div>
          <section className="editor-secao">
            <div className="editor-secao-cabeca">
              <span className="editor-passo">1</span>
              <div>
                <h2>Identificação</h2>
                <p>Um título que qualquer pessoa da Galwan entenda.</p>
              </div>
            </div>
            <div className="pilha" style={{ gap: 16 }}>
              <div className="campo">
                <label htmlFor="titulo">Título do processo</label>
                <input
                  id="titulo"
                  className="input"
                  value={dados.titulo}
                  onChange={(e) => mudar({ titulo: e.target.value })}
                  placeholder="Ex.: Elaboração do contrato de adesão ao condomínio"
                  style={{ fontSize: 17, fontWeight: 600 }}
                />
              </div>
              <div className="campo">
                <label htmlFor="resumo">Resumo</label>
                <textarea
                  id="resumo"
                  className="textarea"
                  rows={2}
                  style={{ minHeight: 64 }}
                  value={dados.resumo}
                  onChange={(e) => mudar({ resumo: e.target.value })}
                  placeholder="Em uma ou duas frases: o que este processo resolve?"
                />
              </div>
              <div className="linha-campos">
                <div className="campo">
                  <label htmlFor="setor">Setor dono</label>
                  {podeEscolherSetor && novo ? (
                    <select id="setor" className="select" value={dados.setorId} onChange={(e) => mudar({ setorId: e.target.value })}>
                      {setores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div style={{ paddingTop: 6 }}>
                      <ChipSetor setor={setorProcesso} />
                    </div>
                  )}
                </div>
                <div className="campo">
                  <label htmlFor="tags">Palavras-chave</label>
                  <input
                    id="tags"
                    className="input"
                    value={dados.tags}
                    onChange={(e) => mudar({ tags: e.target.value })}
                    placeholder="Separe por vírgula: contrato, adesão"
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="editor-secao">
            <div className="editor-secao-cabeca">
              <span className="editor-passo">2</span>
              <div>
                <h2>Como funciona</h2>
                <p>O contexto que alguém precisaria para assumir este processo amanhã.</p>
              </div>
            </div>
            <div className="pilha" style={{ gap: 16 }}>
              <div className="linha-campos" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
                <div className="campo">
                  <label htmlFor="objetivo">Objetivo</label>
                  <textarea id="objetivo" className="textarea" rows={3} value={dados.objetivo} onChange={(e) => mudar({ objetivo: e.target.value })} placeholder="Para que este processo existe?" />
                </div>
                <div className="campo">
                  <label htmlFor="gatilho">Quando começa</label>
                  <textarea id="gatilho" className="textarea" rows={3} value={dados.gatilho} onChange={(e) => mudar({ gatilho: e.target.value })} placeholder="O que dispara o processo?" />
                </div>
                <div className="campo">
                  <label htmlFor="resultado">O que entrega</label>
                  <textarea id="resultado" className="textarea" rows={3} value={dados.resultado} onChange={(e) => mudar({ resultado: e.target.value })} placeholder="Como saber que terminou bem?" />
                </div>
              </div>
              <CampoMarkdown
                rotulo="Instruções gerais"
                valor={dados.instrucoes}
                aoMudar={(v) => mudar({ instrucoes: v })}
                placeholder="Cuidados, exceções, contatos, observações que valem para o processo inteiro…"
                ajuda="Aceita formatação simples: **negrito**, listas com -, checklists com - [ ] e links [texto](https://…)."
              />
            </div>
          </section>

          <section className="editor-secao">
            <div className="editor-secao-cabeca">
              <span className="editor-passo">3</span>
              <div>
                <h2>Passo a passo</h2>
                <p>
                  Cada bloco é uma etapa. Encaixe processos de outros setores como blocos para montar o processo completo.
                  Arraste pela alça para reordenar.
                </p>
              </div>
            </div>

            <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
              <SortableContext items={dados.etapas.map((e) => e.chave)} strategy={verticalListSortingStrategy}>
                <div className="blocos">
                  {dados.etapas.map((e, i) => (
                    <Bloco
                      key={e.chave}
                      etapa={e}
                      indice={i}
                      total={dados.etapas.length}
                      setor={setorDaEtapa(e)}
                      setorProcesso={setorProcesso}
                      setores={setores}
                      aberta={abertas.has(e.chave)}
                      anexos={dados.anexos}
                      aoAlternar={() => alternar(e.chave)}
                      aoMudar={(p) => mudarEtapa(e.chave, p)}
                      aoMudarAnexos={mudarAnexos}
                      aoRemover={() => remover(e.chave)}
                      aoDuplicar={() => duplicar(e.chave)}
                      aoMover={(d) => mover(e.chave, d)}
                      aoTrocar={() => setEscolhendo({ trocar: e.chave })}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>

            {!dados.etapas.length && (
              <div className="vazio" style={{ padding: 28 }}>
                <Icone nome="processos" tamanho={28} />
                <span>Nenhuma etapa ainda. Comece adicionando o primeiro bloco.</span>
              </div>
            )}

            <div className="adicionar-blocos">
              <button type="button" className="adicionar" onClick={adicionarTarefa}>
                <span className="adicionar-icone">
                  <Icone nome="mais" />
                </span>
                <span>
                  <strong>Adicionar etapa</strong>
                  <small>Uma tarefa feita por alguém</small>
                </span>
              </button>
              <button type="button" className="adicionar sub" onClick={() => setEscolhendo({ trocar: null })}>
                <span className="adicionar-icone">
                  <Icone nome="subprocesso" />
                </span>
                <span>
                  <strong>Encaixar processo existente</strong>
                  <small>Usar outro processo como um bloco</small>
                </span>
              </button>
            </div>
          </section>

          <section className="editor-secao">
            <div className="editor-secao-cabeca">
              <span className="editor-passo">4</span>
              <div>
                <h2>Anexos do processo</h2>
                <p>Skills do Claude, modelos, documentos e links que servem ao processo inteiro.</p>
              </div>
            </div>
            <EditorAnexos anexos={dados.anexos} etapaChave={null} aoMudar={mudarAnexos} />
          </section>

          <section className={`editor-secao${novo ? "" : " mudanca"}`}>
            <div className="editor-secao-cabeca">
              <span className="editor-passo">5</span>
              <div>
                <h2>{novo ? "Observações do registro" : "O que mudou nesta versão"}</h2>
                <p>
                  {novo
                    ? "Opcional. Ex.: “Processo como é feito hoje, levantado com a equipe.”"
                    : "Obrigatório. Ex.: “A minuta passou a ser gerada pelo Claude com a skill X; a conferência manual saiu.”"}
                </p>
              </div>
            </div>
            <textarea
              id="mudancas"
              className="textarea"
              rows={3}
              value={dados.mudancas}
              onChange={(e) => mudar({ mudancas: e.target.value })}
              placeholder={novo ? "Primeiro registro do processo." : "Descreva a mudança e o motivo."}
            />
          </section>
        </div>

        <aside className="editor-previa">
          <div className="rotulo" style={{ marginBottom: 4 }}>
            Como vai ficar
          </div>
          <p className="suave" style={{ marginBottom: 14 }}>
            {dados.titulo || "Processo sem título"}
          </p>
          <div className="previa-blocos">
            {dados.etapas.map((e, i) => {
              const s = setorDaEtapa(e);
              return (
                <div key={e.chave}>
                  <div className={`previa-bloco${e.tipo === "SUBPROCESSO" ? " sub" : ""}`} style={estiloSetor(s.cor)}>
                    <b>{i + 1}</b>
                    {e.tipo === "SUBPROCESSO" && <Icone nome="subprocesso" tamanho={14} />}
                    <span>{e.titulo || "Etapa sem título"}</span>
                  </div>
                  {e.sub && e.sub.blocos.length > 0 && (
                    <div className="previa-filhos" style={estiloSetor(s.cor)}>
                      <MiniBlocos blocos={e.sub.blocos} />
                    </div>
                  )}
                </div>
              );
            })}
            {!dados.etapas.length && <p className="suave">As etapas aparecem aqui conforme você monta.</p>}
          </div>
          {dados.etapas.length > 0 && (
            <div style={{ marginTop: 18 }}>
              <div className="rotulo" style={{ marginBottom: 8 }}>
                Setores envolvidos
              </div>
              <div className="grupo-botoes" style={{ gap: 6 }}>
                {[...new Map(dados.etapas.map((e) => [setorDaEtapa(e).id, setorDaEtapa(e)])).values()].map((s) => (
                  <ChipSetor key={s.id} setor={s} />
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      <div className="editor-barra">
        <div style={{ minWidth: 0, flex: 1 }}>
          {erro ? (
            <span className="aviso erro" style={{ padding: "8px 12px" }} role="alert">
              <Icone nome="alerta" /> {erro}
            </span>
          ) : (
            <span className="suave">
              {alterado ? "Alterações ainda não salvas." : "Nenhuma alteração."}{" "}
              {!novo && `Salvar cria a versão ${numeroVersao}; a anterior fica no histórico.`}
            </span>
          )}
        </div>
        <div className="grupo-botoes">
          <Link href={processoId ? `/processos/${processoId}` : "/processos"} className="btn btn-fantasma">
            Cancelar
          </Link>
          <button type="button" className="btn btn-primario" disabled={salvando} onClick={salvar}>
            <Icone nome="check" tamanho={16} />
            {salvando ? "Salvando…" : novo ? "Salvar processo" : `Salvar versão ${numeroVersao}`}
          </button>
        </div>
      </div>

      {escolhendo && (
        <EscolherProcesso excluir={processoId} aoEscolher={escolherSub} aoFechar={() => setEscolhendo(null)} />
      )}
    </>
  );
}

function Bloco({
  etapa,
  indice,
  total,
  setor,
  setorProcesso,
  setores,
  aberta,
  anexos,
  aoAlternar,
  aoMudar,
  aoMudarAnexos,
  aoRemover,
  aoDuplicar,
  aoMover,
  aoTrocar,
}: {
  etapa: EtapaEd;
  indice: number;
  total: number;
  setor: SetorMini;
  setorProcesso: SetorMini;
  setores: SetorMini[];
  aberta: boolean;
  anexos: AnexoEd[];
  aoAlternar: () => void;
  aoMudar: (p: Partial<EtapaEd>) => void;
  aoMudarAnexos: (f: (todos: AnexoEd[]) => AnexoEd[]) => void;
  aoRemover: () => void;
  aoDuplicar: () => void;
  aoMover: (delta: number) => void;
  aoTrocar: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: etapa.chave });
  const ehSub = etapa.tipo === "SUBPROCESSO";
  const nAnexos = anexos.filter((a) => a.etapaChave === etapa.chave).length;

  return (
    <div
      ref={setNodeRef}
      className="bloco"
      data-tipo={etapa.tipo}
      data-arrastando={isDragging || undefined}
      style={{ ...estiloSetor(setor.cor), transform: CSS.Transform.toString(transform), transition }}
    >
      <div className="bloco-cabeca">
        <button type="button" className="bloco-alca" aria-label="Arrastar para reordenar" {...attributes} {...listeners}>
          <Icone nome="arrastar" />
        </button>
        <span className="bloco-num">{indice + 1}</span>
        {ehSub ? (
          <div className="bloco-titulo bloco-sub-titulo">
            <span className="grupo-tipo">
              Processo encaixado · {etapa.sub?.codigo ?? ""} {etapa.sub ? `· ${etapa.sub.totalEtapas} etapas` : ""}
            </span>
            <strong>{etapa.titulo}</strong>
          </div>
        ) : (
          <div className="bloco-titulo">
            <input
              id={`titulo-${etapa.chave}`}
              className="input"
              value={etapa.titulo}
              placeholder="O que é feito nesta etapa?"
              onChange={(e) => aoMudar({ titulo: e.target.value })}
              aria-label={`Título da etapa ${indice + 1}`}
            />
          </div>
        )}
        <ChipSetor setor={setor} />
        {nAnexos > 0 && (
          <span className="anexo-contagem">
            <Icone nome="arquivo" tamanho={14} /> {nAnexos}
          </span>
        )}
        <div className="bloco-acoes">
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === 0} onClick={() => aoMover(-1)} aria-label="Subir">
            <Icone nome="chevron-cima" tamanho={16} />
          </button>
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === total - 1} onClick={() => aoMover(1)} aria-label="Descer">
            <Icone nome="chevron-baixo" tamanho={16} />
          </button>
          {!ehSub && (
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoDuplicar} aria-label="Duplicar" title="Duplicar">
              <Icone nome="copiar" tamanho={16} />
            </button>
          )}
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoRemover} aria-label="Remover" title="Remover">
            <Icone nome="lixeira" tamanho={16} />
          </button>
          <button type="button" className="btn btn-secundario btn-sm" onClick={aoAlternar} aria-expanded={aberta}>
            {aberta ? "Fechar" : "Detalhar"}
          </button>
        </div>
      </div>

      {aberta && (
        <div className="bloco-corpo">
          {ehSub ? (
            <>
              {etapa.sub && <MiniBlocos blocos={etapa.sub.blocos} />}
              <p className="suave">
                As etapas deste bloco vêm do processo {etapa.sub?.codigo} e são mantidas pelo setor {setor.nome}.
              </p>
              <div className="grupo-botoes">
                {etapa.subprocessoId && (
                  <Link href={`/processos/${etapa.subprocessoId}`} target="_blank" className="btn btn-secundario btn-sm">
                    <Icone nome="olho" tamanho={16} /> Ver processo
                  </Link>
                )}
                <button type="button" className="btn btn-secundario btn-sm" onClick={aoTrocar}>
                  <Icone nome="reiniciar" tamanho={16} /> Trocar processo
                </button>
              </div>
              <div className="campo">
                <label htmlFor={`prazo-${etapa.chave}`}>Prazo neste contexto</label>
                <input id={`prazo-${etapa.chave}`} className="input" value={etapa.prazo} onChange={(e) => aoMudar({ prazo: e.target.value })} placeholder="Opcional" />
              </div>
              <CampoMarkdown
                rotulo="Observação para este encaixe"
                valor={etapa.descricao}
                aoMudar={(v) => aoMudar({ descricao: v })}
                linhas={3}
                placeholder="Algo específico de quando este processo roda dentro deste? (opcional)"
              />
            </>
          ) : (
            <>
              <div className="linha-campos">
                <div className="campo">
                  <label htmlFor={`setor-${etapa.chave}`}>Setor que executa</label>
                  <select
                    id={`setor-${etapa.chave}`}
                    className="select"
                    value={etapa.setorId ?? ""}
                    onChange={(e) => aoMudar({ setorId: e.target.value || null })}
                  >
                    <option value="">{setorProcesso.nome} (setor do processo)</option>
                    {setores
                      .filter((s) => s.id !== setorProcesso.id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="campo">
                  <label htmlFor={`resp-${etapa.chave}`}>Quem faz</label>
                  <input id={`resp-${etapa.chave}`} className="input" value={etapa.responsavel} onChange={(e) => aoMudar({ responsavel: e.target.value })} placeholder="Cargo ou função" />
                </div>
                <div className="campo">
                  <label htmlFor={`prazo-${etapa.chave}`}>Prazo</label>
                  <input id={`prazo-${etapa.chave}`} className="input" value={etapa.prazo} onChange={(e) => aoMudar({ prazo: e.target.value })} placeholder="Ex.: 1 dia útil" />
                </div>
              </div>
              <div className="campo">
                <label htmlFor={`ferr-${etapa.chave}`}>Ferramentas e apoio</label>
                <input
                  id={`ferr-${etapa.chave}`}
                  className="input"
                  value={etapa.ferramentas}
                  onChange={(e) => aoMudar({ ferramentas: e.target.value })}
                  placeholder="Ex.: Claude (skill de minuta), TOTVS RM, SharePoint"
                />
                <span className="campo-ajuda">Separe por vírgula. Itens com “Claude” ou “skill” ganham destaque.</span>
              </div>
              <CampoMarkdown
                rotulo="Como fazer"
                valor={etapa.descricao}
                aoMudar={(v) => aoMudar({ descricao: v })}
                placeholder={"Passo a passo desta etapa.\n- [ ] Conferir…\n- [ ] Enviar…"}
              />
              <div className="campo">
                <span className="campo-rotulo" style={{ fontWeight: 600, fontSize: 13 }}>
                  Anexos desta etapa
                </span>
                <EditorAnexos anexos={anexos} etapaChave={etapa.chave} aoMudar={aoMudarAnexos} compacto />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
