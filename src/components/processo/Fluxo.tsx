"use client";

import Link from "next/link";
import { estiloSetor } from "@/lib/cores";
import type { NoEtapa, NoSub } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, PontosSetores } from "../basicos";
import { CaixaEtapa } from "./pecas";

type Props = {
  etapas: NoEtapa[];
  prefixo?: string;
  selecionada: string | null;
  aoSelecionar: (numeracao: string) => void;
  recolhidos: Set<string>;
  alternar: (numeracao: string) => void;
};

function setoresDoSub(sub: NoSub) {
  const mapa = new Map<string, NoEtapa["setor"]>();
  const visitar = (lista: NoEtapa[]) =>
    lista.forEach((e) => {
      if (e.sub && !e.sub.restrito) visitar(e.sub.etapas);
      else mapa.set(e.setor.id, e.setor);
    });
  visitar(sub.etapas);
  return [...mapa.values()];
}

export function Fluxo(props: Props) {
  const { etapas, prefixo = "" } = props;
  return (
    <ol className="fluxo-lista">
      {etapas.map((no, i) => {
        const numeracao = prefixo ? `${prefixo}.${i + 1}` : `${i + 1}`;
        return (
          <li key={numeracao} className="fluxo-no" style={estiloSetor(no.setor.cor)}>
            <div className="fluxo-num" style={numeracao.length > 3 ? { fontSize: 11 } : undefined}>
              {numeracao}
            </div>
            {no.sub ? (
              <Grupo {...props} no={no} sub={no.sub} numeracao={numeracao} />
            ) : (
              <CaixaEtapa
                no={no}
                selecionada={props.selecionada === numeracao}
                aoClicar={() => props.aoSelecionar(numeracao)}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Grupo(props: Props & { no: NoEtapa; sub: NoSub; numeracao: string }) {
  const { sub, numeracao } = props;
  const bloqueado = sub.restrito || sub.ciclo || sub.etapas.length === 0;
  const aberto = !bloqueado && !props.recolhidos.has(numeracao);

  const cabeca = (
    <>
      <span className="grupo-icone">
        <Icone nome={sub.restrito ? "cadeado" : "subprocesso"} />
      </span>
      <span className="grupo-info">
        <span className="grupo-tipo">
          Subprocesso · {sub.codigo} · v{sub.versao}
        </span>
        <span className="grupo-titulo">{sub.titulo}</span>
      </span>
      <ChipSetor setor={sub.setor} />
      {!bloqueado && (
        <>
          <PontosSetores setores={setoresDoSub(sub)} />
          <span className="suave">
            {sub.etapas.length} {sub.etapas.length === 1 ? "etapa" : "etapas"}
          </span>
          <span className="grupo-alternar">
            <Icone nome="chevron-baixo" />
          </span>
        </>
      )}
    </>
  );

  return (
    <div className="grupo" style={estiloSetor(sub.setor.cor)} data-aberto={aberto}>
      {bloqueado ? (
        <button type="button" className="grupo-cabeca" onClick={() => props.aoSelecionar(numeracao)}>
          {cabeca}
        </button>
      ) : (
        <button type="button" className="grupo-cabeca" onClick={() => props.alternar(numeracao)} aria-expanded={aberto}>
          {cabeca}
        </button>
      )}
      {sub.restrito && (
        <div className="grupo-restrito">
          <Icone nome="cadeado" /> Etapa conduzida pelo setor {sub.setor.nome}. O detalhamento é restrito a quem tem acesso.
        </div>
      )}
      {sub.ciclo && !sub.restrito && (
        <div className="grupo-restrito">
          <Icone nome="alerta" /> Este subprocesso já aparece acima nesta cadeia — o detalhamento não é repetido.
        </div>
      )}
      {!sub.restrito && !sub.ciclo && sub.etapas.length === 0 && (
        <div className="grupo-restrito">
          <Icone nome="info" /> Este processo ainda não tem etapas registradas.
        </div>
      )}
      {aberto && (
        <div className="grupo-corpo">
          {sub.resumo && (
            <p className="apoio" style={{ marginBottom: 14, fontSize: 14 }}>
              {sub.resumo}
            </p>
          )}
          <Fluxo {...props} etapas={sub.etapas} prefixo={numeracao} />
          <div style={{ marginTop: 14 }}>
            <Link href={`/processos/${sub.processoId}`} className="btn btn-fantasma btn-sm">
              Abrir {sub.codigo} <Icone nome="seta-direita" tamanho={16} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
