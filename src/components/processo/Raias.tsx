"use client";

// Mapa por setores: cada setor é uma raia e cada trecho do percurso (etapas seguidas do mesmo
// setor) é uma coluna, com as etapas empilhadas na raia de quem as executa. Assim o processo
// inteiro cabe na tela e as passagens formam uma escada. As linhas azuis contínuas ligam o fim de
// um trecho ao começo do seguinte; dentro do trecho, a sequência é tracejada.
// As medidas (coluna do nome, largura e vão das colunas) ficam no CSS de .raias-moldura.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { LETRAS, percursoSetores, setoresDistintos, type Escolhas, type Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { contagemEtapas } from "@/lib/texto";
import type { NoEtapa } from "@/lib/tipos";
import { Icone } from "../Icone";
import { CaixaEtapa } from "./pecas";

export function Raias({
  passos,
  passagens,
  escolhas,
  selecionado,
  aoSelecionar,
  aoTrocarCaminho,
}: {
  passos: Passo[];
  passagens: number | null; // de passagensDoProcesso, a mesma do resumo do cabeçalho
  escolhas: Escolhas;
  selecionado: number | null;
  aoSelecionar: (indice: number) => void;
  aoTrocarCaminho: (decisaoId: string) => void;
}) {
  const setores = useMemo(() => setoresDistintos(passos), [passos]);
  const linhaDoSetor = useMemo(() => new Map(setores.map((s, i) => [s.id, i])), [setores]);
  const trechos = useMemo(() => percursoSetores(passos), [passos]);
  const contagem = useMemo(() => {
    const m = new Map<string, { visiveis: number; restritos: number }>();
    passos.forEach((p) => {
      const c = m.get(p.no.setor.id) ?? { visiveis: 0, restritos: 0 };
      if (p.bloqueado === "restrito") c.restritos++;
      else c.visiveis++;
      m.set(p.no.setor.id, c);
    });
    return m;
  }, [passos]);

  const rolagem = useRef<HTMLDivElement>(null);
  const grade = useRef<HTMLDivElement>(null);
  const etapas = useRef<(HTMLLIElement | null)[]>([]);
  const [linhas, setLinhas] = useState<string[]>([]);
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 });
  const [bordas, setBordas] = useState({ esquerda: false, direita: false });
  const id = useId().replace(/:/g, "");

  // Sombra na borda enquanto houver processo escondido daquele lado.
  const medirBordas = useCallback(() => {
    const el = rolagem.current;
    if (!el) return;
    const esquerda = el.scrollLeft > 0;
    const direita = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setBordas((b) => (b.esquerda === esquerda && b.direita === direita ? b : { esquerda, direita }));
  }, []);

  useLayoutEffect(() => {
    const el = grade.current;
    if (!el) return;
    const calcular = () => {
      const base = el.getBoundingClientRect();
      const caixa = (indice: number) => etapas.current[indice]?.querySelector(".caixa")?.getBoundingClientRect();
      const novas: string[] = [];
      for (let k = 0; k < trechos.length - 1; k++) {
        const a = caixa(trechos[k].inicio + trechos[k].passos - 1);
        const b = caixa(trechos[k + 1].inicio);
        if (!a || !b) continue;
        const x1 = a.right - base.left;
        const y1 = a.top + a.height / 2 - base.top;
        const x2 = b.left - base.left - 2;
        const y2 = b.top + b.height / 2 - base.top;
        const meio = x1 + (x2 - x1) / 2;
        if (Math.abs(y1 - y2) < 1) {
          novas.push(`M${x1} ${y1} H${x2}`);
          continue;
        }
        // Dobras com curva de até 8px: menor que a metade da descida e que o trecho reto até o meio.
        const r = Math.max(0, Math.min(8, Math.abs(y2 - y1) / 2, meio - x1));
        const s = Math.sign(y2 - y1);
        novas.push(
          `M${x1} ${y1} H${meio - r} Q${meio} ${y1} ${meio} ${y1 + s * r} V${y2 - s * r} Q${meio} ${y2} ${meio + r} ${y2} H${x2}`,
        );
      }
      setLinhas(novas);
      setTamanho({ w: el.scrollWidth, h: el.scrollHeight });
      medirBordas();
    };
    calcular();
    const ro = new ResizeObserver(calcular);
    ro.observe(el);
    if (rolagem.current) ro.observe(rolagem.current);
    return () => ro.disconnect();
  }, [trechos, medirBordas]);

  // Com Tab, o navegador só rola até a caixa focada se ela estiver toda fora da área visível: uma
  // caixa ainda um pouco à vista, meio embaixo da coluna fixa dos nomes, ficaria com o contorno de
  // foco escondido. O scroll-padding de .raias-rolagem desconta a coluna. Só no Tab, para não
  // atropelar a rolagem suave de quem chega pela faixa.
  const mostrarFocada = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab" && e.target instanceof HTMLElement) e.target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, []);

  // Navegando pelo painel da etapa, o mapa acompanha e mantém a etapa à vista.
  const numeracaoSelecionada = selecionado !== null ? passos[selecionado]?.numeracao : undefined;
  useEffect(() => {
    if (!numeracaoSelecionada) return;
    const alvo = grade.current?.querySelector<HTMLElement>(`[data-numeracao="${numeracaoSelecionada}"]`);
    const semMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    alvo?.scrollIntoView({ inline: "center", block: "nearest", behavior: semMovimento ? "auto" : "smooth" });
  }, [numeracaoSelecionada]);

  return (
    <div className="raias-moldura" role="region" aria-label="Mapa por setores">
      <div className="raias-legenda">
        {trechos.length > 1 && (
          <span>
            <i /> passagem para outro setor{passagens !== null && ` (${passagens})`}
          </span>
        )}
        <span>
          <i className="mesma" /> sequência no mesmo setor
        </span>
        <span className="raias-dica">Clique em uma etapa para ver o detalhe</span>
      </div>
      <div className="raias-janela" data-mais-esquerda={bordas.esquerda || undefined} data-mais-direita={bordas.direita || undefined}>
        <div ref={rolagem} className="raias-rolagem" onScroll={medirBordas} onKeyUp={mostrarFocada}>
          <div ref={grade} className="raias" style={{ ["--n" as string]: trechos.length }}>
            {setores.map((s, i) => (
              <div key={`fundo-${s.id}`} className="raia-fundo" style={{ ...estiloSetor(s.cor), gridRow: i + 1 }} />
            ))}
            {setores.map((s, i) => {
              const c = contagem.get(s.id) ?? { visiveis: 0, restritos: 0 };
              return (
                <div key={`nome-${s.id}`} className="raia-nome" style={{ ...estiloSetor(s.cor), gridRow: i + 1 }}>
                  <strong>{s.nome}</strong>
                  <span className="raia-sigla" aria-hidden>
                    {s.sigla || s.nome.slice(0, 3).toUpperCase()}
                  </span>
                  <small>
                    {c.restritos > 0 && <Icone nome="cadeado" tamanho={12} />}
                    {contagemEtapas(c.visiveis, c.restritos)}
                  </small>
                </div>
              );
            })}

            {trechos.map((t, k) => {
              let subAnterior = "";
              return (
                <div
                  key={k}
                  className="raia-celula"
                  data-indice={t.inicio}
                  style={{ gridRow: (linhaDoSetor.get(t.setor.id) ?? 0) + 1, gridColumn: k + 2 }}
                >
                  <ol className="raia-pilha">
                    {passos.slice(t.inicio, t.inicio + t.passos).map((p) => {
                      // Título do subprocesso em que a etapa está, quando ele muda dentro da pilha.
                      const sub = p.caminho[p.caminho.length - 1];
                      const chaveSub = p.ocorrencias[p.ocorrencias.length - 1] ?? "";
                      const mostrarSub = !!sub && chaveSub !== subAnterior;
                      subAnterior = chaveSub;
                      return (
                        <li
                          key={p.numeracao}
                          ref={(el) => {
                            etapas.current[p.indice] = el;
                          }}
                          data-numeracao={p.numeracao}
                        >
                          {mostrarSub && (
                            <span className="raia-pilha-sub" title={`${sub.codigo} · ${sub.titulo}`}>
                              {sub.codigo} · {sub.titulo}
                            </span>
                          )}
                          <CaixaEtapa
                            no={p.no}
                            numeracao={p.numeracao}
                            compacta
                            bloqueado={p.bloqueado}
                            selecionada={selecionado === p.indice}
                            aoClicar={() => aoSelecionar(p.indice)}
                          />
                          {p.no.tipo === "DECISAO" && (
                            <CaminhoDaDecisao no={p.no} escolhido={escolhas[p.no.id]} aoTrocar={() => aoTrocarCaminho(p.no.id)} />
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              );
            })}

            <svg className="raias-conexoes" width={tamanho.w} height={tamanho.h} aria-hidden>
              <defs>
                {/* Medida em espessuras da linha (2,5px): a ponta fica com 10px. */}
                <marker id={`seta-${id}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="4" markerHeight="4" orient="auto">
                  <path d="M0 0 L8 4 L0 8 z" />
                </marker>
              </defs>
              {linhas.map((d, i) => (
                <path key={i} d={d} markerEnd={`url(#seta-${id})`} />
              ))}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

// O Mapa mostra um caminho por vez; o seletor fica no cabeçalho, ao lado da faixa que ele muda.
function CaminhoDaDecisao({ no, escolhido, aoTrocar }: { no: NoEtapa; escolhido?: string; aoTrocar: () => void }) {
  const indice = Math.max(0, no.galhos.findIndex((g) => g.id === escolhido));
  return (
    <p className="raia-caminho" style={estiloSetor(no.setor.cor)}>
      <span>
        Caminho {LETRAS[indice]} de {no.galhos.length}
      </span>
      <span aria-hidden>·</span>
      <button type="button" className="raia-trocar" onClick={aoTrocar}>
        trocar<span className="sr-only"> o caminho de “{no.titulo}”</span>
      </button>
    </p>
  );
}
