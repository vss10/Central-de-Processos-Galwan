"use client";

// A página do processo tem três partes interativas separadas pelo que é do servidor (títulos,
// abas, outras abas): a faixa de percurso no cabeçalho, os controles de visão na linha das abas e
// o Fluxo/Mapa. Elas dividem o mesmo estado (caminho escolhido, visão, subprocessos recolhidos)
// pelo contexto de <ProcessoInterativo>, que envolve a página inteira.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  LETRAS,
  achatar,
  escolhasAte,
  numerosDoProcesso,
  passagensDoProcesso,
  percursoSetores,
  prefixoGalho,
  type Escolhas,
  type Passo,
  type Trecho,
} from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { chaveExecucao, lerProgresso } from "@/lib/progresso";
import type { NoEtapa, NumerosProcesso } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ContagemProcesso, FaixaPercurso, Vazio } from "../basicos";
import { Fluxo } from "./Fluxo";
import { GavetaEtapa } from "./GavetaEtapa";
import { Raias } from "./Raias";

type Visao = "fluxo" | "raias";
const CHAVE_VISAO = "galwan:visao-processo";
const CHAVE_COMO_LER = "galwan:como-ler";
const DESTAQUE_MS = 1200;

// Só os subprocessos que abrem e fecham (os bloqueados não têm corpo).
function numeracoesDeGrupos(etapas: NoEtapa[], prefixo = ""): string[] {
  return etapas.flatMap((e, i) => {
    const n = prefixo ? `${prefixo}.${i + 1}` : `${i + 1}`;
    const abre = e.sub && !e.sub.restrito && !e.sub.ciclo && e.sub.etapas.length > 0;
    const doSub = abre && e.sub ? [n, ...numeracoesDeGrupos(e.sub.etapas, n)] : [];
    const dosGalhos = e.galhos.flatMap((g, gi) => numeracoesDeGrupos(g.etapas, prefixoGalho(n, gi)));
    return [...doSub, ...dosGalhos];
  });
}

// Rola até a etapa, põe o foco nela (quem usa teclado ou leitor de tela continua dali) e a
// destaca por um instante. A rolagem pode parar num ancestral (o cabeçalho do subprocesso).
function levarAte(
  alvo: HTMLElement,
  rolarAte: HTMLElement,
  opcoes: ScrollIntoViewOptions,
  foco = alvo.querySelector<HTMLElement>("button"),
) {
  const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  rolarAte.scrollIntoView({ ...opcoes, behavior: semMovimento ? "auto" : "smooth" });
  foco?.focus({ preventScroll: true });
  alvo.dataset.destaque = "true";
  window.setTimeout(() => delete alvo.dataset.destaque, DESTAQUE_MS);
}

// No Fluxo, a primeira etapa de um subprocesso (2.1) é mostrada junto do cabeçalho dele (2).
function destinoNoFluxo(numeracao: string, vez: number): Destino {
  let topo = numeracao;
  while (/\.1$/.test(topo)) topo = topo.slice(0, -2);
  return { visao: "fluxo", seletor: `[id="etapa-${numeracao}"]`, rolarAte: `[id="etapa-${topo}"]`, vez };
}

// `vez` faz o mesmo trecho clicado de novo rolar outra vez.
type Destino = { visao: Visao; seletor: string; rolarAte: string; vez: number };

type EstadoProcesso = {
  etapas: NoEtapa[];
  numeros: NumerosProcesso;
  passagens: number | null; // null quando o número depende do caminho ou há subprocesso restrito
  passos: Passo[];
  escolhas: Escolhas;
  escolher: (decisaoId: string, galhoId: string) => void;
  visao: Visao;
  trocarVisao: (v: Visao) => void;
  grupos: string[];
  recolhidos: Set<string>;
  definirRecolhidos: (r: Set<string>) => void;
  alternar: (numeracao: string) => void;
  irParaTrecho: (t: Trecho) => void;
  hrefExecutar?: string;
  hrefVincular?: string;
  comoLer: boolean;
  alternarComoLer: () => void;
};

const Contexto = createContext<EstadoProcesso | null>(null);

function useProcesso() {
  const estado = useContext(Contexto);
  if (!estado) throw new Error("Peça do processo usada fora de <ProcessoInterativo>.");
  return estado;
}

export function ProcessoInterativo({
  etapas,
  aba,
  hrefEtapas,
  hrefExecutar,
  hrefVincular,
  children,
}: {
  etapas: NoEtapa[];
  aba: string;
  hrefEtapas: string; // endereço da aba Etapas, para onde a faixa leva quando se está em outra aba
  hrefExecutar?: string; // só na versão vigente: é a que o Executar abre
  // Editor do processo, para quem pode vincular aplicações às etapas da versão vigente.
  hrefVincular?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  // Em cada bifurcação, o caminho mostrado na faixa e no mapa (o primeiro, se nada for escolhido).
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const passos = useMemo(() => achatar(etapas, escolhas), [etapas, escolhas]);
  const numeros = useMemo(() => numerosDoProcesso(etapas), [etapas]);
  const passagens = useMemo(() => passagensDoProcesso(etapas), [etapas]);
  const grupos = useMemo(() => numeracoesDeGrupos(etapas), [etapas]);
  const [visao, setVisao] = useState<Visao>("fluxo");
  const [comoLer, setComoLer] = useState(false);
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());
  // O alvo é guardado no clique e a rolagem acontece depois de a tela mostrar a etapa.
  const [destino, setDestino] = useState<Destino | null>(null);

  useEffect(() => {
    // Chegando de outra aba por um trecho da faixa (#etapa-2.1), o alvo está no Fluxo.
    const numeracao = /^#etapa-([0-9A-Z.]+)$/.exec(window.location.hash)?.[1];
    if (aba === "fluxo" && numeracao) {
      setVisao("fluxo");
      setDestino((d) => destinoNoFluxo(numeracao, (d?.vez ?? 0) + 1));
      return;
    }
    try {
      const salva = localStorage.getItem(CHAVE_VISAO);
      if (salva === "fluxo" || salva === "raias") setVisao(salva);
    } catch {
      // Sem acesso ao armazenamento (janela privada): só não fica lembrado.
    }
  }, [aba]);

  // Fica aberto de uma visita para outra até a pessoa fechar.
  useEffect(() => {
    try {
      setComoLer(localStorage.getItem(CHAVE_COMO_LER) === "1");
    } catch {
      // Sem acesso ao armazenamento (janela privada): só não fica lembrado.
    }
  }, []);

  // A gravação fica fora do updater do setState, que o React pode chamar duas vezes.
  const alternarComoLer = useCallback(() => {
    const aberto = !comoLer;
    setComoLer(aberto);
    try {
      localStorage.setItem(CHAVE_COMO_LER, aberto ? "1" : "0");
    } catch {
      // Sem acesso ao armazenamento (janela privada): só não fica lembrado.
    }
  }, [comoLer]);

  useEffect(() => {
    if (!destino) return;
    const alvo = document.querySelector<HTMLElement>(destino.seletor);
    if (!alvo) return;
    const rolarAte = document.querySelector<HTMLElement>(destino.rolarAte) ?? alvo;
    const opcoes: ScrollIntoViewOptions =
      destino.visao === "fluxo" ? { block: "start" } : { block: "nearest", inline: "start" };
    // Um subprocesso que o clique acabou de abrir ainda está crescendo: rolando agora, a página
    // miraria o corpo dele fechado, e a etapa desceria depois. A rolagem espera as sanfonas; uma
    // transição interrompida rejeita a promessa, e o allSettled espera do mesmo jeito.
    const crescendo = [...document.querySelectorAll<HTMLElement>(".grupo-sanfona")].flatMap((s) => s.getAnimations());
    let valido = true;
    Promise.allSettled(crescendo.map((a) => a.finished)).then(() => {
      if (valido) levarAte(alvo, rolarAte, opcoes);
    });
    return () => {
      valido = false;
    };
  }, [destino]);

  const trocarVisao = useCallback((v: Visao) => {
    setVisao(v);
    try {
      localStorage.setItem(CHAVE_VISAO, v);
    } catch {
      // Sem acesso ao armazenamento (janela privada): só não fica lembrado.
    }
  }, []);

  const alternar = useCallback((n: string) => {
    setRecolhidos((atual) => {
      const novo = new Set(atual);
      if (novo.has(n)) novo.delete(n);
      else novo.add(n);
      return novo;
    });
  }, []);

  const escolher = useCallback((decisaoId: string, galhoId: string) => {
    setEscolhas((atual) => (atual[decisaoId] === galhoId ? atual : { ...atual, [decisaoId]: galhoId }));
  }, []);

  const irParaTrecho = useCallback(
    (t: Trecho) => {
      const passo = passos[t.inicio];
      if (!passo) return;
      if (aba !== "fluxo") {
        router.push(`${hrefEtapas}#etapa-${passo.numeracao}`);
        return;
      }
      if (visao === "fluxo") {
        // a etapa só existe na tela com os subprocessos em volta dela abertos
        setRecolhidos((atual) => {
          if (!passo.ocorrencias.some((o) => atual.has(o))) return atual;
          const novo = new Set(atual);
          passo.ocorrencias.forEach((o) => novo.delete(o));
          return novo;
        });
      }
      const naRaia = `.raia-celula[data-indice="${t.inicio}"]`;
      setDestino((d) =>
        visao === "fluxo"
          ? destinoNoFluxo(passo.numeracao, (d?.vez ?? 0) + 1)
          : { visao, seletor: naRaia, rolarAte: naRaia, vez: (d?.vez ?? 0) + 1 },
      );
    },
    [passos, aba, hrefEtapas, router, visao],
  );

  const estado: EstadoProcesso = {
    etapas,
    numeros,
    passagens,
    passos,
    escolhas,
    escolher,
    visao,
    trocarVisao,
    grupos,
    recolhidos,
    definirRecolhidos: setRecolhidos,
    alternar,
    irParaTrecho,
    hrefExecutar,
    hrefVincular,
    comoLer,
    alternarComoLer,
  };
  return <Contexto.Provider value={estado}>{children}</Contexto.Provider>;
}

// Contagem que fecha a linha de dados do cabeçalho, com os mesmos números dos cartões e da busca
// (numerosDoProcesso), que não mudam com o caminho escolhido. As passagens seguem a mesma regra da
// legenda do Mapa (passagensDoProcesso).
export function ResumoPercurso() {
  const { numeros, passos, passagens } = useProcesso();
  if (!passos.length) return null;
  return <ContagemProcesso numeros={numeros} comSetores passagens={passagens ?? 0} />;
}

// Faixa na base do cabeçalho e, logo abaixo dela, o seletor de caminho de cada bifurcação: o
// seletor muda a faixa, então os dois ficam lado a lado. Num processo de um setor só, a faixa
// larga só repetiria o selo, e fica a fina. Isso se decide por todos os caminhos, e não pelo
// escolhido, para o cabeçalho (e o seletor logo abaixo) não mudar de altura ao trocar de caminho.
export function PercursoDoProcesso() {
  const { numeros, passos, escolhas, escolher, irParaTrecho } = useProcesso();
  if (!passos.length) return null;
  const umSetor = numeros.setores.length === 1;
  const bifurcacoes = passos.filter((p) => p.no.tipo === "DECISAO");
  return (
    <div className="proc-percurso">
      {umSetor ? (
        <FaixaPercurso variante="fina" trechos={percursoSetores(passos)} />
      ) : (
        <FaixaPercurso variante="cabecalho" trechos={percursoSetores(passos)} aoEscolherTrecho={irParaTrecho} />
      )}
      {bifurcacoes.length > 0 && (
        <div className="proc-caminhos">
          <span className="proc-caminhos-rotulo">Percurso pelo caminho</span>
          {bifurcacoes.map((b) => {
            const ativo = escolhas[b.no.id] ?? b.no.galhos[0]?.id;
            return (
              <div key={b.numeracao} className="proc-caminho" data-decisao={b.no.id}>
                {bifurcacoes.length > 1 && <span className="suave">{b.numeracao}</span>}
                <div className="visoes" role="group" aria-label={`Caminho em "${b.no.titulo}"`}>
                  {b.no.galhos.map((g, gi) => (
                    <button
                      key={g.id}
                      type="button"
                      className="visao"
                      aria-pressed={g.id === ativo}
                      onClick={() => escolher(b.no.id, g.id)}
                    >
                      <b>{LETRAS[gi]}</b> {g.titulo}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Abas que não cabem na largura rolam para o lado; o degradê na borda avisa que há mais.
export function AbasProcesso({ atual, children }: { atual: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [maisADireita, setMaisADireita] = useState(false);

  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const medir = () => setMaisADireita(nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1);
    medir();
    nav.addEventListener("scroll", medir, { passive: true });
    const ro = new ResizeObserver(medir);
    ro.observe(nav);
    return () => {
      nav.removeEventListener("scroll", medir);
      ro.disconnect();
    };
  }, []);

  // Centraliza a aba atual sem scrollIntoView, que também rolaria a página.
  useEffect(() => {
    const nav = ref.current;
    const aba = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !aba) return;
    const n = nav.getBoundingClientRect();
    const a = aba.getBoundingClientRect();
    nav.scrollLeft += a.left - n.left - (n.width - a.width) / 2;
  }, [atual]);

  return (
    <nav ref={ref} className="abas" aria-label="Seções do processo" data-mais={maisADireita || undefined}>
      {children}
    </nav>
  );
}

// "Como ler" tem dois lugares, e o CSS mostra um só. Na tela larga, fica no cabeçalho, embaixo dos
// botões de ação, onde sobra espaço ao lado do título: na linha das abas, empurraria os controles
// de visão para baixo delas. Até 1100px, os controles já descem para uma linha própria, e ele vai
// junto com eles.
export function BotaoComoLer({ onde }: { onde: "cabecalho" | "controles" }) {
  const { etapas, comoLer, alternarComoLer } = useProcesso();
  if (!etapas.length) return null;
  return (
    <button
      type="button"
      className={`btn btn-fantasma btn-sm como-ler-${onde}`}
      aria-expanded={comoLer}
      aria-controls="como-ler"
      onClick={alternarComoLer}
    >
      <Icone nome="info" tamanho={16} /> Como ler
    </button>
  );
}

export function ControlesVisao() {
  const { etapas, visao, trocarVisao, grupos, recolhidos, definirRecolhidos } = useProcesso();
  if (!etapas.length) return null;
  const algumAberto = grupos.some((g) => !recolhidos.has(g));
  // No Mapa o botão de recolher some, e o seletor, na ponta direita, não anda de baixo do cursor
  // ao trocar de visão (o CSS decide, por largura, se o botão guarda o lugar).
  return (
    <div className="controles-visao">
      <div className="controles-extra">
        <BotaoComoLer onde="controles" />
        {grupos.length > 0 && (
          <button
            type="button"
            className="btn btn-fantasma btn-sm"
            data-escondido={visao !== "fluxo" || undefined}
            onClick={() => definirRecolhidos(algumAberto ? new Set(grupos) : new Set())}
          >
            {/* Um span em volta: no botão em flex, o complemento seria outro item e ganharia o vão do
                ícone no lugar do espaço. */}
            <span>
              {algumAberto ? "Recolher" : "Abrir"}
              <span className="some-no-celular"> subprocessos</span>
            </span>
          </button>
        )}
      </div>
      <div className="visoes" role="group" aria-label="Forma de visualizar">
        <button type="button" className="visao" aria-pressed={visao === "fluxo"} onClick={() => trocarVisao("fluxo")}>
          <Icone nome="fluxo" tamanho={16} /> Fluxo
        </button>
        <button type="button" className="visao" aria-pressed={visao === "raias"} onClick={() => trocarVisao("raias")}>
          <Icone nome="raias" tamanho={16} />{" "}
          <span>
            Mapa<span className="some-no-celular"> por setores</span>
          </span>
        </button>
      </div>
    </div>
  );
}

// "Continuar execução" quando há progresso salvo neste navegador para esta versão.
export function BotaoExecutar({ processoId, versao }: { processoId: string; versao: number }) {
  const [continuar, setContinuar] = useState(false);

  useEffect(() => {
    const salvo = lerProgresso(chaveExecucao(processoId, versao));
    setContinuar(!!salvo && (salvo.feitos.length > 0 || salvo.atual > 0));
  }, [processoId, versao]);

  return (
    <Link href={`/executar/${processoId}`} className="btn btn-primario">
      <Icone nome="executar" tamanho={16} /> {continuar ? "Continuar execução" : "Executar processo"}
    </Link>
  );
}

// Confirmação depois de salvar no editor, que chega com ?registrada=3. O parâmetro sai do endereço
// em seguida (um F5 não repete o aviso), mas o aviso continua na tela: o componente fica montado
// e guarda o número que recebeu primeiro.
// O aviso recebe o foco uma vez, na chegada: o leitor de tela lê a confirmação (uma região viva
// que já nasce preenchida costuma ficar calada) e o Tab segue dali para "Ver o que mudou". Ele já
// vem desenhado do servidor, para a página não pular quando ele aparece.
export function AvisoRegistrada({ processoId, numero }: { processoId: string; numero?: number }) {
  const [registrada] = useState(numero);
  const aviso = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (numero === undefined) return;
    aviso.current?.focus();
    const url = new URL(window.location.href);
    url.searchParams.delete("registrada");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }, [numero]);

  if (registrada === undefined) return null;
  return (
    <div ref={aviso} className="aviso sucesso aviso-registrada" tabIndex={-1}>
      <Icone nome="check" />
      {registrada === 1 ? (
        <span>Processo documentado: a versão 1 está registrada.</span>
      ) : (
        <span>
          Versão {registrada} registrada. A versão {registrada - 1} continua no histórico.{" "}
          <Link href={`/processos/${processoId}/comparar?de=${registrada - 1}&para=${registrada}`}>Ver o que mudou</Link>
        </span>
      )}
    </div>
  );
}

// Chave de leitura do Fluxo, aberta pelo "Como ler": amostras feitas com as mesmas classes das
// visões, na cor dos setores deste processo. Fica na página, sem véu, para ler e comparar.
function ComoLer() {
  const { passos, alternarComoLer } = useProcesso();
  const setor = passos[0]?.no.setor;
  const outro = passos.find((p) => p.no.setor.id !== setor?.id)?.no.setor ?? setor;
  if (!setor || !outro) return null;

  // O X some com o painel: o foco volta para o "Como ler" que está à vista (há um em cada lugar).
  function fechar() {
    alternarComoLer();
    const botoes = document.querySelectorAll<HTMLElement>('[aria-controls="como-ler"]');
    [...botoes].find((b) => b.getClientRects().length > 0)?.focus();
  }

  return (
    <section id="como-ler" className="como-ler" aria-labelledby="como-ler-titulo">
      <div className="como-ler-cabeca">
        <h2 id="como-ler-titulo" className="titulo-secao">
          Como ler
        </h2>
        <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={fechar} aria-label="Fechar Como ler">
          <Icone nome="fechar" tamanho={16} />
        </button>
      </div>
      <p className="como-ler-frase">A cor é o setor que executa; a diagonal marca a passagem para outro setor.</p>
      <ul className="como-ler-amostras">
        <li>
          <span className="como-ler-amostra" aria-hidden>
            <span className="fluxo-no" style={estiloSetor(setor.cor)}>
              <span className="fluxo-num">1</span>
              <span className="caixa" style={estiloSetor(setor.cor)}>
                <span className="caixa-titulo">Conferir a documentação</span>
              </span>
            </span>
          </span>
          <span>
            <b>Etapa.</b> Uma tarefa feita por alguém do setor da cor do número. Abra a etapa para ver como fazer.
          </span>
        </li>
        <li>
          <span className="como-ler-amostra como-ler-passagem" aria-hidden>
            <span
              className="fluxo-passagem-marca"
              style={{ ...estiloSetor(outro.cor), ["--c-de" as string]: setor.cor }}
            />
            <span style={estiloSetor(outro.cor)}>
              Passa para <b>{outro.nome}</b>
            </span>
          </span>
          <span>
            <b>Passagem.</b> A vez passa para outro setor; o nome dele vem ao lado.
          </span>
        </li>
        <li>
          <span className="como-ler-amostra" aria-hidden>
            <span className="grupo" style={estiloSetor(outro.cor)}>
              <span className="grupo-cabeca">
                <span className="grupo-icone">
                  <Icone nome="subprocesso" />
                </span>
                <span className="grupo-info">
                  <span className="grupo-titulo">Processo de outro setor</span>
                  <span className="grupo-tipo">Subprocesso</span>
                </span>
              </span>
            </span>
          </span>
          <span>
            <b>Subprocesso.</b> Um processo inteiro encaixado como etapa. O setor dele cuida das etapas; abra e recolha pelo
            cabeçalho.
          </span>
        </li>
        <li>
          <span className="como-ler-amostra" aria-hidden>
            <span className="fluxo-no" data-tipo="DECISAO" style={estiloSetor(setor.cor)}>
              <span className="fluxo-num">3</span>
              <span className="caixa" data-tipo="DECISAO" style={estiloSetor(setor.cor)}>
                <span className="caixa-titulo">
                  <Icone nome="galhos" tamanho={14} /> Qual caminho seguir?
                </span>
                <span className="caixa-topo">
                  <span className="info-item">
                    <Icone nome="pessoa" tamanho={14} /> Decide: gestor
                  </span>
                </span>
              </span>
            </span>
          </span>
          <span>
            <b>Bifurcação.</b> O losango marca um ponto de escolha: dali o processo segue por um dos caminhos (A, B…). O
            caminho da faixa se escolhe no cabeçalho.
          </span>
        </li>
        <li>
          <span className="como-ler-amostra" aria-hidden>
            <span className="grupo-restrito como-ler-restrito">
              <Icone nome="cadeado" tamanho={16} /> Restrito
            </span>
          </span>
          <span>
            <b>Cadeado.</b> Uma parte conduzida por outro setor, sem acesso para você. O aviso ao lado diz a quem pedir.
          </span>
        </li>
      </ul>
    </section>
  );
}

// "trocar" na bifurcação do Mapa leva ao seletor de caminho do cabeçalho, com o foco no caminho atual.
function irParaSeletorDeCaminho(decisaoId: string) {
  const grupo = document.querySelector<HTMLElement>(`.proc-caminho[data-decisao="${decisaoId}"]`);
  if (grupo) levarAte(grupo, grupo, { block: "center" }, grupo.querySelector<HTMLElement>('[aria-pressed="true"]'));
}

export function VisoesProcesso() {
  const { etapas, passos, passagens, escolhas, visao, recolhidos, alternar, hrefExecutar, hrefVincular, comoLer } = useProcesso();
  const porNumeracao = useMemo(() => new Map(passos.map((p) => [p.numeracao, p.indice])), [passos]);
  // Guardada pela numeração: trocar de caminho muda a lista de passos, não a etapa escolhida.
  const [selecionada, setSelecionada] = useState<string | null>(null);
  // O painel tem percurso próprio. Abrir uma etapa de outro caminho muda só por onde o painel
  // anda; a faixa, o Mapa e o cabeçalho mudam só pelo seletor ao lado da faixa, o único controle
  // de caminho. Sem valor, o painel segue o mesmo percurso da página.
  const [escolhasPainel, setEscolhasPainel] = useState<Escolhas | null>(null);
  const passosPainel = useMemo(
    () => (escolhasPainel ? achatar(etapas, escolhasPainel) : passos),
    [etapas, escolhasPainel, passos],
  );
  const noPainel = useMemo(() => new Map(passosPainel.map((p) => [p.numeracao, p])), [passosPainel]);

  const abrir = useCallback(
    (numeracao: string) => {
      setSelecionada(numeracao);
      setEscolhasPainel(porNumeracao.has(numeracao) ? null : { ...escolhas, ...escolhasAte(etapas, numeracao) });
    },
    [porNumeracao, escolhas, etapas],
  );
  const fechar = useCallback(() => {
    setSelecionada(null);
    setEscolhasPainel(null);
  }, []);
  const irPara = useCallback((indice: number) => setSelecionada(passosPainel[indice]?.numeracao ?? null), [passosPainel]);

  if (!etapas.length) {
    return (
      <Vazio titulo="Este processo ainda não tem etapas.">
        <p>Registre uma nova versão para montar as etapas.</p>
      </Vazio>
    );
  }

  const indiceNoMapa = selecionada !== null ? (porNumeracao.get(selecionada) ?? null) : null;
  const passoSelecionado = selecionada !== null ? noPainel.get(selecionada) : undefined;
  // Só tarefas deste processo: a de um subprocesso encaixado é editada no processo dela.
  const vinculavel =
    passoSelecionado && passoSelecionado.no.tipo === "TAREFA" && !passoSelecionado.no.sub && passoSelecionado.caminho.length === 0;

  return (
    <>
      {comoLer && <ComoLer />}
      <h2 className="sr-only">Etapas do processo</h2>
      {visao === "fluxo" ? (
        <>
          <Fluxo
            etapas={etapas}
            selecionada={selecionada}
            aoSelecionar={abrir}
            recolhidos={recolhidos}
            alternar={alternar}
            escolhas={escolhas}
          />
          <div className="fluxo-fim">
            <span className="fluxo-fim-marca">
              <Icone nome="bandeira" />
            </span>
            <span>Fim do processo</span>
          </div>
        </>
      ) : (
        <Raias
          passos={passos}
          passagens={passagens}
          escolhas={escolhas}
          selecionado={indiceNoMapa}
          aoSelecionar={(indice) => abrir(passos[indice].numeracao)}
          aoTrocarCaminho={irParaSeletorDeCaminho}
        />
      )}

      {passoSelecionado && (
        <GavetaEtapa
          passo={passoSelecionado}
          proxima={passosPainel[passoSelecionado.indice + 1]}
          total={passosPainel.length}
          mostrarPosicao={!passosPainel.some((p) => p.bloqueado === "restrito")}
          outroCaminho={escolhasPainel !== null}
          aoFechar={fechar}
          aoNavegar={irPara}
          hrefExecutar={hrefExecutar && `${hrefExecutar}?etapa=${encodeURIComponent(passoSelecionado.numeracao)}`}
          hrefVincular={hrefVincular && vinculavel ? `${hrefVincular}?etapa=${encodeURIComponent(passoSelecionado.no.id)}` : undefined}
        />
      )}
    </>
  );
}
