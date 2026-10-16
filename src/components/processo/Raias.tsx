"use client";

// Mapa por setores: cada setor é uma raia e cada etapa fica na raia de quem a executa.
// As linhas mostram a sequência; as azuis marcam a passagem de um setor para outro.
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { setoresDistintos, type Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { CaixaEtapa } from "./pecas";

const LARGURA_COLUNA = 210;
const LARGURA_NOME = 176;
const ALTURA_FAIXA_SUB = 36;

type Faixa = { profundidade: number; inicio: number; fim: number; titulo: string; codigo: string; cor: string };

function faixasDeSubprocesso(passos: Passo[]) {
  const faixas: Faixa[] = [];
  const profundidade = Math.max(0, ...passos.map((p) => p.caminho.length));
  for (let d = 0; d < profundidade; d++) {
    let atual: (Faixa & { chave: string }) | null = null;
    for (let i = 0; i < passos.length; i++) {
      const p = passos[i];
      const sub = p.caminho[d];
      // a numeração identifica cada ocorrência do subprocesso (o mesmo pode aparecer duas vezes)
      const chave = sub ? p.numeracao.split(".").slice(0, d + 1).join(".") : "";
      if (atual && atual.chave === chave) {
        atual.fim = i;
        continue;
      }
      if (atual) faixas.push(atual);
      atual = sub
        ? { chave, profundidade: d, inicio: i, fim: i, titulo: sub.titulo, codigo: sub.codigo, cor: sub.setor.cor }
        : null;
    }
    if (atual) faixas.push(atual);
  }
  return { faixas, profundidade };
}

export function Raias({
  passos,
  selecionado,
  aoSelecionar,
}: {
  passos: Passo[];
  selecionado: number | null;
  aoSelecionar: (indice: number) => void;
}) {
  const setores = useMemo(() => setoresDistintos(passos), [passos]);
  const linhaDoSetor = useMemo(() => new Map(setores.map((s, i) => [s.id, i])), [setores]);
  const { faixas, profundidade } = useMemo(() => faixasDeSubprocesso(passos), [passos]);
  const contagem = useMemo(() => {
    const m = new Map<string, number>();
    passos.forEach((p) => m.set(p.no.setor.id, (m.get(p.no.setor.id) ?? 0) + 1));
    return m;
  }, [passos]);

  const grade = useRef<HTMLDivElement>(null);
  const caixas = useRef<(HTMLDivElement | null)[]>([]);
  const [linhas, setLinhas] = useState<{ d: string; passagem: boolean }[]>([]);
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 });
  const id = useId().replace(/:/g, "");

  useLayoutEffect(() => {
    const el = grade.current;
    if (!el) return;
    const calcular = () => {
      const base = el.getBoundingClientRect();
      const r = caixas.current.map((c) => c?.querySelector(".caixa")?.getBoundingClientRect());
      const novas: { d: string; passagem: boolean }[] = [];
      for (let i = 0; i < passos.length - 1; i++) {
        const a = r[i];
        const b = r[i + 1];
        if (!a || !b) continue;
        const x1 = a.right - base.left;
        const y1 = a.top + a.height / 2 - base.top;
        const x2 = b.left - base.left - 2;
        const y2 = b.top + b.height / 2 - base.top;
        const meio = x1 + (x2 - x1) / 2;
        novas.push({
          d: Math.abs(y1 - y2) < 1 ? `M${x1} ${y1} H${x2}` : `M${x1} ${y1} H${meio} V${y2} H${x2}`,
          passagem: passos[i].no.setor.id !== passos[i + 1].no.setor.id,
        });
      }
      setLinhas(novas);
      setTamanho({ w: el.scrollWidth, h: el.scrollHeight });
    };
    calcular();
    const ro = new ResizeObserver(calcular);
    ro.observe(el);
    return () => ro.disconnect();
  }, [passos]);

  const passagens = linhas.filter((l) => l.passagem).length;

  return (
    <div className="raias-moldura">
      <div className="raias-rolagem">
        <div
          ref={grade}
          className="raias"
          style={{
            gridTemplateColumns: `${LARGURA_NOME}px repeat(${passos.length}, ${LARGURA_COLUNA}px)`,
            gridTemplateRows: `${profundidade ? `repeat(${profundidade}, ${ALTURA_FAIXA_SUB}px) ` : ""}repeat(${setores.length}, minmax(124px, auto))`,
          }}
        >
          {profundidade > 0 && <div className="raia-canto" style={{ gridRow: `1 / ${profundidade + 1}`, gridColumn: 1 }} />}

          {setores.map((s, i) => (
            <div
              key={`fundo-${s.id}`}
              className="raia-fundo"
              style={{ ...estiloSetor(s.cor), gridRow: profundidade + i + 1, gridColumn: "1 / -1", marginRight: -34 }}
            />
          ))}
          {setores.map((s, i) => (
            <div key={`nome-${s.id}`} className="raia-nome" style={{ ...estiloSetor(s.cor), gridRow: profundidade + i + 1, gridColumn: 1 }}>
              <strong>{s.nome}</strong>
              <small>
                {contagem.get(s.id)} {contagem.get(s.id) === 1 ? "etapa" : "etapas"}
              </small>
            </div>
          ))}

          {faixas.map((f, i) => (
            <div
              key={`faixa-${i}`}
              className="raia-sub"
              title={`${f.codigo} · ${f.titulo}`}
              style={{ ...estiloSetor(f.cor), gridRow: f.profundidade + 1, gridColumn: `${f.inicio + 2} / ${f.fim + 3}` }}
            >
              <span>
                {f.codigo} · {f.titulo}
              </span>
            </div>
          ))}

          {passos.map((p, i) => (
            <div
              key={p.numeracao}
              ref={(el) => {
                caixas.current[i] = el;
              }}
              className="raia-celula"
              style={{ gridRow: profundidade + (linhaDoSetor.get(p.no.setor.id) ?? 0) + 1, gridColumn: i + 2 }}
            >
              <CaixaEtapa
                no={p.no}
                numeracao={p.numeracao}
                compacta
                bloqueado={p.bloqueado}
                selecionada={selecionado === i}
                aoClicar={() => aoSelecionar(i)}
              />
            </div>
          ))}

          <svg className="raias-conexoes" width={tamanho.w} height={tamanho.h} aria-hidden>
            <defs>
              <marker id={`seta-${id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
                <path d="M0 0 L8 4 L0 8 z" fill="#9aa6b7" />
              </marker>
              <marker id={`seta-forte-${id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
                <path d="M0 0 L8 4 L0 8 z" fill="#1c3b66" />
              </marker>
            </defs>
            {linhas.map((l, i) => (
              <path
                key={i}
                d={l.d}
                className={l.passagem ? "passagem" : undefined}
                markerEnd={`url(#${l.passagem ? "seta-forte-" : "seta-"}${id})`}
              />
            ))}
          </svg>
        </div>
      </div>
      <div className="raias-legenda">
        <span>
          <i /> passagem para outro setor ({passagens})
        </span>
        <span>
          <i className="mesma" /> sequência dentro do mesmo setor
        </span>
        <span>Clique em uma caixinha para ver o detalhe · role para o lado para ver o processo inteiro</span>
      </div>
    </div>
  );
}
