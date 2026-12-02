"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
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
import { plural } from "@/lib/formatos";
import { semPrintPendente } from "@/lib/blocos";
import { MARCADOR_ENVIO, MARCADOR_FALHA } from "@/lib/imagens";
import { contagemDoProcesso, juntarComE } from "@/lib/texto";
import type { AplicacaoParaVincular, EtapaEntrada, GalhoEntrada, NumerosProcesso, SetorMini, Visibilidade } from "@/lib/tipos";
import { Icone } from "../Icone";
import { EscolhaVisibilidade } from "../processo/PainelAcesso";
import { CabecalhoPagina, ChipSetor, FaixaPercurso } from "../basicos";
import { Modal } from "../Modal";
import { useSaidaProtegida } from "../saidaProtegida";
import type { ItemBusca } from "../BuscaRapida";
import { CHAVE_DO_PROCESSO, CampoAplicacoes, idEscolhaAplicacao } from "./CampoAplicacoes";
import { CampoMarkdown } from "./CampoMarkdown";
import { DesfazerAqui } from "./DesfazerAqui";
import { EditorAnexos, novaChave, type AnexoEd } from "./EditorAnexos";
import { EscolherProcesso } from "./EscolherProcesso";

export type InfoSub = {
  codigo: string;
  titulo: string;
  setor: SetorMini;
  numeros: NumerosProcesso;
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
  aplicacoes: string[]; // em que o processo inteiro acontece
  etapas: EtapaEd[];
  anexos: AnexoEd[];
};

type Props = {
  processoId: string | null;
  codigo: string | null;
  numeroVersao: number;
  setores: SetorMini[];
  aplicacoes: AplicacaoParaVincular[]; // as que a pessoa pode vincular às etapas
  podeEscolherSetor: boolean;
  inicial: DadosEditor;
  // Veio de um arquivo de importação: nada está salvo ainda, então sair pede confirmação.
  importacao?: { origem: string; avisos: string[] };
  // Veio do "Vincular aplicação" do painel da etapa: abre esta etapa com o foco na escolha.
  etapaInicial?: string;
  // Veio do "Vincular aplicação" da aba Contexto: foco na escolha das aplicações do processo.
  focarAplicacoesDoProcesso?: boolean;
};

// Um erro de validação aponta para o campo (`campo` é o id dele); sem campo, fica só na barra.
type Erro = { texto: string; campo?: string };

// Etapa removida, guardada para "Desfazer" no mesmo lugar em que estava.
type Removida = { chave: string; texto: string; lugar: string | null; posicao: number; etapas: EtapaEd[]; anexos: AnexoEd[] };

const ErroContexto = createContext<Erro | null>(null);

// O campo apontado pelo erro ganha a borda de erro e a mensagem logo abaixo, e o leitor de tela
// lê as duas juntas. `descricao` é o id de outro texto que também descreve o campo.
function marcasDeErro(erro: Erro | null, id: string, descricao?: string) {
  const ativo = erro?.campo === id;
  const descritores = [descricao, ativo && `${id}-erro`].filter(Boolean).join(" ");
  return {
    props: { "aria-invalid": ativo || undefined, "aria-describedby": descritores || undefined },
    mensagem: ativo ? (
      <span id={`${id}-erro`} className="campo-erro">
        <Icone nome="alerta" tamanho={14} />
        {erro.texto}
      </span>
    ) : null,
  };
}

const INSTRUCOES_ARRASTE = {
  draggable:
    "Para mudar a etapa de lugar, aperte Espaço na alça, use as setas para cima e para baixo e aperte Espaço de novo para soltar. Esc cancela.",
};

const etapaVazia = (galhoChave: string | null = null): EtapaEd => ({
  chave: novaChave(),
  tipo: "TAREFA",
  titulo: "",
  descricao: "",
  responsavel: "",
  prazo: "",
  ferramentas: "",
  aplicacoes: [],
  setorId: null,
  subprocessoId: null,
  galhoChave,
  galhos: [],
});

const galhoVazio = (): GalhoEntrada => ({ chave: novaChave(), titulo: "", descricao: "" });

// O estado guarda todas as etapas numa lista só; cada uma sabe o seu lugar (tronco = null, ou um
// caminho de bifurcação). A ordem dentro de cada lugar é a ordem em que aparecem na lista.
const doLugar = (etapas: EtapaEd[], lugar: string | null) => etapas.filter((e) => e.galhoChave === lugar);

function reordenar(etapas: EtapaEd[], lugar: string | null, de: number, para: number) {
  return [...arrayMove(doLugar(etapas, lugar), de, para), ...etapas.filter((e) => e.galhoChave !== lugar)];
}

// Põe `novas` na posição `posicao` do lugar; sem posição, no fim dele.
function inserirNoLugar(etapas: EtapaEd[], lugar: string | null, novas: EtapaEd[], posicao?: number) {
  const seguinte = posicao === undefined ? undefined : doLugar(etapas, lugar)[posicao];
  const i = seguinte ? etapas.indexOf(seguinte) : etapas.length;
  return [...etapas.slice(0, i), ...novas, ...etapas.slice(i)];
}

const semMovimento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function irPara(el: HTMLElement) {
  el.scrollIntoView({ block: "center", behavior: semMovimento() ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
}

function irParaCampo(id: string) {
  const el = document.getElementById(id);
  if (el) irPara(el);
}

// Com todas as aplicações já na etapa, a escolha fica desligada e não aceita o foco: ele vai para a
// primeira etiqueta, que tem o botão de tirar.
function irParaAplicacoes(chave: string) {
  const escolha = document.getElementById(idEscolhaAplicacao(chave));
  const alvo =
    escolha instanceof HTMLSelectElement && escolha.disabled
      ? escolha.parentElement?.querySelector<HTMLElement>(".vinculo-tirar")
      : escolha;
  if (alvo) irPara(alvo);
}

function focarBloco(chave: string) {
  const raiz = document.querySelector(`[data-chave="${chave}"]`);
  (raiz?.querySelector<HTMLElement>(".bloco-cabeca .input") ?? raiz?.querySelector<HTMLElement>(".bloco-alca"))?.focus();
}

export function EditorProcesso({
  processoId,
  codigo,
  numeroVersao,
  setores,
  aplicacoes,
  podeEscolherSetor,
  inicial,
  importacao,
  etapaInicial,
  focarAplicacoesDoProcesso,
}: Props) {
  const router = useRouter();
  const [dados, setDados] = useState<DadosEditor>(inicial);
  // Só ao criar: depois, o acesso muda na aba Acesso do processo, fora das versões.
  const [visibilidade, setVisibilidade] = useState<Visibilidade>("SETOR");
  const [abertas, setAbertas] = useState<Set<string>>(
    () => new Set(etapaInicial && inicial.etapas.some((e) => e.chave === etapaInicial) ? [etapaInicial] : []),
  );
  const [escolhendo, setEscolhendo] = useState<{ trocar: string | null; galho: string | null; posicao?: number } | null>(null);
  const [inserindo, setInserindo] = useState<{ lugar: string | null; posicao: number } | null>(null);
  const [erro, setErro] = useState<Erro | null>(null);
  const [alterado, setAlterado] = useState(Boolean(importacao));
  const [removida, setRemovida] = useState<Removida | null>(null);
  // Caminho com etapas esperando a confirmação para sair.
  const [removendoGalho, setRemovendoGalho] = useState<{ decisao: string; galho: GalhoEntrada; texto: string } | null>(null);
  // Etapa que acabou de mudar de lugar: o fundo pisca uma vez para o olho acompanhar.
  const [movida, setMovida] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const [salvando, iniciar] = useTransition();
  const novo = !processoId;

  const setorProcesso = setores.find((s) => s.id === dados.setorId) ?? setores[0];
  const porId = useMemo(() => new Map(setores.map((s) => [s.id, s])), [setores]);

  useSaidaProtegida(alterado && !salvando, "Há alterações não salvas neste processo. Sair mesmo assim e descartá-las?");

  useEffect(() => {
    if (etapaInicial) irParaAplicacoes(etapaInicial);
    else if (focarAplicacoesDoProcesso) irParaAplicacoes(CHAVE_DO_PROCESSO);
  }, [etapaInicial, focarAplicacoesDoProcesso]);

  useEffect(() => {
    if (!movida) return;
    const t = window.setTimeout(() => setMovida(null), 700);
    return () => window.clearTimeout(t);
  }, [movida]);

  function limparErro(campo: string) {
    setErro((e) => (e?.campo === campo ? null : e));
  }

  function mudar(parcial: Partial<DadosEditor>) {
    setDados((d) => ({ ...d, ...parcial }));
    setAlterado(true);
    if ("titulo" in parcial) limparErro("titulo");
    if ("mudancas" in parcial) limparErro("mudancas");
  }

  function mudarEtapa(chave: string, parcial: Partial<EtapaEd>) {
    setDados((d) => ({ ...d, etapas: d.etapas.map((e) => (e.chave === chave ? { ...e, ...parcial } : e)) }));
    setAlterado(true);
    if ("titulo" in parcial) limparErro(`titulo-${chave}`);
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

  // Mostra o erro no campo e leva a pessoa até ele. Espera a tela redesenhar: a mensagem entra
  // embaixo do campo, e a etapa pode ter acabado de abrir.
  function apontar(campo: string, texto: string) {
    setErro({ texto, campo });
    setTimeout(() => irParaCampo(campo), 30);
  }

  function adicionarTarefa(galho: string | null = null, posicao?: number) {
    const e = etapaVazia(galho);
    mudar({ etapas: inserirNoLugar(dados.etapas, galho, [e], posicao) });
    setInserindo(null);
    alternar(e.chave, true);
    setTimeout(() => document.getElementById(`titulo-${e.chave}`)?.focus(), 30);
  }

  function adicionarBifurcacao(posicao?: number) {
    const e: EtapaEd = { ...etapaVazia(), tipo: "DECISAO", galhos: [galhoVazio(), galhoVazio()] };
    mudar({ etapas: inserirNoLugar(dados.etapas, null, [e], posicao) });
    setInserindo(null);
    setTimeout(() => document.getElementById(`titulo-${e.chave}`)?.focus(), 30);
  }

  function mudarGalhos(decisao: string, atualizar: (galhos: GalhoEntrada[]) => GalhoEntrada[]) {
    setDados((d) => ({ ...d, etapas: d.etapas.map((e) => (e.chave === decisao ? { ...e, galhos: atualizar(e.galhos) } : e)) }));
    setAlterado(true);
  }

  // Remover um caminho vazio não perde trabalho, então não pede confirmação.
  function pedirRemocaoGalho(decisao: string, galho: GalhoEntrada) {
    const n = doLugar(dados.etapas, galho.chave).length;
    if (!n) return removerGalho(decisao, galho);
    const nome = galho.titulo || "sem nome";
    setRemovendoGalho({ decisao, galho, texto: `Remover o caminho "${nome}" e ${n === 1 ? "a etapa dele" : `as ${n} etapas dele`}?` });
  }

  function removerGalho(decisao: string, galho: GalhoEntrada) {
    const etapasDoGalho = doLugar(dados.etapas, galho.chave);
    const saem = new Set(etapasDoGalho.map((e) => e.chave));
    setDados((d) => ({
      ...d,
      etapas: d.etapas
        .filter((e) => !saem.has(e.chave))
        .map((e) => (e.chave === decisao ? { ...e, galhos: e.galhos.filter((g) => g.chave !== galho.chave) } : e)),
      anexos: d.anexos.filter((a) => !(a.etapaChave && saem.has(a.etapaChave))),
    }));
    if (removida?.lugar === galho.chave) setRemovida(null);
    setAlterado(true);
    // A lixeira do caminho sai da tela junto com ele; o foco vai para a pergunta da bifurcação.
    setTimeout(() => document.getElementById(`titulo-${decisao}`)?.focus(), 30);
  }

  function escolherSub(p: ItemBusca) {
    const info: InfoSub = {
      codigo: p.codigo,
      titulo: p.titulo,
      setor: p.setor,
      numeros: p.numeros,
    };
    if (escolhendo?.trocar) {
      mudarEtapa(escolhendo.trocar, { subprocessoId: p.id, titulo: p.titulo, sub: info });
    } else {
      const lugar = escolhendo?.galho ?? null;
      const nova: EtapaEd = { ...etapaVazia(lugar), tipo: "SUBPROCESSO", titulo: p.titulo, subprocessoId: p.id, sub: info };
      mudar({ etapas: inserirNoLugar(dados.etapas, lugar, [nova], escolhendo?.posicao) });
      setTimeout(() => focarBloco(nova.chave), 30);
    }
    setInserindo(null);
    setEscolhendo(null);
  }

  // Remover não pede confirmação: "Desfazer" aparece no lugar da etapa. Uma bifurcação sai junto
  // com as etapas de todos os caminhos dela.
  function remover(chave: string, rotulo: string) {
    const alvo = dados.etapas.find((e) => e.chave === chave);
    if (!alvo) return;
    const lugar = alvo.galhoChave;
    const galhos = new Set(alvo.galhos.map((g) => g.chave));
    const saem = dados.etapas.filter((e) => e.chave === chave || (e.galhoChave && galhos.has(e.galhoChave)));
    const chaves = new Set(saem.map((e) => e.chave));
    const anexosSaem = dados.anexos.filter((a) => a.etapaChave && chaves.has(a.etapaChave));
    const junto = [
      saem.length > 1 && plural(saem.length - 1, "etapa dos caminhos", "etapas dos caminhos"),
      anexosSaem.length > 0 && plural(anexosSaem.length, "anexo", "anexos"),
    ].filter((x): x is string => !!x);
    const nome = alvo.tipo === "DECISAO" ? "Bifurcação" : "Etapa";
    const texto = `${nome} ${rotulo}${alvo.titulo ? ` “${alvo.titulo}”` : ""} removida${junto.length ? `, com ${juntarComE(junto)}` : ""}.`;
    setRemovida({ chave, texto, lugar, posicao: doLugar(dados.etapas, lugar).indexOf(alvo), etapas: saem, anexos: anexosSaem });
    mudar({
      etapas: dados.etapas.filter((e) => !chaves.has(e.chave)),
      anexos: dados.anexos.filter((a) => !(a.etapaChave && chaves.has(a.etapaChave))),
    });
  }

  function desfazerRemocao() {
    if (!removida) return;
    const principal = removida.etapas.find((e) => e.chave === removida.chave);
    if (!principal) return;
    const dosCaminhos = removida.etapas.filter((e) => e !== principal);
    mudar({
      etapas: [...inserirNoLugar(dados.etapas, removida.lugar, [principal], removida.posicao), ...dosCaminhos],
      anexos: [...dados.anexos, ...removida.anexos],
    });
    setRemovida(null);
    setTimeout(() => focarBloco(removida.chave), 30);
  }

  // O aviso some: o foco vai para a etapa que agora ocupa o lugar da removida ou, se ela era a
  // última, para o botão de adicionar etapa daquele lugar.
  function dispensarRemocao() {
    if (!removida) return;
    const seguinte = doLugar(dados.etapas, removida.lugar)[removida.posicao];
    const adicionar = removida.lugar ? `adicionar-${removida.lugar}` : "adicionar-etapa";
    setRemovida(null);
    setTimeout(() => (seguinte ? focarBloco(seguinte.chave) : document.getElementById(adicionar)?.focus()), 30);
  }

  function duplicar(chave: string) {
    const i = dados.etapas.findIndex((e) => e.chave === chave);
    // Arquivos e prints ainda subindo (ou que falharam) ficam só na etapa original.
    const copia = {
      ...dados.etapas[i],
      chave: novaChave(),
      titulo: `${dados.etapas[i].titulo} (cópia)`,
      descricao: semPrintPendente(dados.etapas[i].descricao),
    };
    const anexosCopia = dados.anexos
      .filter((a) => a.etapaChave === chave && !a.enviando && !a.erro)
      .map((a) => ({ ...a, chave: novaChave(), etapaChave: copia.chave }));
    const etapas = [...dados.etapas];
    etapas.splice(i + 1, 0, copia);
    mudar({ etapas, anexos: [...dados.anexos, ...anexosCopia] });
    setTimeout(() => document.getElementById(`titulo-${copia.chave}`)?.focus(), 30);
  }

  function anunciarPosicao(etapa: EtapaEd, posicao: number, total: number) {
    setMovida(etapa.chave);
    setAnuncio(`Etapa “${etapa.titulo || "sem título"}” agora na posição ${posicao} de ${total}.`);
  }

  function mover(chave: string, delta: number) {
    const lugar = dados.etapas.find((e) => e.chave === chave)?.galhoChave ?? null;
    const lista = doLugar(dados.etapas, lugar);
    const i = lista.findIndex((e) => e.chave === chave);
    const j = i + delta;
    if (j < 0 || j >= lista.length) return;
    mudar({ etapas: reordenar(dados.etapas, lugar, i, j) });
    anunciarPosicao(lista[i], j + 1, lista.length);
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
    setMovida(lista[de].chave);
  }

  // O que o leitor de tela ouve ao arrastar: o título e a posição da etapa, nunca a chave interna.
  function anunciosArraste(lugar: string | null): Announcements {
    const lista = doLugar(dados.etapas, lugar);
    const nome = (id: string | number) => `“${lista.find((e) => e.chave === id)?.titulo || "sem título"}”`;
    const posicao = (id: string | number) => `posição ${lista.findIndex((e) => e.chave === id) + 1} de ${lista.length}`;
    return {
      onDragStart: ({ active }) => `Etapa ${nome(active.id)} pega, na ${posicao(active.id)}.`,
      onDragOver: ({ active, over }) =>
        over ? `Etapa ${nome(active.id)} sobre a ${posicao(over.id)}.` : `Etapa ${nome(active.id)} fora da lista.`,
      onDragEnd: ({ active, over }) =>
        over ? `Etapa ${nome(active.id)} solta na ${posicao(over.id)}.` : `Etapa ${nome(active.id)} voltou para onde estava.`,
      onDragCancel: ({ active }) => `Movimento cancelado. A etapa ${nome(active.id)} continua na ${posicao(active.id)}.`,
    };
  }

  function salvar() {
    setErro(null);
    if (dados.titulo.trim().length < 3) return apontar("titulo", "Dê um título ao processo.");
    for (const d of dados.etapas.filter((e) => e.tipo === "DECISAO")) {
      if (d.titulo.trim().length < 2) {
        return apontar(`titulo-${d.chave}`, "Escreva a pergunta ou o critério de cada bifurcação (ex.: “Tipo de condômino”).");
      }
      if (d.galhos.length < 2) return apontar(`titulo-${d.chave}`, `A bifurcação "${d.titulo}" precisa de pelo menos dois caminhos.`);
      const semNome = d.galhos.find((g) => !g.titulo.trim());
      if (semNome) return apontar(`galho-${semNome.chave}`, `Dê um nome a todos os caminhos da bifurcação "${d.titulo}".`);
    }
    const semTitulo = dados.etapas.find((e) => e.tipo === "TAREFA" && e.titulo.trim().length < 2);
    if (semTitulo) {
      alternar(semTitulo.chave, true);
      const lugar = semTitulo.galhoChave;
      const galho = lugar ? dados.etapas.flatMap((e) => e.galhos).find((g) => g.chave === lugar) : null;
      const n = doLugar(dados.etapas, lugar).indexOf(semTitulo) + 1;
      return apontar(`titulo-${semTitulo.chave}`, galho ? `Dê um título à etapa ${n} do caminho "${galho.titulo}".` : `Dê um título à etapa ${n}.`);
    }
    const tudo = JSON.stringify(dados);
    if (dados.anexos.some((a) => a.enviando)) return setErro({ texto: "Aguarde o envio dos arquivos terminar." });
    if (tudo.includes(MARCADOR_ENVIO)) return setErro({ texto: "Aguarde o envio dos prints terminar." });
    if (tudo.includes(MARCADOR_FALHA)) {
      return setErro({ texto: "Um print não foi enviado. Use “Tentar de novo” nele ou remova-o antes de salvar." });
    }
    if (dados.anexos.some((a) => a.erro)) return setErro({ texto: "Remova os anexos que falharam no envio antes de salvar." });
    if (!novo && dados.mudancas.trim().length < 3) {
      return apontar("mudancas", "Conte o que mudou nesta versão — é isso que forma o histórico do processo.");
    }

    iniciar(async () => {
      // Erro de rede ou do servidor não pode derrubar o editor: o que foi digitado continua na tela.
      const r = await salvarProcesso({
        processoId,
        versaoBase: processoId ? numeroVersao - 1 : null,
        setorId: dados.setorId,
        visibilidade: novo ? visibilidade : null,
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
        aplicacoes: dados.aplicacoes,
        etapas: dados.etapas.map(({ sub: _sub, ...e }) => e),
        anexos: dados.anexos.map(({ enviando: _e, erro: _er, ...a }) => ({ ...a, url: a.url && a.url !== "https://" ? a.url : null })),
      }).catch(() => ({
        ok: false as const,
        erro: "Não foi possível falar com o servidor. Confira a conexão e tente de novo — nada do que você digitou foi perdido.",
      }));
      if (!r.ok) {
        setErro({ texto: r.erro });
        return;
      }
      setAlterado(false);
      // Sem router.refresh(): o revalidatePath da ação já atualiza a tela, e um refresh depois da
      // navegação poderia chegar sem o ?registrada e tirar a confirmação da página.
      router.push(`/processos/${r.id}?registrada=${numeroVersao}`);
    });
  }

  const setorDaEtapa = (e: EtapaEd) => (e.tipo === "SUBPROCESSO" && e.sub ? e.sub.setor : (e.setorId && porId.get(e.setorId)) || setorProcesso);

  // Uma lista ordenável de etapas: o tronco (lugar = null) ou um caminho. `prefixo` numera como
  // nas visões do processo: 3, 3A.1, 3A.2… Num caminho, `setorDaBifurcacao` é o setor de onde ele
  // parte: o chip do setor só aparece na etapa em que o setor muda.
  function listaEtapas(lugar: string | null, prefixo: string, setorDaBifurcacao?: SetorMini) {
    const lista = doLugar(dados.etapas, lugar);
    const tronco = doLugar(dados.etapas, null);
    const desfazer = removida?.lugar === lugar && (
      <DesfazerAqui texto={removida.texto} aoDesfazer={desfazerRemocao} aoDispensar={dispensarRemocao} />
    );
    const posicaoDesfazer = removida ? Math.min(removida.posicao, lista.length) : -1;
    const rotuloDe = (i: number) => (prefixo ? `${prefixo}.${i + 1}` : `${i + 1}`);
    const inserirAqui = (posicao: number) => (
      <InserirAqui
        entre={`${rotuloDe(posicao - 1)} e ${rotuloDe(posicao)}`}
        aberto={inserindo?.lugar === lugar && inserindo.posicao === posicao}
        aoAbrir={() => setInserindo({ lugar, posicao })}
        aoFechar={() => setInserindo(null)}
        aoEtapa={() => adicionarTarefa(lugar, posicao)}
        aoSubprocesso={() => setEscolhendo({ trocar: null, galho: lugar, posicao })}
        aoBifurcacao={lugar ? undefined : () => adicionarBifurcacao(posicao)}
      />
    );
    return (
      <DndContext
        id={`etapas-${lugar ?? "tronco"}`}
        sensors={sensores}
        collisionDetection={closestCenter}
        onDragEnd={(ev) => soltar(lugar, ev)}
        accessibility={{ announcements: anunciosArraste(lugar), screenReaderInstructions: INSTRUCOES_ARRASTE }}
      >
        <SortableContext items={lista.map((e) => e.chave)} strategy={verticalListSortingStrategy}>
          <div className="blocos">
            {lista.map((e, i) => {
              const rotulo = rotuloDe(i);
              const setorAntes = i === 0 ? setorDaBifurcacao : setorDaEtapa(lista[i - 1]);
              const comum = {
                etapa: e,
                rotulo,
                indice: i,
                total: lista.length,
                setor: setorDaEtapa(e),
                setorProcesso,
                setores,
                aberta: abertas.has(e.chave),
                movida: movida === e.chave,
                aoAlternar: () => alternar(e.chave),
                aoMudar: (p: Partial<EtapaEd>) => mudarEtapa(e.chave, p),
                aoRemover: () => remover(e.chave, rotulo),
                aoMover: (d: number) => mover(e.chave, d),
              };
              return (
                <Fragment key={e.chave}>
                  {i > 0 && inserirAqui(i)}
                  {posicaoDesfazer === i && desfazer}
                  {e.tipo === "DECISAO" ? (
                    <BlocoDecisao {...comum} ultima={!lugar && i === tronco.length - 1}>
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
                      {...comum}
                      mostrarSetor={!lugar || setorAntes?.id !== comum.setor.id}
                      anexos={dados.anexos}
                      aplicacoes={aplicacoes}
                      aoMudarAnexos={mudarAnexos}
                      aoDuplicar={() => duplicar(e.chave)}
                      aoTrocar={() => setEscolhendo({ trocar: e.chave, galho: lugar })}
                    />
                  )}
                </Fragment>
              );
            })}
            {posicaoDesfazer === lista.length && desfazer}
          </div>
        </SortableContext>
      </DndContext>
    );
  }

  function galhoEditor(decisao: EtapaEd, g: GalhoEntrada, gi: number, prefixo: string) {
    const letra = LETRAS[gi];
    const total = decisao.galhos.length;
    const vazio = doLugar(dados.etapas, g.chave).length === 0 && removida?.lugar !== g.chave;
    const moverGalho = (delta: number) => mudarGalhos(decisao.chave, (gs) => arrayMove(gs, gi, gi + delta));
    const idNome = `galho-${g.chave}`;
    const marcas = marcasDeErro(erro, idNome);
    return (
      <div key={g.chave} className="galho-editor">
        <div className="galho-cabeca">
          <span className="galho-letra" aria-hidden>
            {letra}
          </span>
          <CampoTitulo
            id={idNome}
            className="galho-nome"
            valor={g.titulo}
            title={g.titulo || undefined}
            placeholder="Nome do caminho (ex.: Pessoa jurídica)"
            aria-label={`Nome do caminho ${letra}`}
            {...marcas.props}
            aoMudar={(titulo) => {
              mudarGalhos(decisao.chave, (gs) => gs.map((x) => (x.chave === g.chave ? { ...x, titulo } : x)));
              limparErro(idNome);
            }}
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
              onClick={() => pedirRemocaoGalho(decisao.chave, g)}
              aria-label={`Remover caminho ${letra}`}
              title={total <= 2 ? "Uma bifurcação precisa de pelo menos dois caminhos" : "Remover caminho"}
            >
              <Icone nome="lixeira" tamanho={16} />
            </button>
          </div>
        </div>
        {marcas.mensagem}
        <input
          className="input galho-quando"
          value={g.descricao}
          placeholder="Quando seguir por este caminho? (opcional)"
          aria-label={`Quando seguir pelo caminho ${letra}`}
          onChange={(ev) => mudarGalhos(decisao.chave, (gs) => gs.map((x) => (x.chave === g.chave ? { ...x, descricao: ev.target.value } : x)))}
        />
        {listaEtapas(g.chave, prefixo, setorDaEtapa(decisao))}
        {vazio && <p className="suave galho-vazio">Nenhuma etapa neste caminho ainda.</p>}
        <div className="grupo-botoes galho-adicionar">
          <button id={`adicionar-${g.chave}`} type="button" className="btn btn-secundario btn-sm" onClick={() => adicionarTarefa(g.chave)}>
            <Icone nome="mais" tamanho={16} /> Etapa
          </button>
          <button type="button" className="btn btn-secundario btn-sm" onClick={() => setEscolhendo({ trocar: null, galho: g.chave })}>
            <Icone nome="subprocesso" tamanho={16} /> Encaixar subprocesso
          </button>
        </div>
      </div>
    );
  }

  const erroTitulo = marcasDeErro(erro, "titulo");
  const erroMudancas = marcasDeErro(erro, "mudancas", novo ? undefined : "mudancas-apoio");
  const mudancasPreenchidas = dados.mudancas.trim().length >= 3;

  const campoMudancas = (
    <>
      <textarea
        id="mudancas"
        className="textarea"
        rows={3}
        value={dados.mudancas}
        onChange={(e) => mudar({ mudancas: e.target.value })}
        placeholder={novo ? "Primeiro registro do processo." : "Descreva a mudança e o motivo."}
        aria-labelledby="mudancas-titulo"
        {...erroMudancas.props}
      />
      {erroMudancas.mensagem}
    </>
  );

  return (
    <ErroContexto value={erro}>
      <CabecalhoPagina
        trilha={
          <div className="trilha">
            <Link href="/processos">Processos</Link>
            <Icone nome="chevron-direita" tamanho={12} />
            {processoId ? <Link href={`/processos/${processoId}`}>{codigo}</Link> : <span>Novo</span>}
          </div>
        }
        titulo={
          novo ? (
            <>
              Documentar <b>processo</b>
            </>
          ) : (
            <>
              Registrar <b>versão {numeroVersao}</b>
            </>
          )
        }
        apoio={
          novo
            ? "Descreva como o processo é feito hoje, monte as etapas e anexe o que for preciso para executá-lo."
            : "A versão atual fica guardada no histórico. Ajuste o que mudou na forma de fazer e conte o motivo da mudança."
        }
      />

      {importacao && (
        <div className="aviso atencao editor-importado" role="status">
          <Icone nome="importar" tamanho={18} />
          <div>
            <p>
              Processo importado de <b>{importacao.origem}</b>. Revise as etapas e clique em <b>Salvar processo</b>: até lá, nada
              foi gravado. Este rascunho fica disponível por 24 horas.
            </p>
            {importacao.avisos.length > 0 && (
              <ul>
                {importacao.avisos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="editor">
        <div>
          {!novo && (
            <section className="editor-secao editor-mudanca">
              <h2 id="mudancas-titulo" className="titulo-secao">
                O que mudou nesta versão
              </h2>
              <span className="marcador" />
              <p id="mudancas-apoio" className="editor-mudanca-apoio">
                Obrigatório: é isso que forma o histórico do processo. Ex.: “A minuta passou a ser gerada pelo Claude com a
                skill X; a conferência manual saiu.”
              </p>
              {campoMudancas}
            </section>
          )}

          <section className="editor-secao">
            <div className="editor-secao-cabeca">
              <span className="editor-passo">1</span>
              <div>
                <h2>Identificação</h2>
                <p>Um título que qualquer pessoa da Galwan entenda.</p>
              </div>
            </div>
            <div className="pilha campos">
              <div className="campo">
                <label htmlFor="titulo">Título do processo</label>
                <input
                  id="titulo"
                  className="input editor-titulo"
                  value={dados.titulo}
                  title={dados.titulo || undefined}
                  onChange={(e) => mudar({ titulo: e.target.value })}
                  placeholder="Ex.: Elaboração do contrato de adesão ao condomínio"
                  {...erroTitulo.props}
                />
                {erroTitulo.mensagem}
              </div>
              <div className="campo">
                <label htmlFor="resumo">Resumo</label>
                <textarea
                  id="resumo"
                  className="textarea editor-resumo"
                  rows={2}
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
                    <div className="campo-valor">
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
              {aplicacoes.length > 0 && (
                <CampoAplicacoes
                  chave={CHAVE_DO_PROCESSO}
                  ids={dados.aplicacoes}
                  disponiveis={aplicacoes}
                  aoMudar={(ids) => mudar({ aplicacoes: ids })}
                  rotulo="Aplicações em que o processo acontece"
                  ajuda="Use quando o processo é feito quase todo dentro de uma aplicação, como o Galwan CRM. Para uma etapa só, vincule na própria etapa."
                />
              )}
              {novo && (
                <div className="campo" role="radiogroup" aria-labelledby="visibilidade-rotulo">
                  <span id="visibilidade-rotulo" className="campo-rotulo">
                    Quem pode ver
                  </span>
                  <EscolhaVisibilidade
                    setorNome={setorProcesso.nome}
                    valor={visibilidade}
                    aoMudar={(v) => {
                      setVisibilidade(v);
                      setAlterado(true);
                    }}
                  />
                  <p className="campo-ajuda">
                    Todo o setor {setorProcesso.nome} sempre vê.
                    {visibilidade !== "PUBLICO" && " Para abrir a outros setores, marque-os na aba Acesso depois de salvar."}
                  </p>
                </div>
              )}
            </div>
          </section>

          <section className="editor-secao">
            <div className="editor-secao-cabeca">
              <span className="editor-passo">2</span>
              <div>
                <h2>Contexto</h2>
                <p>O contexto que alguém precisaria para assumir este processo amanhã.</p>
              </div>
            </div>
            <details className="dica">
              <summary>
                <Icone nome="imagem" tamanho={16} /> Como colocar um print
                <Icone nome="chevron-baixo" tamanho={16} />
              </summary>
              <p>
                Tire um print da tela (Win+Shift+S, no Windows) e cole com Ctrl+V no ponto do texto em que ele deve
                aparecer. Vale para qualquer campo de texto do editor, inclusive o “Como fazer” de cada etapa. No celular,
                use “Inserir print”. Depois, “Marcar” destaca o que deve ser clicado ou preenchido.
              </p>
            </details>
            <div className="pilha campos">
              <div className="linha-campos linha-campos-largos">
                <div className="campo">
                  <label htmlFor="objetivo">Objetivo</label>
                  <textarea id="objetivo" className="textarea" rows={3} value={dados.objetivo} onChange={(e) => mudar({ objetivo: e.target.value })} placeholder="Para que este processo existe?" />
                </div>
                <div className="campo">
                  <label htmlFor="gatilho">Quando começa</label>
                  <textarea id="gatilho" className="textarea" rows={3} value={dados.gatilho} onChange={(e) => mudar({ gatilho: e.target.value })} placeholder="O que faz o processo começar?" />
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
              />
            </div>
          </section>

          <section className="editor-secao">
            <div className="editor-secao-cabeca">
              <span className="editor-passo">3</span>
              <div>
                <h2>Etapas</h2>
                <p>Arraste pela alça para mudar a ordem.</p>
              </div>
            </div>

            {listaEtapas(null, "")}

            {!dados.etapas.length && !removida && (
              <div className="vazio compacto">
                <Icone nome="processos" tamanho={28} />
                <span>Nenhuma etapa ainda. Comece pela primeira.</span>
              </div>
            )}

            <div className="adicionar-blocos">
              <button id="adicionar-etapa" type="button" className="adicionar" onClick={() => adicionarTarefa()}>
                <span className="adicionar-icone">
                  <Icone nome="mais" />
                </span>
                <span>
                  <strong>Adicionar etapa</strong>
                  <small>Uma tarefa feita por alguém</small>
                </span>
              </button>
              <button type="button" className="adicionar" onClick={() => setEscolhendo({ trocar: null, galho: null })}>
                <span className="adicionar-icone">
                  <Icone nome="subprocesso" />
                </span>
                <span>
                  <strong>Encaixar subprocesso</strong>
                  <small>Um processo que já existe, mantido pelo setor dele</small>
                </span>
              </button>
              <button type="button" className="adicionar" onClick={() => adicionarBifurcacao()}>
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

          {novo && (
            <section className="editor-secao">
              <div className="editor-secao-cabeca">
                <span className="editor-passo">5</span>
                <div>
                  <h2 id="mudancas-titulo">Observações do registro</h2>
                  <p>Opcional. Ex.: “Processo como é feito hoje, levantado com a equipe.”</p>
                </div>
              </div>
              {campoMudancas}
            </section>
          )}
        </div>

        <aside className="editor-previa">
          <div className="rotulo">Como vai ficar</div>
          <p className="suave previa-nome">{dados.titulo || "Processo sem título"}</p>
          <div className="previa-blocos">
            {doLugar(dados.etapas, null).map((e, i) => {
              const s = setorDaEtapa(e);
              return (
                <div key={e.chave}>
                  <div
                    className={`previa-bloco${e.tipo === "DECISAO" ? " decisao" : ""}`}
                    style={estiloSetor(s.cor)}
                  >
                    <b>{i + 1}</b>
                    {e.tipo === "SUBPROCESSO" && <Icone nome="subprocesso" tamanho={14} />}
                    {e.tipo === "DECISAO" && <Icone nome="galhos" tamanho={14} />}
                    <span>{e.titulo || (e.tipo === "DECISAO" ? "Bifurcação sem pergunta" : "Etapa sem título")}</span>
                  </div>
                  {e.sub && e.sub.numeros.trechos.length > 0 && (
                    <div className="previa-filhos" style={estiloSetor(s.cor)}>
                      <FaixaPercurso variante="fina" trechos={e.sub.numeros.trechos} />
                    </div>
                  )}
                  {e.tipo === "DECISAO" && (
                    <ul className="previa-galhos">
                      {e.galhos.map((g, gi) => (
                        <li key={g.chave}>
                          <b>
                            {i + 1}
                            {LETRAS[gi]}
                          </b>{" "}
                          {g.titulo || "Caminho sem nome"}{" "}
                          <span className="suave">· {plural(doLugar(dados.etapas, g.chave).length, "etapa", "etapas")}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
            {!dados.etapas.length && <p className="suave">As etapas aparecem aqui conforme você monta.</p>}
          </div>
          {dados.etapas.length > 0 && (
            <div className="previa-setores">
              <div className="rotulo">Setores envolvidos</div>
              <div className="grupo-botoes justo">
                {[...new Map(dados.etapas.map((e) => [setorDaEtapa(e).id, setorDaEtapa(e)])).values()].map((s) => (
                  <ChipSetor key={s.id} setor={s} />
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      <p className="sr-only" aria-live="polite">
        {anuncio}
      </p>

      <div className="editor-barra">
        <div className="editor-barra-estado">
          {erro ? (
            <div className="aviso erro" role={erro.campo ? undefined : "alert"}>
              <Icone nome="alerta" />
              <span>{erro.texto}</span>
              {erro.campo && (
                <button type="button" className="btn btn-secundario btn-sm" onClick={() => erro.campo && irParaCampo(erro.campo)}>
                  Ir para o campo
                </button>
              )}
            </div>
          ) : (
            <span className="estado-salvar">
              <span className="estado-alteracoes" data-pendente={alterado || undefined}>
                {alterado ? "Alterações não salvas" : "Nenhuma alteração"}
              </span>
              {!novo && (
                <span className="estado-mudancas" data-falta={!mudancasPreenchidas || undefined}>
                  O que mudou: {mudancasPreenchidas ? "preenchido" : "falta preencher"}
                </span>
              )}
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

      {removendoGalho && (
        <Modal
          titulo="Remover caminho"
          aoFechar={() => setRemovendoGalho(null)}
          rodape={
            <>
              {/* data-fechar: o foco ao abrir pula o Cancelar e vai para a confirmação, como na caixa de confirmação do navegador. */}
              <button type="button" className="btn btn-fantasma" onClick={() => setRemovendoGalho(null)} data-fechar>
                Cancelar
              </button>
              {/* O foco abre neste botão; a descrição faz o leitor de tela ler a pergunta junto, como na caixa de confirmação do navegador. */}
              <button
                type="button"
                className="btn btn-perigo"
                aria-describedby="remover-caminho-texto"
                onClick={() => {
                  removerGalho(removendoGalho.decisao, removendoGalho.galho);
                  setRemovendoGalho(null);
                }}
              >
                Remover caminho
              </button>
            </>
          }
        >
          <p id="remover-caminho-texto">{removendoGalho.texto}</p>
        </Modal>
      )}
    </ErroContexto>
  );
}

// "Inserir aqui" entre duas etapas: aparece ao passar o mouse ou com o foco (sempre, no toque) e
// abre, ali mesmo, as mesmas opções dos cartões do fim da lista.
// `entre` ("2A.1 e 2A.2") diz ao leitor de tela onde fica cada um; na tela, todos se chamam "Inserir aqui".
function InserirAqui({
  entre,
  aberto,
  aoAbrir,
  aoFechar,
  aoEtapa,
  aoSubprocesso,
  aoBifurcacao,
}: {
  entre: string;
  aberto: boolean;
  aoAbrir: () => void;
  aoFechar: () => void;
  aoEtapa: () => void;
  aoSubprocesso: () => void;
  aoBifurcacao?: () => void;
}) {
  const botao = useRef<HTMLButtonElement>(null);
  const primeira = useRef<HTMLButtonElement>(null);
  const montado = useRef(false);

  // Abrir leva o foco à primeira opção; fechar devolve ao "Inserir aqui".
  useEffect(() => {
    if (!montado.current) {
      montado.current = true;
      return;
    }
    (aberto ? primeira : botao).current?.focus();
  }, [aberto]);

  if (!aberto) {
    return (
      <div className="inserir-aqui">
        <button ref={botao} type="button" className="inserir-aqui-botao" onClick={aoAbrir}>
          <Icone nome="mais" tamanho={14} /> Inserir aqui<span className="sr-only">, entre as etapas {entre}</span>
        </button>
      </div>
    );
  }
  return (
    <div className="inserir-aqui" data-aberto onKeyDown={(e) => e.key === "Escape" && aoFechar()}>
      <div className="inserir-opcoes" role="group" aria-label={`Inserir entre as etapas ${entre}`}>
        <span className="suave">Inserir aqui:</span>
        <button ref={primeira} type="button" className="btn btn-secundario btn-sm" onClick={aoEtapa}>
          <Icone nome="mais" tamanho={16} /> Etapa
        </button>
        <button type="button" className="btn btn-secundario btn-sm" onClick={aoSubprocesso}>
          <Icone nome="subprocesso" tamanho={16} /> Subprocesso
        </button>
        {aoBifurcacao && (
          <button type="button" className="btn btn-secundario btn-sm" onClick={aoBifurcacao}>
            <Icone nome="galhos" tamanho={16} /> Bifurcação
          </button>
        )}
        <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} aria-label="Cancelar inserção">
          <Icone nome="fechar" tamanho={14} />
        </button>
      </div>
    </div>
  );
}

// Duplicar e remover num menu "⋯": com subir, descer e abrir, a linha da etapa fica com menos
// botões e o título ganha espaço. <details> nativo, fechado também por Esc e por clique fora.
function MenuBloco({ rotulo, aoDuplicar, aoRemover }: { rotulo: string; aoDuplicar?: () => void; aoRemover: () => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberto]);

  function fechar(focar: boolean) {
    if (!ref.current) return;
    ref.current.open = false;
    if (focar) ref.current.querySelector("summary")?.focus();
  }

  return (
    <details
      ref={ref}
      className="bloco-menu"
      onToggle={(e) => setAberto(e.currentTarget.open)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && ref.current?.open) {
          e.stopPropagation();
          fechar(true);
        }
      }}
      onBlur={(e) => {
        // Só o Tab para fora fecha aqui; o clique fora é tratado no pointerdown.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) fechar(false);
      }}
    >
      <summary className="btn btn-fantasma btn-icone btn-sm" aria-label={`Mais ações da etapa ${rotulo}`} title="Mais ações">
        <Icone nome="mais-acoes" tamanho={16} />
      </summary>
      <div className="bloco-menu-lista">
        {aoDuplicar && (
          <button
            type="button"
            onClick={() => {
              fechar(false);
              aoDuplicar();
            }}
          >
            <Icone nome="copiar" tamanho={16} /> Duplicar
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            fechar(false);
            aoRemover();
          }}
        >
          <Icone nome="lixeira" tamanho={16} /> Remover
        </button>
      </div>
    </details>
  );
}

// Com um print subindo ou que falhou, recolher a etapa desmontaria o campo e perderia o arquivo:
// o botão leva até o print, que diz o que fazer, e a etapa continua aberta.
// O rótulo fica num elemento só: o vão do .btn separa o texto do resto, não as palavras entre si.
function BotaoAbrir({
  aberta,
  rotulo,
  corpo,
  printPendente,
  aoAlternar,
}: {
  aberta: boolean;
  rotulo: string;
  corpo: string;
  printPendente: boolean;
  aoAlternar: () => void;
}) {
  function clicar() {
    const print = aberta && printPendente ? document.getElementById(corpo)?.querySelector<HTMLElement>('.bloco-print:not([data-estado="print"])') : null;
    if (!print) return aoAlternar();
    print.scrollIntoView({ block: "center", behavior: semMovimento() ? "auto" : "smooth" });
    (print.querySelector<HTMLElement>("button") ?? print).focus({ preventScroll: true });
  }

  return (
    <button
      type="button"
      className="btn btn-fantasma btn-sm"
      onClick={clicar}
      aria-expanded={aberta}
      aria-controls={corpo}
      title={aberta && printPendente ? "Há um print sem enviar nesta etapa" : undefined}
    >
      {aberta ? (
        <span>
          Recolher<span className="sr-only"> detalhes da etapa {rotulo}</span>
        </span>
      ) : (
        <span>
          Abrir<span className="bloco-abrir-extra"> detalhes</span>
          <span className="sr-only"> da etapa {rotulo}</span>
        </span>
      )}
    </button>
  );
}

// Título de etapa, pergunta de bifurcação e nome de caminho: o campo quebra a linha em vez de
// cortar o texto (num caminho, no celular, sobra pouca largura), mas o título continua sendo uma
// linha só: Enter não quebra e a quebra que vier colada vira espaço.
function CampoTitulo({
  valor,
  aoMudar,
  className,
  ...props
}: Omit<ComponentProps<"textarea">, "value" | "onChange" | "rows"> & {
  valor: string;
  aoMudar: (valor: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const ajustar = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, []);

  useLayoutEffect(ajustar, [valor, ajustar]);

  // A largura muda com a tela; a altura acompanha no quadro seguinte, porque mudá-la dentro do
  // próprio ResizeObserver geraria o erro de laço dele. Medida antes de a fonte carregar, a altura
  // poderia ficar uma linha curta, e o fim do título, escondido.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    document.fonts.ready.then(ajustar);
    let largura = el.clientWidth;
    let quadro = 0;
    const observador = new ResizeObserver(() => {
      if (el.clientWidth === largura) return;
      largura = el.clientWidth;
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(ajustar);
    });
    observador.observe(el);
    return () => {
      observador.disconnect();
      cancelAnimationFrame(quadro);
    };
  }, [ajustar]);

  return (
    <textarea
      ref={ref}
      className={className ? `input ${className}` : "input"}
      rows={1}
      value={valor}
      onChange={(e) => aoMudar(e.target.value.replace(/\s*\n\s*/g, " "))}
      onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && e.preventDefault()}
      {...props}
    />
  );
}

function Bloco({
  etapa,
  rotulo,
  indice,
  total,
  setor,
  mostrarSetor,
  setorProcesso,
  setores,
  aberta,
  movida,
  anexos,
  aplicacoes,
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
  mostrarSetor: boolean;
  setorProcesso: SetorMini;
  setores: SetorMini[];
  aberta: boolean;
  movida: boolean;
  anexos: AnexoEd[];
  aplicacoes: AplicacaoParaVincular[];
  aoAlternar: () => void;
  aoMudar: (p: Partial<EtapaEd>) => void;
  aoMudarAnexos: (f: (todos: AnexoEd[]) => AnexoEd[]) => void;
  aoRemover: () => void;
  aoDuplicar: () => void;
  aoMover: (delta: number) => void;
  aoTrocar: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({ id: etapa.chave });
  const ehSub = etapa.tipo === "SUBPROCESSO";
  const nAnexos = anexos.filter((a) => a.etapaChave === etapa.chave).length;
  const idTitulo = `titulo-${etapa.chave}`;
  const idCorpo = `corpo-${etapa.chave}`;
  const marcas = marcasDeErro(useContext(ErroContexto), idTitulo);
  const printPendente = semPrintPendente(etapa.descricao) !== etapa.descricao;
  // Fechada, a etapa mostra o essencial embaixo do título, para não precisar abrir cada uma.
  const resumo = (
    ehSub
      ? [etapa.prazo && `Prazo neste processo: ${etapa.prazo}`]
      : [
          etapa.responsavel,
          etapa.prazo,
          etapa.aplicacoes.flatMap((id) => aplicacoes.filter((a) => a.id === id).map((a) => a.nome)).join(", "),
          nAnexos > 0 && plural(nAnexos, "anexo", "anexos"),
        ]
  )
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      ref={setNodeRef}
      className="bloco"
      data-tipo={etapa.tipo}
      data-chave={etapa.chave}
      data-arrastando={isDragging || undefined}
      data-encaixe={(isOver && !isDragging) || undefined}
      data-movida={movida || undefined}
      style={{ ...estiloSetor(setor.cor), transform: CSS.Transform.toString(transform), transition }}
    >
      <div className="bloco-cabeca">
        <button type="button" className="bloco-alca" aria-label={`Arrastar a etapa ${rotulo}`} {...attributes} {...listeners}>
          <Icone nome="arrastar" />
        </button>
        <span className="bloco-num">{rotulo}</span>
        {ehSub ? (
          <div className="bloco-titulo bloco-sub-titulo">
            <span className="grupo-tipo">
              {/* Sem código é um subprocesso oculto que a pessoa não vê: só o setor dele aparece. */}
              {etapa.sub && !etapa.sub.codigo
                ? "Parte restrita"
                : `Subprocesso · ${etapa.sub?.codigo ?? ""}${etapa.sub ? ` · ${contagemDoProcesso(etapa.sub.numeros)}` : ""}`}
            </span>
            <strong>{etapa.titulo}</strong>
            {!aberta && resumo && <span className="bloco-resumo">{resumo}</span>}
          </div>
        ) : (
          <div className="bloco-titulo">
            <CampoTitulo
              id={idTitulo}
              valor={etapa.titulo}
              placeholder="O que é feito nesta etapa?"
              aoMudar={(titulo) => aoMudar({ titulo })}
              aria-label={`Título da etapa ${rotulo}`}
              {...marcas.props}
            />
            {marcas.mensagem}
            {!aberta && resumo && <span className="bloco-resumo">{resumo}</span>}
          </div>
        )}
        <div className="bloco-meta">
          {mostrarSetor && <ChipSetor setor={setor} />}
          <div className="bloco-acoes">
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === 0} onClick={() => aoMover(-1)} aria-label={`Subir etapa ${rotulo}`} title="Subir">
              <Icone nome="chevron-cima" tamanho={16} />
            </button>
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === total - 1} onClick={() => aoMover(1)} aria-label={`Descer etapa ${rotulo}`} title="Descer">
              <Icone nome="chevron-baixo" tamanho={16} />
            </button>
            <MenuBloco rotulo={rotulo} aoDuplicar={ehSub ? undefined : aoDuplicar} aoRemover={aoRemover} />
            <BotaoAbrir aberta={aberta} rotulo={rotulo} corpo={idCorpo} printPendente={printPendente} aoAlternar={aoAlternar} />
          </div>
        </div>
      </div>

      {aberta && (
        <div className="bloco-corpo" id={idCorpo}>
          {ehSub ? (
            <>
              {etapa.sub && <FaixaPercurso variante="fina" trechos={etapa.sub.numeros.trechos} />}
              <p className="suave">
                {etapa.sub && !etapa.sub.codigo
                  ? `Esta parte é conduzida pelo setor ${setor.nome}, que não a abre a outros setores.`
                  : `As etapas deste subprocesso vêm de ${etapa.sub?.codigo} e são mantidas pelo setor ${setor.nome}.`}
              </p>
              <div className="grupo-botoes">
                {etapa.subprocessoId && etapa.sub?.codigo !== "" && (
                  <Link href={`/processos/${etapa.subprocessoId}`} target="_blank" className="btn btn-fantasma btn-sm">
                    <Icone nome="olho" tamanho={16} /> Ver processo completo{etapa.sub ? ` (${etapa.sub.codigo})` : ""}
                  </Link>
                )}
                <button type="button" className="btn btn-fantasma btn-sm" onClick={aoTrocar}>
                  <Icone nome="reiniciar" tamanho={16} /> Trocar subprocesso
                </button>
              </div>
              <div className="campo">
                <label htmlFor={`prazo-${etapa.chave}`}>Prazo neste processo</label>
                <input id={`prazo-${etapa.chave}`} className="input" value={etapa.prazo} onChange={(e) => aoMudar({ prazo: e.target.value })} placeholder="Opcional" />
              </div>
              <CampoMarkdown
                rotulo="Observação para este encaixe"
                valor={etapa.descricao}
                aoMudar={(v) => aoMudar({ descricao: v })}
                linhas={3}
                placeholder="Algo específico de quando este subprocesso roda dentro deste processo? (opcional)"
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
              {aplicacoes.length > 0 && (
                <CampoAplicacoes
                  chave={etapa.chave}
                  ids={etapa.aplicacoes}
                  disponiveis={aplicacoes}
                  aoMudar={(ids) => aoMudar({ aplicacoes: ids })}
                />
              )}
              <div className="campo">
                <label htmlFor={`ferr-${etapa.chave}`}>Ferramentas e apoio</label>
                <input
                  id={`ferr-${etapa.chave}`}
                  className="input"
                  value={etapa.ferramentas}
                  onChange={(e) => aoMudar({ ferramentas: e.target.value })}
                  placeholder="Ex.: Claude (skill de minuta), TOTVS RM, SharePoint"
                  aria-describedby={`ferr-ajuda-${etapa.chave}`}
                />
                <span className="campo-ajuda" id={`ferr-ajuda-${etapa.chave}`}>
                  Separe por vírgula. Itens com “Claude” ou “skill” ganham destaque.
                </span>
              </div>
              <CampoMarkdown
                rotulo="Como fazer"
                valor={etapa.descricao}
                aoMudar={(v) => aoMudar({ descricao: v })}
                placeholder="O que fazer nesta etapa, em ordem."
                ajuda="Dica: comece a linha com “- [ ] ” para virar item de checklist na execução."
              />
              <div className="campo">
                <span className="campo-rotulo">Anexos desta etapa</span>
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
  movida,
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
  movida: boolean;
  ultima: boolean;
  aoAlternar: () => void;
  aoMudar: (p: Partial<EtapaEd>) => void;
  aoRemover: () => void;
  aoMover: (delta: number) => void;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({ id: etapa.chave });
  const idTitulo = `titulo-${etapa.chave}`;
  const idCorpo = `corpo-${etapa.chave}`;
  const marcas = marcasDeErro(useContext(ErroContexto), idTitulo);
  const printPendente = semPrintPendente(etapa.descricao) !== etapa.descricao;

  return (
    <div
      ref={setNodeRef}
      className="bloco"
      data-tipo="DECISAO"
      data-chave={etapa.chave}
      data-arrastando={isDragging || undefined}
      data-encaixe={(isOver && !isDragging) || undefined}
      data-movida={movida || undefined}
      style={{ ...estiloSetor(setor.cor), transform: CSS.Transform.toString(transform), transition }}
    >
      <div className="bloco-cabeca">
        <button type="button" className="bloco-alca" aria-label={`Arrastar a bifurcação ${rotulo}`} {...attributes} {...listeners}>
          <Icone nome="arrastar" />
        </button>
        <span className="bloco-num">{rotulo}</span>
        <div className="bloco-titulo">
          <span className="grupo-tipo bloco-decisao-tipo">
            <Icone nome="galhos" tamanho={12} /> Bifurcação · {plural(etapa.galhos.length, "caminho", "caminhos")}
          </span>
          <CampoTitulo
            id={idTitulo}
            valor={etapa.titulo}
            placeholder="Pergunta ou critério (ex.: Tipo de condômino)"
            aoMudar={(titulo) => aoMudar({ titulo })}
            aria-label={`Pergunta da bifurcação ${rotulo}`}
            {...marcas.props}
          />
          {marcas.mensagem}
          {!aberta && etapa.responsavel && <span className="bloco-resumo">Quem decide: {etapa.responsavel}</span>}
        </div>
        <div className="bloco-meta">
          <ChipSetor setor={setor} />
          <div className="bloco-acoes">
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === 0} onClick={() => aoMover(-1)} aria-label={`Subir bifurcação ${rotulo}`} title="Subir">
              <Icone nome="chevron-cima" tamanho={16} />
            </button>
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" disabled={indice === total - 1} onClick={() => aoMover(1)} aria-label={`Descer bifurcação ${rotulo}`} title="Descer">
              <Icone nome="chevron-baixo" tamanho={16} />
            </button>
            <MenuBloco rotulo={rotulo} aoRemover={aoRemover} />
            <BotaoAbrir aberta={aberta} rotulo={rotulo} corpo={idCorpo} printPendente={printPendente} aoAlternar={aoAlternar} />
          </div>
        </div>
      </div>

      {aberta && (
        <div className="bloco-corpo" id={idCorpo}>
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
