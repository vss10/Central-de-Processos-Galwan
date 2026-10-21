"use client";

import Link from "next/link";
import { LETRAS, prefixoGalho, type Escolhas } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import type { NoEtapa, NoSub } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, Markdown, PontosSetores } from "../basicos";
import { CaixaEtapa } from "./pecas";

type Props = {
  etapas: NoEtapa[];
  prefixo?: string;
  selecionada: string | null;
  aoSelecionar: (numeracao: string) => void;
  recolhidos: Set<string>;
  alternar: (numeracao: string) => void;
  escolhas: Escolhas;
  aoEscolher: (decisaoId: string, galhoId: string) => void;
};

function setoresDoSub(sub: NoSub) {
  const mapa = new Map<string, NoEtapa["setor"]>();
  const visitar = (lista: NoEtapa[]) =>
    lista.forEach((e) => {
      if (e.sub && !e.sub.restrito) visitar(e.sub.etapas);
      else mapa.set(e.setor.id, e.setor);
      e.galhos.forEach((g) => visitar(g.etapas));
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
            ) : no.tipo === "DECISAO" ? (
              <Bifurcacao {...props} no={no} numeracao={numeracao} ultima={!prefixo && i === etapas.length - 1} />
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

// Bifurcação: a etapa onde se escolhe o caminho e, abaixo, cada galho com as suas etapas.
// O galho "em destaque" é o que aparece no mapa, no percurso e na gaveta.
function Bifurcacao(props: Props & { no: NoEtapa; numeracao: string; ultima: boolean }) {
  const { no, numeracao, escolhas, aoEscolher, ultima } = props;
  const ativo = escolhas[no.id] ?? no.galhos[0]?.id;
  return (
    <div className="bifurcacao">
      <CaixaEtapa no={no} selecionada={props.selecionada === numeracao} aoClicar={() => props.aoSelecionar(numeracao)} />
      <div className="galhos" role="list" aria-label={`Caminhos de "${no.titulo}"`}>
        {no.galhos.map((g, gi) => {
          const prefixo = prefixoGalho(numeracao, gi);
          const emDestaque = g.id === ativo;
          return (
            <div key={g.id} className="galho" role="listitem" data-ativo={emDestaque || undefined}>
              <button
                type="button"
                className="galho-topo"
                onClick={() => aoEscolher(no.id, g.id)}
                aria-pressed={emDestaque}
                title={emDestaque ? "Caminho mostrado no mapa e no percurso" : "Mostrar este caminho no mapa e no percurso"}
              >
                <span className="galho-letra">{LETRAS[gi]}</span>
                <span className="galho-info">
                  <strong>{g.titulo}</strong>
                  {g.descricao && <span className="suave">{g.descricao}</span>}
                </span>
                <span className="galho-estado">{emDestaque ? "No mapa" : "Ver no mapa"}</span>
              </button>
              {g.etapas.length ? (
                <div className="galho-corpo">
                  <Fluxo
                    {...props}
                    etapas={g.etapas}
                    prefixo={prefixo}
                    aoSelecionar={(n) => {
                      aoEscolher(no.id, g.id);
                      props.aoSelecionar(n);
                    }}
                  />
                </div>
              ) : (
                <p className="suave galho-vazio">Sem etapas próprias neste caminho.</p>
              )}
              {ultima && (
                <div className="galho-fim">
                  <Icone nome="bandeira" tamanho={14} /> Este caminho termina o processo
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Grupo(props: Props & { no: NoEtapa; sub: NoSub; numeracao: string }) {
  const { sub, numeracao, no } = props;
  // Prazo e observação definidos no processo pai para este encaixe.
  const notaEncaixe = (no.prazo || no.descricao) && (
    <div className="aviso nota-encaixe">
      <Icone nome="info" tamanho={16} />
      <div>
        <b>Neste processo</b>
        {no.prazo && (
          <span className="info-item" style={{ marginLeft: 10 }}>
            <Icone nome="relogio" tamanho={14} /> Prazo: <b>{no.prazo}</b>
          </span>
        )}
        {no.descricao && <Markdown texto={no.descricao} />}
      </div>
    </div>
  );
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
          {sub.versao < sub.versaoVigente && ` (como era nesta versão; hoje v${sub.versaoVigente})`}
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
      {bloqueado && notaEncaixe && <div className="grupo-corpo">{notaEncaixe}</div>}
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
          {notaEncaixe}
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
