"use client";

// Marcar um print dentro da Central: retângulo, seta, números e caneta sobre a imagem.
// As marcas são desenhadas num <canvas> na resolução original do print; ao salvar, vira uma
// imagem nova (PNG) que substitui a anterior no texto.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { plural } from "@/lib/formatos";
import { TAMANHO_MAXIMO_IMAGEM } from "@/lib/imagens";
import { Icone } from "../Icone";
import { useCamada } from "../useCamada";

type Ferramenta = "retangulo" | "seta" | "numero" | "caneta";
type Trecho = { cor: string; x1: number; y1: number; x2: number; y2: number };
type Marca =
  | ({ tipo: "retangulo" } & Trecho)
  | ({ tipo: "seta" } & Trecho)
  | { tipo: "numero"; cor: string; x: number; y: number; n: number }
  | { tipo: "caneta"; cor: string; pontos: [number, number][] };

const FERRAMENTAS: { valor: Ferramenta; rotulo: string; ajuda: string }[] = [
  { valor: "retangulo", rotulo: "Destacar área", ajuda: "Arraste sobre o botão ou campo" },
  { valor: "seta", rotulo: "Seta", ajuda: "Arraste do início até a ponta da seta" },
  { valor: "numero", rotulo: "Número", ajuda: "Clique para marcar 1, 2, 3… na ordem dos cliques" },
  { valor: "caneta", rotulo: "Caneta", ajuda: "Desenhe à mão livre" },
];

// Cores vivas de propósito: a marca precisa saltar sobre qualquer tela.
const CORES = [
  { nome: "Vermelho", cor: "#e0262f", texto: "#ffffff" },
  { nome: "Amarelo", cor: "#f5b800", texto: "#002142" },
  { nome: "Azul", cor: "#1f8fd1", texto: "#ffffff" },
];

function desenharMarca(ctx: CanvasRenderingContext2D, m: Marca, esp: number) {
  ctx.strokeStyle = m.cor;
  ctx.fillStyle = m.cor;
  ctx.lineWidth = esp;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (m.tipo === "retangulo") {
    const [x, y, w, h] = [Math.min(m.x1, m.x2), Math.min(m.y1, m.y2), Math.abs(m.x2 - m.x1), Math.abs(m.y2 - m.y1)];
    ctx.globalAlpha = 0.14;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeRect(x, y, w, h);
  } else if (m.tipo === "seta") {
    const angulo = Math.atan2(m.y2 - m.y1, m.x2 - m.x1);
    const ponta = esp * 4.5;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2 - Math.cos(angulo) * ponta * 0.8, m.y2 - Math.sin(angulo) * ponta * 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(m.x2, m.y2);
    ctx.lineTo(m.x2 - ponta * Math.cos(angulo - 0.45), m.y2 - ponta * Math.sin(angulo - 0.45));
    ctx.lineTo(m.x2 - ponta * Math.cos(angulo + 0.45), m.y2 - ponta * Math.sin(angulo + 0.45));
    ctx.closePath();
    ctx.fill();
  } else if (m.tipo === "numero") {
    const raio = esp * 4.2;
    ctx.beginPath();
    ctx.arc(m.x, m.y, raio, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(2, esp / 2);
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = CORES.find((c) => c.cor === m.cor)?.texto ?? "#ffffff";
    ctx.font = `700 ${Math.round(raio * 1.15)}px "Titillium Web", Calibri, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(m.n), m.x, m.y + raio * 0.05);
  } else {
    ctx.beginPath();
    m.pontos.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
}

const tamanhoUtil = (m: Marca) =>
  m.tipo === "numero" ? Infinity : m.tipo === "caneta" ? m.pontos.length : Math.hypot(m.x2 - m.x1, m.y2 - m.y1);

export function MarcarPrint({
  src,
  aoSalvar,
  aoFechar,
}: {
  src: string;
  aoSalvar: (imagem: Blob) => Promise<void>;
  aoFechar: () => void;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const imagem = useRef<HTMLImageElement | null>(null);
  const [pronta, setPronta] = useState(false);
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const [rascunho, setRascunho] = useState<Marca | null>(null);
  const [ferramenta, setFerramenta] = useState<Ferramenta>("retangulo");
  const [cor, setCor] = useState(CORES[0].cor);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Número que o próximo clique da ferramenta Número vai marcar; a pessoa pode pular ou voltar.
  const [proximo, setProximo] = useState(1);
  // Com marcações feitas, Esc e Cancelar pedem confirmação por 5 s antes de jogar o trabalho fora.
  const [confirmarDescarte, setConfirmarDescarte] = useState(false);
  const cancelar = useRef<HTMLButtonElement>(null);
  useCamada(raiz, () => tentarFechar());

  function tentarFechar() {
    if (salvando) return;
    if (marcas.length && !confirmarDescarte) {
      setConfirmarDescarte(true);
      return;
    }
    aoFechar();
  }

  // O foco vai para o botão depois de ele virar "Descartar N marcações?": focado antes, o leitor de
  // tela anunciaria "Cancelar". A região viva no rodapé cobre quem já estava no botão.
  useEffect(() => {
    if (!confirmarDescarte) return;
    cancelar.current?.focus();
    const t = setTimeout(() => setConfirmarDescarte(false), 5000);
    return () => clearTimeout(t);
  }, [confirmarDescarte]);

  function desfazer() {
    const ultima = marcas[marcas.length - 1];
    if (!ultima) return;
    if (ultima.tipo === "numero") setProximo(ultima.n);
    setMarcas((ms) => ms.slice(0, -1));
  }

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imagem.current = img;
      const c = tela.current;
      if (c) [c.width, c.height] = [img.naturalWidth, img.naturalHeight];
      setPronta(true);
    };
    img.onerror = () => setErro("Não foi possível abrir o print para marcar.");
    img.src = src;
  }, [src]);

  const espessura = () => {
    const c = tela.current;
    return c ? Math.max(3, Math.round(Math.max(c.width, c.height) / 260)) : 3;
  };

  useEffect(() => {
    const c = tela.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !imagem.current || !pronta) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(imagem.current, 0, 0);
    for (const m of rascunho ? [...marcas, rascunho] : marcas) desenharMarca(ctx, m, espessura());
  }, [marcas, rascunho, pronta]);

  function ponto(e: PointerEvent<HTMLCanvasElement>): [number, number] {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  }

  function comecar(e: PointerEvent<HTMLCanvasElement>) {
    if (!pronta || salvando) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = ponto(e);
    if (ferramenta === "numero") {
      setMarcas((ms) => [...ms, { tipo: "numero", cor, x, y, n: proximo }]);
      setProximo((n) => n + 1);
    } else if (ferramenta === "caneta") {
      setRascunho({ tipo: "caneta", cor, pontos: [[x, y]] });
    } else {
      setRascunho({ tipo: ferramenta, cor, x1: x, y1: y, x2: x, y2: y });
    }
  }

  function mover(e: PointerEvent<HTMLCanvasElement>) {
    if (!rascunho) return;
    const [x, y] = ponto(e);
    setRascunho(rascunho.tipo === "caneta" ? { ...rascunho, pontos: [...rascunho.pontos, [x, y]] } : rascunho.tipo === "numero" ? rascunho : { ...rascunho, x2: x, y2: y });
  }

  function terminar() {
    // Um clique sem arrastar não vira marca.
    if (rascunho && tamanhoUtil(rascunho) > espessura() * 2) setMarcas((ms) => [...ms, rascunho]);
    setRascunho(null);
  }

  async function salvar() {
    const c = tela.current;
    if (!c) return;
    setErro(null);
    setSalvando(true);
    const gerar = (tipo: string, qualidade?: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, tipo, qualidade));
    try {
      let blob = await gerar("image/png");
      // Print muito grande em PNG pode passar do limite; em JPG fica bem menor.
      if (blob && blob.size > TAMANHO_MAXIMO_IMAGEM) blob = await gerar("image/jpeg", 0.9);
      if (!blob) throw new Error("Não foi possível gerar a imagem marcada.");
      await aoSalvar(blob);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar as marcações.");
      setSalvando(false);
    }
  }

  const ajuda = FERRAMENTAS.find((f) => f.valor === ferramenta)?.ajuda;

  // No body: dentro do .bloco, que recebe transform ao arrastar, o fundo fixo seria cortado.
  return createPortal(
    <div className="marcar-fundo">
      <div
        ref={raiz}
        className="marcar"
        role="dialog"
        aria-modal="true"
        aria-label="Marcar print"
        tabIndex={-1}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
            e.preventDefault();
            desfazer();
          }
        }}
      >
        <div className="marcar-barra">
          <div className="grupo-botoes" role="group" aria-label="Ferramenta">
            {FERRAMENTAS.map((f) => (
              <button
                key={f.valor}
                type="button"
                className="btn btn-secundario btn-sm marcar-ferramenta"
                aria-pressed={ferramenta === f.valor}
                onClick={() => setFerramenta(f.valor)}
              >
                {f.rotulo}
              </button>
            ))}
          </div>
          <div className="grupo-botoes" role="group" aria-label="Cor">
            {CORES.map((c) => (
              <button
                key={c.cor}
                type="button"
                className="marcar-cor"
                style={{ ["--c" as string]: c.cor }}
                aria-pressed={cor === c.cor}
                aria-label={c.nome}
                title={c.nome}
                onClick={() => setCor(c.cor)}
              />
            ))}
          </div>
          <div className="grupo-botoes">
            <button type="button" className="btn btn-fantasma btn-sm" disabled={!marcas.length} onClick={desfazer} aria-keyshortcuts="Control+Z" title="Desfazer (Ctrl+Z)">
              <Icone nome="reiniciar" tamanho={16} /> Desfazer
            </button>
            <button
              type="button"
              className="btn btn-fantasma btn-sm"
              disabled={!marcas.length}
              onClick={() => {
                setMarcas([]);
                setProximo(1);
              }}
            >
              Limpar
            </button>
          </div>
        </div>
        <div className="suave marcar-ajuda">
          <span>{ajuda}</span>
          {ferramenta === "numero" && (
            <span className="marcar-proximo">
              Próximo: <b aria-live="polite">{proximo}</b>
              <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={() => setProximo((n) => n + 1)} aria-label="Aumentar o próximo número">
                <Icone nome="chevron-cima" tamanho={16} />
              </button>
              <button
                type="button"
                className="btn btn-fantasma btn-icone btn-sm"
                disabled={proximo <= 1}
                onClick={() => setProximo((n) => Math.max(1, n - 1))}
                aria-label="Diminuir o próximo número"
              >
                <Icone nome="chevron-baixo" tamanho={16} />
              </button>
            </span>
          )}
        </div>
        <div className="marcar-area">
          {!pronta && !erro && <span className="suave">Abrindo o print…</span>}
          <canvas
            ref={tela}
            className="marcar-tela"
            data-pronta={pronta || undefined}
            onPointerDown={comecar}
            onPointerMove={mover}
            onPointerUp={terminar}
            onPointerCancel={terminar}
            aria-label="Print para marcar"
          />
        </div>
        <div className="marcar-pe">
          {erro ? (
            <span className="aviso erro marcar-erro" role="alert">
              <Icone nome="alerta" /> {erro}
            </span>
          ) : (
            <span className="suave">
              {marcas.length ? plural(marcas.length, "marcação", "marcações") : "Nenhuma marcação ainda."}
            </span>
          )}
          <span className="sr-only" aria-live="polite">
            {confirmarDescarte && `Descartar ${plural(marcas.length, "marcação", "marcações")}? Aperte de novo para confirmar.`}
          </span>
          <div className="grupo-botoes">
            <button ref={cancelar} type="button" className="btn btn-fantasma" onClick={tentarFechar} disabled={salvando}>
              {confirmarDescarte ? `Descartar ${plural(marcas.length, "marcação", "marcações")}?` : "Cancelar"}
            </button>
            <button type="button" className="btn btn-primario" onClick={salvar} disabled={!pronta || !marcas.length || salvando}>
              <Icone nome="check" tamanho={16} /> {salvando ? "Salvando…" : "Salvar marcações"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
