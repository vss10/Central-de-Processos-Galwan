"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { achatar, setoresDistintos } from "@/lib/arvore";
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
    return e.sub && !e.sub.restrito ? [n, ...numeracoesDeGrupos(e.sub.etapas, n)] : [];
  });
}

export function VisoesProcesso({ etapas }: { etapas: NoEtapa[] }) {
  const passos = useMemo(() => achatar(etapas), [etapas]);
  const porNumeracao = useMemo(() => new Map(passos.map((p) => [p.numeracao, p.indice])), [passos]);
  const [visao, setVisao] = useState<Visao>("fluxo");
  const [selecionado, setSelecionado] = useState<number | null>(null);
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

  const fechar = useCallback(() => setSelecionado(null), []);

  if (!etapas.length) {
    return (
      <Vazio titulo="Este processo ainda não tem etapas.">
        <p>Registre uma nova versão para montar o passo a passo.</p>
      </Vazio>
    );
  }

  const setores = setoresDistintos(passos);
  const passagens = passos.filter((p, i) => i > 0 && passos[i - 1].no.setor.id !== p.no.setor.id).length;
  const grupos = numeracoesDeGrupos(etapas);

  return (
    <>
      <div className="cartao cartao-corpo" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <span className="rotulo">Percurso entre setores</span>
          <span className="suave">
            {passos.length} {passos.length === 1 ? "etapa" : "etapas"} · {setores.length}{" "}
            {setores.length === 1 ? "setor" : "setores"} · {passagens} {passagens === 1 ? "passagem" : "passagens"} entre
            setores
          </span>
        </div>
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
            selecionada={selecionado !== null ? passos[selecionado]?.numeracao ?? null : null}
            aoSelecionar={(n) => setSelecionado(porNumeracao.get(n) ?? null)}
            recolhidos={recolhidos}
            alternar={alternar}
          />
          <div className="fluxo-fim">
            <span className="fluxo-fim-marca">
              <Icone nome="bandeira" />
            </span>
            <span>Fim do processo</span>
          </div>
        </>
      ) : (
        <Raias passos={passos} selecionado={selecionado} aoSelecionar={setSelecionado} />
      )}

      {selecionado !== null && passos[selecionado] && (
        <GavetaEtapa passo={passos[selecionado]} total={passos.length} aoFechar={fechar} aoNavegar={setSelecionado} />
      )}
    </>
  );
}
