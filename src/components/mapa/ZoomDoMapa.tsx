"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  ESCALA_MAXIMA,
  ESCALA_MINIMA,
  PASSO_DOS_BOTOES,
  VISTA_INICIAL,
  aproximar,
  arrastar,
  baseNaTelaCheia,
  fatorDaRolagem,
  limitar,
  passaDaJanela,
  porcentagem,
  type Tamanho,
  type Vista,
} from "@/lib/zoom";
import { Icone } from "../Icone";

// Zoom do mapa do Início. A janela recorta o mapa (o palco), que cresce e anda por dentro dela com
// um transform: as caixas, os textos e as linhas crescem juntos. Aproxima e afasta pelos botões,
// pelo Ctrl + rolagem (ou a pinça do touchpad) em volta do cursor, pelas teclas + - 0 e pela pinça
// com dois dedos; arrasta quando o mapa passa da janela. A tela cheia mostra o mapa inteiro na tela.
//
// O balão de um código não fica no palco: lá ele cresceria com o zoom e seria cortado pela janela.
// Ele se desenha na camada, por cima da janela e sem escala, na posição que `paraTela` calcula.
type Zoom = {
  camada: HTMLElement | null;
  paraTela: (fx: number, fy: number) => { x: number; y: number }; // fração do mapa → px na camada
  largura: number; // da janela, para o balão escolher o lado
  escala: number;
  versao: number; // muda a cada zoom ou arrasto da pessoa: o balão aberto fecha
};

const ZoomContexto = createContext<Zoom | null>(null);
export const useZoomDoMapa = () => useContext(ZoomContexto);

const VAZIO: Tamanho = { largura: 0, altura: 0 };
const FOLGA_NA_TELA_CHEIA = 32;
// Até aqui (em px) o ponteiro pode andar sem virar arrasto: um clique com a mão tremendo ainda é clique.
const LIMIAR_DO_ARRASTO = 4;

export function ZoomDoMapa({ proporcao, children }: { proporcao: number; children: ReactNode }) {
  const moldura = useRef<HTMLDivElement>(null);
  const janela = useRef<HTMLDivElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  const [camada, setCamada] = useState<HTMLDivElement | null>(null);
  const [vista, setVista] = useState<Vista>(VISTA_INICIAL);
  const [medidas, setMedidas] = useState({ base: VAZIO, janela: VAZIO });
  const [telaCheia, setTelaCheia] = useState(false);
  const [podeTelaCheia, setPodeTelaCheia] = useState(false);
  const [versao, setVersao] = useState(0);
  const [suave, setSuave] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [aviso, setAviso] = useState(false);
  const [anuncio, setAnuncio] = useState("");
  // Os eventos nativos (rolagem) leem as medidas daqui, sem precisar ser religados a cada mudança.
  const medidasAtuais = useRef(medidas);
  medidasAtuais.current = medidas;

  const medir = useCallback(() => {
    const j = janela.current;
    const p = palco.current;
    if (!j || !p) return;
    const tamanhoJanela = { largura: j.clientWidth, altura: j.clientHeight };
    const base = document.fullscreenElement === moldura.current
      ? baseNaTelaCheia(tamanhoJanela, proporcao, FOLGA_NA_TELA_CHEIA)
      : { largura: p.offsetWidth, altura: p.offsetHeight };
    setMedidas((atual) =>
      atual.base.largura === base.largura && atual.base.altura === base.altura && atual.janela.largura === tamanhoJanela.largura && atual.janela.altura === tamanhoJanela.altura
        ? atual
        : { base, janela: tamanhoJanela },
    );
  }, [proporcao]);

  useLayoutEffect(() => {
    medir();
    const observador = new ResizeObserver(medir);
    if (janela.current) observador.observe(janela.current);
    if (palco.current) observador.observe(palco.current);
    return () => observador.disconnect();
  }, [medir]);

  // Mudou o tamanho (janela do navegador, tela cheia): a vista volta para dentro dos limites.
  useEffect(() => {
    if (medidas.base.largura) setVista((v) => limitar(v, medidas.base, medidas.janela));
  }, [medidas]);

  const mudar = useCallback((calcular: (v: Vista, m: typeof medidas) => Vista, comTransicao: boolean) => {
    const m = medidasAtuais.current;
    if (!m.base.largura) return;
    setVista((v) => calcular(v, m));
    setSuave(comTransicao);
    setVersao((n) => n + 1);
  }, []);

  const meioDaJanela = () => ({ x: medidasAtuais.current.janela.largura / 2, y: medidasAtuais.current.janela.altura / 2 });
  const passo = (fator: number) => {
    mudar((v, m) => aproximar(v, fator, meioDaJanela(), m.base, m.janela), true);
    setAnuncio(`Zoom em ${porcentagem(Math.min(ESCALA_MAXIMA, Math.max(ESCALA_MINIMA, vista.escala * fator)))}`);
  };
  const voltar = () => {
    mudar((_, m) => limitar(VISTA_INICIAL, m.base, m.janela), true);
    setAnuncio("Zoom em 100%");
  };

  // Rolagem: com Ctrl (ou Cmd), zoom em volta do cursor; sem, a página rola normalmente, e na primeira
  // vez aparece a dica. O ouvinte é nativo porque precisa de passive: false para segurar a página.
  const dicaMostrada = useRef(false);
  useEffect(() => {
    const el = janela.current;
    if (!el) return;
    let tempo: ReturnType<typeof setTimeout> | undefined;
    const rolar = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) {
        if (!dicaMostrada.current) {
          dicaMostrada.current = true;
          setAviso(true);
          tempo = setTimeout(() => setAviso(false), 1800);
        }
        return;
      }
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const ponto = { x: e.clientX - r.left, y: e.clientY - r.top };
      mudar((v, m) => aproximar(v, fatorDaRolagem(e.deltaY, e.deltaMode), ponto, m.base, m.janela), false);
    };
    el.addEventListener("wheel", rolar, { passive: false });
    return () => {
      el.removeEventListener("wheel", rolar);
      clearTimeout(tempo);
    };
  }, [mudar]);

  // Ponteiros: um arrasta (depois do limiar), dois fazem a pinça. O clique que encerra um arrasto não
  // abre o setor nem o código onde o ponteiro foi solto.
  const ponteiros = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<{ inicio: { x: number; y: number }; moveu: boolean; distancia: number } | null>(null);
  const acabouDeArrastar = useRef(false);

  const aoApertar = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    // Um arrasto solto fora do mapa não gera clique: a marca não pode sobrar para o próximo.
    if (!ponteiros.current.size) acabouDeArrastar.current = false;
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...ponteiros.current.values()];
    gesto.current = { inicio: { x: e.clientX, y: e.clientY }, moveu: false, distancia: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0 };
  };

  const aoMover = (e: PointerEvent<HTMLDivElement>) => {
    const antes = ponteiros.current.get(e.pointerId);
    const g = gesto.current;
    if (!antes || !g) return;
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = e.currentTarget.getBoundingClientRect();
    if (ponteiros.current.size === 2) {
      const [a, b] = [...ponteiros.current.values()];
      const distancia = Math.hypot(a.x - b.x, a.y - b.y);
      const meio = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      if (g.distancia > 0) mudar((v, m) => aproximar(v, distancia / g.distancia, meio, m.base, m.janela), false);
      g.distancia = distancia;
      g.moveu = true;
      return;
    }
    const m = medidasAtuais.current;
    if (!passaDaJanela(vista, m.base, m.janela)) return;
    if (!g.moveu && Math.hypot(e.clientX - g.inicio.x, e.clientY - g.inicio.y) < LIMIAR_DO_ARRASTO) return;
    if (!g.moveu) {
      g.moveu = true;
      setArrastando(true);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const dx = e.clientX - antes.x;
    const dy = e.clientY - antes.y;
    mudar((v, med) => arrastar(v, dx, dy, med.base, med.janela), false);
  };

  const aoSoltar = (e: PointerEvent<HTMLDivElement>) => {
    ponteiros.current.delete(e.pointerId);
    if (gesto.current?.moveu) acabouDeArrastar.current = true;
    if (!ponteiros.current.size) {
      gesto.current = null;
      setArrastando(false);
    }
  };

  // Teclas + - 0 com o foco dentro do mapa (num setor, num código ou nos botões).
  const aoTeclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest("input, textarea")) return;
    if (e.key === "+" || e.key === "=") passo(PASSO_DOS_BOTOES);
    else if (e.key === "-") passo(1 / PASSO_DOS_BOTOES);
    else if (e.key === "0") voltar();
    else return;
    e.preventDefault();
  };

  useEffect(() => {
    setPodeTelaCheia(document.fullscreenEnabled);
    const mudou = () => {
      setTelaCheia(document.fullscreenElement === moldura.current);
      setVista(VISTA_INICIAL);
      setSuave(false);
      setVersao((n) => n + 1);
    };
    document.addEventListener("fullscreenchange", mudou);
    return () => document.removeEventListener("fullscreenchange", mudou);
  }, []);

  const alternarTelaCheia = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void moldura.current?.requestFullscreen();
  };

  const { base, janela: tamanhoJanela } = medidas;
  const medido = base.largura > 0;
  const zoom: Zoom = {
    camada,
    paraTela: (fx, fy) => ({ x: vista.x + fx * base.largura * vista.escala, y: vista.y + fy * base.altura * vista.escala }),
    largura: tamanhoJanela.largura,
    escala: vista.escala,
    versao,
  };
  const estado = vista.escala > 1.001 ? "perto" : vista.escala < 0.999 ? "longe" : undefined;

  return (
    <ZoomContexto.Provider value={zoom}>
      <div ref={moldura} className="mapa-zoom" onKeyDown={aoTeclar}>
        <div
          ref={janela}
          className="mapa-zoom-janela"
          data-zoom={estado}
          data-arrastando={arrastando || undefined}
          onPointerDown={aoApertar}
          onPointerMove={aoMover}
          onPointerUp={aoSoltar}
          onPointerCancel={aoSoltar}
          onDragStart={(e) => e.preventDefault()}
          // O Tab que cai num setor ou código fora da parte visível traz o mapa até ele.
          onFocusCapture={(e) => {
            const j = janela.current;
            if (!j || !passaDaJanela(vista, medidasAtuais.current.base, medidasAtuais.current.janela)) return;
            const alvo = (e.target as HTMLElement).getBoundingClientRect();
            const r = j.getBoundingClientRect();
            const folga = 16;
            const dx = alvo.left < r.left ? r.left - alvo.left + folga : alvo.right > r.right ? r.right - alvo.right - folga : 0;
            const dy = alvo.top < r.top ? r.top - alvo.top + folga : alvo.bottom > r.bottom ? r.bottom - alvo.bottom - folga : 0;
            if (dx || dy) mudar((v, m) => arrastar(v, dx, dy, m.base, m.janela), true);
          }}
          onClickCapture={(e) => {
            if (!acabouDeArrastar.current) return;
            acabouDeArrastar.current = false;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          <div
            ref={palco}
            className="mapa-zoom-palco"
            data-suave={suave || undefined}
            style={{
              width: telaCheia && medido ? base.largura : undefined,
              transform: medido ? `translate(${vista.x}px, ${vista.y}px) scale(${vista.escala})` : undefined,
            }}
          >
            {children}
          </div>
          <div className="mapa-zoom-aviso" data-visivel={aviso || undefined} aria-hidden>
            <span>Ctrl + rolagem do mouse para aproximar</span>
          </div>
        </div>
        <div ref={setCamada} className="mapa-zoom-camada" />
        <div className="mapa-zoom-controles" role="toolbar" aria-label="Zoom do mapa">
          <button
            type="button"
            className="btn btn-fantasma btn-icone btn-sm"
            onClick={() => passo(1 / PASSO_DOS_BOTOES)}
            disabled={vista.escala <= ESCALA_MINIMA + 0.001}
            aria-label="Afastar"
            title="Afastar (Ctrl + rolagem para trás)"
          >
            <Icone nome="menos" tamanho={16} />
          </button>
          <button
            type="button"
            className="btn btn-fantasma btn-sm mapa-zoom-nivel"
            onClick={voltar}
            aria-label={`Zoom em ${porcentagem(vista.escala)}. Voltar ao tamanho inicial`}
            title="Voltar ao tamanho inicial"
          >
            {porcentagem(vista.escala)}
          </button>
          <button
            type="button"
            className="btn btn-fantasma btn-icone btn-sm"
            onClick={() => passo(PASSO_DOS_BOTOES)}
            disabled={vista.escala >= ESCALA_MAXIMA - 0.001}
            aria-label="Aproximar"
            title="Aproximar (Ctrl + rolagem para a frente)"
          >
            <Icone nome="mais" tamanho={16} />
          </button>
          {podeTelaCheia && (
            <button
              type="button"
              className="btn btn-fantasma btn-icone btn-sm"
              onClick={alternarTelaCheia}
              aria-label={telaCheia ? "Sair da tela cheia" : "Tela cheia"}
              title={telaCheia ? "Sair da tela cheia (Esc)" : "Tela cheia"}
            >
              <Icone nome={telaCheia ? "sair-tela-cheia" : "tela-cheia"} tamanho={16} />
            </button>
          )}
        </div>
        <p className="sr-only" aria-live="polite">
          {anuncio}
        </p>
      </div>
    </ZoomContexto.Provider>
  );
}
