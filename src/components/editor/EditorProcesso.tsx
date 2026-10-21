"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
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
import { LETRAS } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { MARCADOR_ENVIO } from "@/lib/imagens";
import type { EtapaEntrada, GalhoEntrada, SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, MiniBlocos } from "../basicos";
import { useSaidaProtegida } from "../saidaProtegida";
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

const etapaVazia = (galhoChave: string | null = null): EtapaEd => ({
  chave: novaChave(),
  tipo: "TAREFA",
  titulo: "",
  descricao: "",
  responsavel: "",
  prazo: "",
  ferramentas: "",
  setorId: null,
  subprocessoId: null,
  galhoChave,
  galhos: [],
});

const galhoVazio = (): GalhoEntrada => ({ chave: novaChave(), titulo: "", descricao: "" });

// O estado guarda todas as etapas numa lista só; cada uma sabe o seu lugar (tronco = null, ou um
// galho). A ordem dentro de cada lugar é a ordem em que aparecem na lista.
const doLugar = (etapas: EtapaEd[], lugar: string | null) => etapas.filter((e) => e.galhoChave === lugar);

function reordenar(etapas: EtapaEd[], lugar: string | null, de: number, para: number) {
  return [...arrayMove(doLugar(etapas, lugar), de, para), ...etapas.filter((e) => e.galhoChave !== lugar)];
}

export function EditorProcesso({ processoId, codigo, numeroVersao, setores, podeEscolherSetor, inicial }: Props) {
  const router = useRouter();
  const [dados, setDados] = useState<DadosEditor>(inicial);
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set());
  const [escolhendo, setEscolhendo] = useState<{ trocar: string | null; galho: string | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [alterado, setAlterado] = useState(false);
  const [removida, setRemovida] = useState<{ titulo: string; etapas: EtapaEd[]; indice: number; anexos: AnexoEd[] } | null>(null);
  const [salvando, iniciar] = useTransition();
  const novo = !processoId;

  const setorProcesso = setores.find((s) => s.id === dados.setorId) ?? setores[0];
  const porId = useMemo(() => new Map(setores.map((s) => [s.id, s])), [setores]);

  useSaidaProtegida(alterado && !salvando, "Há alterações não salvas neste processo. Sair mesmo assim e descartá-las?");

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

  function adicionarTarefa(galho: string | null = null) {
    const e = etapaVazia(galho);
    mudar({ etapas: [...dados.etapas, e] });
    alternar(e.chave, true);
    setTimeout(() => document.getElementById(`titulo-${e.chave}`)?.focus(), 30);
  }

  function adicionarBifurcacao() {
    const e: EtapaEd = { ...etapaVazia(), tipo: "DECISAO", galhos: [galhoVazio(), galhoVazio()] };
    mudar({ etapas: [...dados.etapas, e] });
    setTimeout(() => document.getElementById(`titulo-${e.chave}`)?.focus(), 30);
  }

  function mudarGalhos(decisao: string, atualizar: (galhos: GalhoEntrada[]) => GalhoEntrada[]) {
    setDados((d) => ({ ...d, etapas: d.etapas.map((e) => (e.chave === decisao ? { ...e, galhos: atualizar(e.galhos) } : e)) }));
    setAlterado(true);
  }

  function removerGalho(decisao: string, galho: GalhoEntrada) {
    const etapasDoGalho = doLugar(dados.etapas, galho.chave);
    const nome = galho.titulo || "sem nome";
    if (etapasDoGalho.length && !window.confirm(`Remover o caminho "${nome}" e as ${etapasDoGalho.length} etapa(s) dele?`)) return;
    const saem = new Set(etapasDoGalho.map((e) => e.chave));
    setDados((d) => ({
      ...d,
      etapas: d.etapas
        .filter((e) => !saem.has(e.chave))
        .map((e) => (e.chave === decisao ? { ...e, galhos: e.galhos.filter((g) => g.chave !== galho.chave) } : e)),
      anexos: d.anexos.filter((a) => !(a.etapaChave && saem.has(a.etapaChave))),
    }));
    setAlterado(true);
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
      const nova: EtapaEd = { ...etapaVazia(escolhendo?.galho ?? null), tipo: "SUBPROCESSO", titulo: p.titulo, subprocessoId: p.id, sub: info };
      mudar({ etapas: [...dados.etapas, nova] });
    }
    setEscolhendo(null);
  }

  // Remover não pede confirmação: oferece "Desfazer" logo abaixo da lista. Uma bifurcação sai
  // junto com as etapas de todos os caminhos dela.
  function remover(chave: string) {
    const indice = dados.etapas.findIndex((e) => e.chave === chave);
    const alvo = dados.etapas[indice];
    const galhos = new Set(alvo.galhos.map((g) => g.chave));
    const saem = dados.etapas.filter((e) => e.chave === chave || (e.galhoChave && galhos.has(e.galhoChave)));
    const chaves = new Set(saem.map((e) => e.chave));
    const anexosSaem = dados.anexos.filter((a) => a.etapaChave && chaves.has(a.etapaChave));
    setRemovida({ titulo: alvo.titulo, etapas: saem, indice, anexos: anexosSaem });
    mudar({
      etapas: dados.etapas.filter((e) => !chaves.has(e.chave)),
      anexos: dados.anexos.filter((a) => !(a.etapaChave && chaves.has(a.etapaChave))),
    });
  }

  function desfazerRemocao() {
    if (!removida) return;
    const etapas = [...dados.etapas];
    etapas.splice(Math.min(removida.indice, etapas.length), 0, ...removida.etapas);
    mudar({ etapas, anexos: [...dados.anexos, ...removida.anexos] });
    setRemovida(null);
  }

  function duplicar(chave: string) {
    const i = dados.etapas.findIndex((e) => e.chave === chave);
    const copia = { ...dados.etapas[i], chave: novaChave(), titulo: `${dados.etapas[i].titulo} (cópia)` };
    // Arquivos ainda subindo (ou que falharam) ficam só na etapa original.
    const anexosCopia = dados.anexos
      .filter((a) => a.etapaChave === chave && !a.enviando && !a.erro)
      .map((a) => ({ ...a, chave: novaChave(), etapaChave: copia.chave }));
    const etapas = [...dados.etapas];
    etapas.splice(i + 1, 0, copia);
    mudar({ etapas, anexos: [...dados.anexos, ...anexosCopia] });
  }

  function mover(chave: string, delta: number) {
    const lugar = dados.etapas.find((e) => e.chave === chave)?.galhoChave ?? null;
    const lista = doLugar(dados.etapas, lugar);
    const i = lista.findIndex((e) => e.chave === chave);
    const j = i + delta;
    if (j < 0 || j >= lista.length) return;
    mudar({ etapas: reordenar(dados.etapas, lugar, i, j) });
  }

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function soltar(lugar: string | null, ev: DragEndEvent) {
    const { active, over } = ev;
    if (!over || active.id === over.id) return;
    const lista = doLugar(dados.etapas, lugar);
    const de = lista.findIndex((e) => e.chave === active.id);
    const para = lista.findIndex((e) => e.chave === over.id);
    if (de < 0 || para < 0) return;
    mudar({ etapas: reordenar(dados.etapas, lugar, de, para) });
  }

  function salvar() {
    setErro(null);
    if (dados.titulo.trim().length < 3) return setErro("Dê um título ao processo.");
    for (const d of dados.etapas.filter((e) => e.tipo === "DECISAO")) {
      if (d.titulo.trim().length < 2) {
        document.getElementById(`titulo-${d.chave}`)?.focus();
        return setErro("Escreva a pergunta ou o critério de cada bifurcação (ex.: “Tipo de condômino”).");
      }
      if (d.galhos.length < 2) return setErro(`A bifurcação "${d.titulo}" precisa de pelo menos dois caminhos.`);
      const semNome = d.galhos.find((g) => !g.titulo.trim());
      if (semNome) {
        document.getElementById(`galho-${semNome.chave}`)?.focus();
        return setErro(`Dê um nome a todos os caminhos da bifurcação "${d.titulo}".`);
      }
    }
    const semTitulo = dados.etapas.find((e) => e.tipo === "TAREFA" && e.titulo.trim().length < 2);
    if (semTitulo) {
      alternar(semTitulo.chave, true);
      const lugar = semTitulo.galhoChave;
      const galho = lugar ? dados.etapas.flatMap((e) => e.galhos).find((g) => g.chave === lugar) : null;
      const n = doLugar(dados.etapas, lugar).indexOf(semTitulo) + 1;
      setTimeout(() => document.getElementById(`titulo-${semTitulo.chave}`)?.focus(), 30);
      return setErro(galho ? `Dê um título à etapa ${n} do caminho "${galho.titulo}".` : `Dê um título à etapa ${n}.`);
    }
    if (dados.anexos.some((a) => a.enviando)) return setErro("Aguarde o envio dos arquivos terminar.");
    if (JSON.stringify(dados).includes(MARCADOR_ENVIO)) return setErro("Aguarde o envio dos prints terminar.");
    if (dados.anexos.some((a) => a.erro)) return setErro("Remova os anexos que falharam no envio antes de salvar.");
    if (!novo && dados.mudancas.trim().length < 3) {
      document.getElementById("mudancas")?.focus();
      return setErro("Conte o que mudou nesta versão — é isso que forma o histórico do processo.");
    }

    iniciar(async () => {
      // Erro de rede ou do servidor não pode derrubar o editor: o que foi digitado continua na tela.
      const r = await salvarProcesso({
        processoId,
        versaoBase: processoId ? numeroVersao - 1 : null,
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
      }).catch(() => ({
        ok: false as const,
        erro: "Não foi possível falar com o servidor. Confira a conexão e tente de novo — nada do que você digitou foi perdido.",
      }));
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

  // Uma lista ordenável de etapas: o tronco (lugar = null) ou um galho. `prefixo` numera como nas
  // visões do processo: 3, 3A.1, 3A.2…
  function listaEtapas(lugar: string | null, prefixo: string) {
    const lista = doLugar(dados.etapas, lugar);
    const tronco = doLugar(dados.etapas, null);
    return (
      <DndContext
        id={`etapas-${lugar ?? "tronco"}`}
        sensors={sensores}
        collisionDetection={closestCenter}
        onDragEnd={(ev) => soltar(lugar, ev)}
      >
        <SortableContext items={lista.map((e) => e.chave)} strategy={verticalListSortingStrategy}>
          <div className="blocos">
            {lista.map((e, i) => {
              const rotulo = prefixo ? `${prefixo}.${i + 1}` : `${i + 1}`;
              const comum = {
                etapa: e,
                rotulo,
                indice: i,
                total: lista.length,
                setor: setorDaEtapa(e),
                setorProcesso,
                setores,
                aberta: abertas.has(e.chave),
                aoAlternar: () => alternar(e.chave),
                aoMudar: (p: Partial<EtapaEd>) => mudarEtapa(e.chave, p),
                aoRemover: () => remover(e.chave),
                aoMover: (d: number) => mover(e.chave, d),
              };
              return e.tipo === "DECISAO" ? (
                <BlocoDecisao key={e.chave} {...comum} ultima={!lugar && i === tronco.length - 1}>
                  {e.galhos.map((g, gi) => galhoEditor(e, g, gi, `${rotulo}${LETRAS[gi]}`))}
                  <button
                    type="button"
                    className="btn btn-secundario btn-sm galho-novo"
                    disabled={e.galhos.length >= 12}
                    onClick={() => mudarGalhos(e.chave, (gs) => [...gs, galhoVazio()])}
                  >
                    <Icone nome="mais" tamanho={16} /> Adicionar caminho
                  </button>
                </BlocoDecisao>
              ) : (
                <Bloco
                  key={e.chave}
                  {...comum}
                  anexos={dados.anexos}
                  aoMudarAnexos={mudarAnexos}
                  aoDuplicar={() => duplicar(e.chave)}
                  aoTrocar={() => setEscolhendo({ trocar: e.chave, galho: lugar })}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
    );
  }

  function galhoEditor(decisao: EtapaEd, g: GalhoEntrada, gi: number, prefixo: string) {
    const letra = LETRAS[gi];
    const total = decisao.galhos.length;
    const vazio = doLugar(dados.etapas, g.chave).length === 0;
    const moverGalho = (delta: number) => mudarGalhos(decisao.chave, (gs) => arrayMove(gs, gi, gi + delta));
    return (
      <div key={g.chave} className="galho-editor">
        <div className="galho-cabeca">
          <span className="galho-letra" aria-hidden>
            {letra}
          </span>
          <input
            id={`galho-${g.chave}`}
            className="input galho-nome"
            value={g.titulo}
            placeholder="Nome do caminho (ex.: Pessoa jurídica)"
            aria-label={`Nome do caminho ${letra}`}
            onChange={(ev) => mudarGalhos(decisao.chave, (gs) => gs.map((x) => (x.chave === g.chave ? { ...x, titulo: ev.target.value } : x)))}
          />
          <div className="bloco-acoes">
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={gi === 0} onClick={() => moverGalho(-1)} aria-label={`Subir caminho ${letra}`} title="Subir">
              <Icone nome="chevron-cima" tamanho={16} />
            </button>
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={gi === total - 1} onClick={() => moverGalho(1)} aria-label={`Descer caminho ${letra}`} title="Descer">
              <Icone nome="chevron-baixo" tamanho={16} />
            </button>
            <button
              type="button"
              className="btn btn-fantasma btn-icone btn-sm"
              disabled={total <= 2}
              onClick={() => removerGalho(decisao.chave, g)}
              aria-label={`Remover caminho ${letra}`}
              title={total <= 2 ? "Uma bifurcação precisa de pelo menos dois caminhos" : "Remover caminho"}
            >
              <Icone nome="lixeira" tamanho={16} />
            </button>
          </div>
        </div>
        <input
          className="input galho-quando"
          value={g.descricao}
          placeholder="Quando seguir por este caminho? (opcional)"
          aria-label={`Quando seguir pelo caminho ${letra}`}
          onChange={(ev) => mudarGalhos(decisao.chave, (gs) => gs.map((x) => (x.chave === g.chave ? { ...x, descricao: ev.target.value } : x)))}
        />
        {listaEtapas(g.chave, prefixo)}
        {vazio && <p className="suave galho-vazio">Nenhuma etapa neste caminho ainda.</p>}
        <div className="grupo-botoes galho-adicionar">
          <button type="button" className="btn btn-secundario btn-sm" onClick={() => adicionarTarefa(g.chave)}>
            <Icone nome="mais" tamanho={16} /> Etapa
          </button>
          <button type="button" className="btn btn-secundario btn-sm" onClick={() => setEscolhendo({ trocar: null, galho: g.chave })}>
            <Icone nome="subprocesso" tamanho={16} /> Encaixar processo
          </button>
        </div>
      </div>
    );
  }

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
                  Cada bloco é uma etapa. Encaixe processos de outros setores como blocos para montar o processo completo,
                  e use uma bifurcação quando, a partir de um ponto, o processo seguir caminhos diferentes. Arraste pela
                  alça para reordenar.
                </p>
              </div>
            </div>

            {listaEtapas(null, "")}

            {removida && (
              <div className="aviso info desfazer" role="status">
                <Icone nome="lixeira" tamanho={16} />
                <span>
                  Etapa <b>{removida.titulo || "sem título"}</b> removida
                  {removida.etapas.length > 1 && `, com ${removida.etapas.length - 1} etapa(s) dos caminhos`}
                  {removida.anexos.length > 0 && ` e ${removida.anexos.length} anexo(s)`}.
                </span>
                <button type="button" className="btn btn-secundario btn-sm" onClick={desfazerRemocao}>
                  Desfazer
                </button>
                <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={() => setRemovida(null)} aria-label="Dispensar aviso">
                  <Icone nome="fechar" tamanho={14} />
                </button>
              </div>
            )}

            {!dados.etapas.length && (
              <div className="vazio" style={{ padding: 28 }}>
                <Icone nome="processos" tamanho={28} />
                <span>Nenhuma etapa ainda. Comece adicionando o primeiro bloco.</span>
              </div>
            )}

            <div className="adicionar-blocos">
              <button type="button" className="adicionar" onClick={() => adicionarTarefa()}>
                <span className="adicionar-icone">
                  <Icone nome="mais" />
                </span>
                <span>
                  <strong>Adicionar etapa</strong>
                  <small>Uma tarefa feita por alguém</small>
                </span>
              </button>
              <button type="button" className="adicionar sub" onClick={() => setEscolhendo({ trocar: null, galho: null })}>
                <span className="adicionar-icone">
                  <Icone nome="subprocesso" />
                </span>
                <span>
                  <strong>Encaixar processo existente</strong>
                  <small>Usar outro processo como um bloco</small>
                </span>
              </button>
              <button type="button" className="adicionar decisao" onClick={adicionarBifurcacao}>
                <span className="adicionar-icone">
                  <Icone nome="galhos" />
                </span>
                <span>
                  <strong>Adicionar bifurcação</strong>
                  <small>A partir daqui, caminhos diferentes</small>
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
            {doLugar(dados.etapas, null).map((e, i) => {
              const s = setorDaEtapa(e);
              return (
                <div key={e.chave}>
                  <div
                    className={`previa-bloco${e.tipo === "SUBPROCESSO" ? " sub" : ""}${e.tipo === "DECISAO" ? " decisao" : ""}`}
                    style={estiloSetor(s.cor)}
                  >
                    <b>{i + 1}</b>
                    {e.tipo === "SUBPROCESSO" && <Icone nome="subprocesso" tamanho={14} />}
                    {e.tipo === "DECISAO" && <Icone nome="galhos" tamanho={14} />}
                    <span>{e.titulo || (e.tipo === "DECISAO" ? "Bifurcação sem pergunta" : "Etapa sem título")}</span>
                  </div>
                  {e.sub && e.sub.blocos.length > 0 && (
                    <div className="previa-filhos" style={estiloSetor(s.cor)}>
                      <MiniBlocos blocos={e.sub.blocos} />
                    </div>
                  )}
                  {e.tipo === "DECISAO" && (
                    <ul className="previa-galhos">
                      {e.galhos.map((g, gi) => {
                        const n = doLugar(dados.etapas, g.chave).length;
                        return (
                          <li key={g.chave}>
                            <b>
                              {i + 1}
                              {LETRAS[gi]}
                            </b>{" "}
                            {g.titulo || "Caminho sem nome"} <span className="suave">· {n === 1 ? "1 etapa" : `${n} etapas`}</span>
                          </li>
                        );
                      })}
                    </ul>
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
  rotulo,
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
  rotulo: string;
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
        <span className="bloco-num">{rotulo}</span>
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
              aria-label={`Título da etapa ${rotulo}`}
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
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === 0} onClick={() => aoMover(-1)} aria-label={`Subir etapa ${rotulo}`} title="Subir">
            <Icone nome="chevron-cima" tamanho={16} />
          </button>
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === total - 1} onClick={() => aoMover(1)} aria-label={`Descer etapa ${rotulo}`} title="Descer">
            <Icone nome="chevron-baixo" tamanho={16} />
          </button>
          {!ehSub && (
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoDuplicar} aria-label={`Duplicar etapa ${rotulo}`} title="Duplicar">
              <Icone nome="copiar" tamanho={16} />
            </button>
          )}
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoRemover} aria-label={`Remover etapa ${rotulo}`} title="Remover">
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

// Bifurcação: a pergunta (ou critério), quem decide e os caminhos, cada um com as suas etapas.
function BlocoDecisao({
  etapa,
  rotulo,
  indice,
  total,
  setor,
  setorProcesso,
  setores,
  aberta,
  ultima,
  aoAlternar,
  aoMudar,
  aoRemover,
  aoMover,
  children,
}: {
  etapa: EtapaEd;
  rotulo: string;
  indice: number;
  total: number;
  setor: SetorMini;
  setorProcesso: SetorMini;
  setores: SetorMini[];
  aberta: boolean;
  ultima: boolean;
  aoAlternar: () => void;
  aoMudar: (p: Partial<EtapaEd>) => void;
  aoRemover: () => void;
  aoMover: (delta: number) => void;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: etapa.chave });

  return (
    <div
      ref={setNodeRef}
      className="bloco"
      data-tipo="DECISAO"
      data-arrastando={isDragging || undefined}
      style={{ ...estiloSetor(setor.cor), transform: CSS.Transform.toString(transform), transition }}
    >
      <div className="bloco-cabeca">
        <button type="button" className="bloco-alca" aria-label="Arrastar para reordenar" {...attributes} {...listeners}>
          <Icone nome="arrastar" />
        </button>
        <span className="bloco-num">{rotulo}</span>
        <div className="bloco-titulo">
          <span className="grupo-tipo bloco-decisao-tipo">
            <Icone nome="galhos" tamanho={12} /> Bifurcação · {etapa.galhos.length} caminhos
          </span>
          <input
            id={`titulo-${etapa.chave}`}
            className="input"
            value={etapa.titulo}
            placeholder="Pergunta ou critério (ex.: Tipo de condômino)"
            onChange={(e) => aoMudar({ titulo: e.target.value })}
            aria-label={`Pergunta da bifurcação ${rotulo}`}
          />
        </div>
        <ChipSetor setor={setor} />
        <div className="bloco-acoes">
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === 0} onClick={() => aoMover(-1)} aria-label={`Subir bifurcação ${rotulo}`} title="Subir">
            <Icone nome="chevron-cima" tamanho={16} />
          </button>
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === total - 1} onClick={() => aoMover(1)} aria-label={`Descer bifurcação ${rotulo}`} title="Descer">
            <Icone nome="chevron-baixo" tamanho={16} />
          </button>
          <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoRemover} aria-label={`Remover bifurcação ${rotulo}`} title="Remover">
            <Icone nome="lixeira" tamanho={16} />
          </button>
          <button type="button" className="btn btn-secundario btn-sm" onClick={aoAlternar} aria-expanded={aberta}>
            {aberta ? "Fechar" : "Detalhar"}
          </button>
        </div>
      </div>

      {aberta && (
        <div className="bloco-corpo">
          <div className="linha-campos">
            <div className="campo">
              <label htmlFor={`setor-${etapa.chave}`}>Setor que decide</label>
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
              <label htmlFor={`resp-${etapa.chave}`}>Quem decide</label>
              <input id={`resp-${etapa.chave}`} className="input" value={etapa.responsavel} onChange={(e) => aoMudar({ responsavel: e.target.value })} placeholder="Cargo ou função" />
            </div>
          </div>
          <CampoMarkdown
            rotulo="Como decidir"
            valor={etapa.descricao}
            aoMudar={(v) => aoMudar({ descricao: v })}
            linhas={3}
            placeholder="O que olhar para escolher o caminho (opcional)."
          />
        </div>
      )}

      <div className="galhos-editor">
        {children}
        <p className="suave galhos-ajuda">
          {ultima
            ? "Não há etapas depois desta bifurcação: cada caminho termina o processo."
            : "Depois de qualquer caminho, o processo continua na etapa seguinte a esta bifurcação."}
        </p>
      </div>
    </div>
  );
}
