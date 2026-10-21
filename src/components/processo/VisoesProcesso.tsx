"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { LETRAS, achatar, prefixoGalho, setoresDistintos, type Escolhas } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import type { NoEtapa } from "@/lib/tipos";
import { Icone } from "../Icone";
import { Vazio } from "../basicos";
import { Fluxo } from "./Fluxo";
import { GavetaEtapa } from "./GavetaEtapa";
import { Percurso } from "./pecas";
import { Raias } from "./Raias";

type Visao = "fluxo" | "raias";
const CHAVE_VISAO = "galwan:visao-processo";

function numeracoesDeGrupos(etapas: NoEtapa[], prefixo = ""): string[] {
  return etapas.flatMap((e, i) => {
    const n = prefixo ? `${prefixo}.${i + 1}` : `${i + 1}`;
    const doSub = e.sub && !e.sub.restrito ? [n, ...numeracoesDeGrupos(e.sub.etapas, n)] : [];
    const dosGalhos = e.galhos.flatMap((g, gi) => numeracoesDeGrupos(g.etapas, prefixoGalho(n, gi)));
    return [...doSub, ...dosGalhos];
  });
}

export function VisoesProcesso({ etapas }: { etapas: NoEtapa[] }) {
  // Em cada bifurcação, o caminho mostrado no mapa, no percurso e na gaveta (o primeiro, se nada for escolhido).
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const passos = useMemo(() => achatar(etapas, escolhas), [etapas, escolhas]);
  const porNumeracao = useMemo(() => new Map(passos.map((p) => [p.numeracao, p.indice])), [passos]);
  const [visao, setVisao] = useState<Visao>("fluxo");
  // Guardada pela numeração: trocar de caminho muda a lista de passos, não a etapa escolhida.
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const salva = localStorage.getItem(CHAVE_VISAO);
      if (salva === "fluxo" || salva === "raias") setVisao(salva);
    } catch {}
  }, []);

  function trocarVisao(v: Visao) {
    setVisao(v);
    try {
      localStorage.setItem(CHAVE_VISAO, v);
    } catch {}
  }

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

  const fechar = useCallback(() => setSelecionada(null), []);
  const irPara = useCallback((indice: number) => setSelecionada(passos[indice]?.numeracao ?? null), [passos]);

  if (!etapas.length) {
    return (
      <Vazio titulo="Este processo ainda não tem etapas.">
        <p>Registre uma nova versão para montar o passo a passo.</p>
      </Vazio>
    );
  }

  const indiceSelecionado = selecionada !== null ? (porNumeracao.get(selecionada) ?? null) : null;
  const setores = setoresDistintos(passos);
  const passagens = passos.filter((p, i) => i > 0 && passos[i - 1].no.setor.id !== p.no.setor.id).length;
  const grupos = numeracoesDeGrupos(etapas);
  const bifurcacoes = passos.filter((p) => p.no.tipo === "DECISAO");

  return (
    <>
      <div className="cartao cartao-corpo" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <span className="rotulo">Percurso entre setores{bifurcacoes.length > 0 && " · caminho escolhido"}</span>
          <span className="suave">
            {passos.length} {passos.length === 1 ? "etapa" : "etapas"} · {setores.length}{" "}
            {setores.length === 1 ? "setor" : "setores"} · {passagens} {passagens === 1 ? "passagem" : "passagens"} entre
            setores
          </span>
        </div>
        {bifurcacoes.length > 0 && (
          <div className="caminhos">
            {bifurcacoes.map((b) => {
              const ativo = escolhas[b.no.id] ?? b.no.galhos[0]?.id;
              return (
                <div key={b.numeracao} className="caminho-escolha">
                  <span className="caminho-pergunta">
                    <Icone nome="galhos" tamanho={14} /> {b.numeracao} · {b.no.titulo}
                  </span>
                  <div className="visoes" role="group" aria-label={`Caminho em "${b.no.titulo}"`}>
                    {b.no.galhos.map((g, gi) => (
                      <button
                        key={g.id}
                        type="button"
                        className="visao"
                        aria-pressed={g.id === ativo}
                        onClick={() => escolher(b.no.id, g.id)}
                        style={estiloSetor(b.no.setor.cor)}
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
        <Percurso passos={passos} />
      </div>

      <div className="barra-visoes">
        <div className="visoes" role="group" aria-label="Forma de visualizar">
          <button type="button" className="visao" aria-pressed={visao === "fluxo"} onClick={() => trocarVisao("fluxo")}>
            <Icone nome="fluxo" tamanho={16} /> Fluxo
          </button>
          <button type="button" className="visao" aria-pressed={visao === "raias"} onClick={() => trocarVisao("raias")}>
            <Icone nome="raias" tamanho={16} /> Mapa por setores
          </button>
        </div>
        {visao === "fluxo" && grupos.length > 0 && (
          <div className="grupo-botoes">
            <button type="button" className="btn btn-fantasma btn-sm" onClick={() => setRecolhidos(new Set())}>
              Expandir tudo
            </button>
            <button type="button" className="btn btn-fantasma btn-sm" onClick={() => setRecolhidos(new Set(grupos))}>
              Recolher subprocessos
            </button>
          </div>
        )}
      </div>

      {visao === "fluxo" ? (
        <>
          <Fluxo
            etapas={etapas}
            selecionada={selecionada}
            aoSelecionar={setSelecionada}
            recolhidos={recolhidos}
            alternar={alternar}
            escolhas={escolhas}
            aoEscolher={escolher}
          />
          <div className="fluxo-fim">
            <span className="fluxo-fim-marca">
              <Icone nome="bandeira" />
            </span>
            <span>Fim do processo</span>
          </div>
        </>
      ) : (
        <Raias passos={passos} selecionado={indiceSelecionado} aoSelecionar={irPara} />
      )}

      {indiceSelecionado !== null && passos[indiceSelecionado] && (
        <GavetaEtapa
          passo={passos[indiceSelecionado]}
          total={passos.length}
          aoFechar={fechar}
          aoNavegar={irPara}
          aoEscolher={escolher}
          escolhido={escolhas[passos[indiceSelecionado].no.id]}
        />
      )}
    </>
  );
}
