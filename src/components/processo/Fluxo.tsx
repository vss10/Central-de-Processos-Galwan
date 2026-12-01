"use client";

import Link from "next/link";
import { Fragment } from "react";
import { LETRAS, achatar, numerar, prefixoGalho, type Escolhas } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { plural } from "@/lib/formatos";
import type { NoEtapa, NoSub, SetorMini } from "@/lib/tipos";
import { avisoRestrito } from "@/lib/texto";
import { PedirAcesso } from "./PedirAcesso";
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
  // Setor que estava com o processo logo antes desta lista (vazio no começo do processo).
  setorAnterior?: SetorMini;
  // Numeração da etapa que vem depois desta lista (vazio quando a lista termina o processo).
  depois?: string;
  // Nível do título de cada subprocesso: h3 no primeiro nível, h4 dentro dele e assim por diante.
  nivelTitulo?: number;
};

const TITULOS = ["h3", "h4", "h5", "h6"] as const;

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
  const { etapas, prefixo = "", escolhas } = props;
  // A passagem entre setores ganha linha própria só no primeiro nível; dentro de um subprocesso
  // ou caminho, a troca aparece no chip "→ setor" da etapa.
  const primeiroNivel = !prefixo;
  let anterior = props.setorAnterior;
  return (
    <ol className="fluxo-lista">
      {etapas.map((no, i) => {
        const numeracao = numerar(prefixo, i);
        const seguinte = i < etapas.length - 1 ? numerar(prefixo, i + 1) : props.depois;
        // Pelos passos do próprio nó: num subprocesso ou bifurcação, quem recebe é o setor da
        // primeira etapa e quem entrega adiante é o da última do caminho escolhido.
        const seus = achatar([no], escolhas);
        const entrada = seus[0]?.no.setor ?? no.setor;
        const saida = seus[seus.length - 1]?.no.setor ?? no.setor;
        const passaDe = primeiroNivel && anterior && anterior.id !== entrada.id ? anterior : null;
        const contexto = passaDe ? entrada : (anterior ?? entrada);
        anterior = saida;
        return (
          <Fragment key={numeracao}>
            {passaDe && (
              <li
                className="fluxo-passagem"
                style={{ ...estiloSetor(entrada.cor), ["--c-de" as string]: passaDe.cor }}
              >
                <span className="fluxo-passagem-marca" aria-hidden />
                <span aria-hidden>
                  Passa para <b>{entrada.nome}</b>
                </span>
                <span className="sr-only">
                  Passa de {passaDe.nome} para {entrada.nome}
                </span>
              </li>
            )}
            <li id={`etapa-${numeracao}`} className="fluxo-no" data-tipo={no.tipo} style={estiloSetor(no.setor.cor)}>
              {/* A numeração já está no nome da caixa ou do subprocesso, para o leitor de tela. */}
              <div className="fluxo-num" data-longa={numeracao.length > 3 || undefined} aria-hidden>
                {numeracao}
              </div>
              {no.sub ? (
                <Grupo {...props} no={no} sub={no.sub} numeracao={numeracao} seguinte={seguinte} setorAnterior={contexto} />
              ) : no.tipo === "DECISAO" ? (
                <Bifurcacao {...props} no={no} numeracao={numeracao} seguinte={seguinte} setorAnterior={contexto} />
              ) : (
                <CaixaEtapa
                  no={no}
                  numeracao={numeracao}
                  setorContexto={contexto}
                  selecionada={props.selecionada === numeracao}
                  aoClicar={() => props.aoSelecionar(numeracao)}
                />
              )}
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

// Bifurcação como garfo: a etapa onde se escolhe o caminho, os caminhos lado a lado (empilhados
// quando não cabem) e a linha onde eles voltam a se juntar. Qual caminho entra no percurso se
// escolhe só no cabeçalho, ao lado da faixa; aqui ele ganha apenas a etiqueta "No percurso".
// Abrir uma etapa de outro caminho não muda o percurso: o painel segue aquele caminho sozinho.
function Bifurcacao(props: Props & { no: NoEtapa; numeracao: string; seguinte?: string }) {
  const { no, numeracao, escolhas, seguinte } = props;
  const ativo = escolhas[no.id] ?? no.galhos[0]?.id;
  return (
    <div className="bifurcacao">
      <CaixaEtapa
        no={no}
        numeracao={numeracao}
        setorContexto={props.setorAnterior}
        selecionada={props.selecionada === numeracao}
        aoClicar={() => props.aoSelecionar(numeracao)}
      />
      <div
        className="galhos"
        role="list"
        aria-label={`Caminhos de "${no.titulo}"`}
        data-muitos={no.galhos.length > 3 || undefined}
      >
        {no.galhos.map((g, gi) => {
          const prefixo = prefixoGalho(numeracao, gi);
          const noPercurso = g.id === ativo;
          return (
            <div key={g.id} className="galho" role="listitem" data-ativo={noPercurso || undefined}>
              <div className="galho-topo">
                <span className="galho-letra">
                  <span className="sr-only">Caminho </span>
                  {LETRAS[gi]}
                </span>
                <span className="galho-info">
                  <strong>{g.titulo}</strong>
                  {g.descricao && <span className="suave">{g.descricao}</span>}
                </span>
                {noPercurso && <span className="galho-estado">No percurso</span>}
              </div>
              {g.etapas.length ? (
                <div className="galho-corpo">
                  <Fluxo
                    {...props}
                    etapas={g.etapas}
                    prefixo={prefixo}
                    setorAnterior={no.setor}
                    depois={seguinte}
                  />
                </div>
              ) : (
                <p className="suave galho-vazio">Sem etapas próprias neste caminho.</p>
              )}
            </div>
          );
        })}
      </div>
      <p className="galhos-juncao">
        {seguinte ? (
          <>
            <Icone nome="galhos" tamanho={14} /> Os caminhos se juntam aqui e o processo segue na etapa {seguinte}
          </>
        ) : (
          <>
            <Icone nome="bandeira" tamanho={14} /> Cada caminho termina o processo
          </>
        )}
      </p>
    </div>
  );
}

// Cabeçalho do subprocesso em sanfona: um título com o botão que abre e fecha o corpo, para quem
// usa leitor de tela poder pular de subprocesso em subprocesso pelos títulos.
function Grupo(props: Props & { no: NoEtapa; sub: NoSub; numeracao: string; seguinte?: string }) {
  const { sub, numeracao, no, seguinte } = props;
  const nivel = props.nivelTitulo ?? 3;
  const Titulo = TITULOS[Math.min(nivel, 6) - 3];
  const idCorpo = `grupo-${numeracao}-corpo`;
  // Prazo e observação definidos no processo pai para este encaixe.
  const notaEncaixe = (no.prazo || no.descricao) && (
    <div className="aviso nota-encaixe">
      <Icone nome="info" tamanho={16} />
      <div>
        <b>Neste processo</b>
        {no.prazo && (
          <span className="info-item">
            <Icone nome="relogio" tamanho={14} /> Prazo: <b>{no.prazo}</b>
          </span>
        )}
        {no.descricao && <Markdown texto={no.descricao} />}
      </div>
    </div>
  );
  const bloqueado = sub.restrito || sub.ciclo || sub.etapas.length === 0;
  const aberto = !bloqueado && !props.recolhidos.has(numeracao);
  const setores = bloqueado ? [] : setoresDoSub(sub);

  const cabeca = (
    <>
      <span className="sr-only">Etapa {numeracao}: </span>
      <span className="grupo-icone">
        <Icone nome={sub.restrito ? "cadeado" : "subprocesso"} />
      </span>
      <span className="grupo-info">
        <span className="grupo-titulo">{sub.titulo}</span>
        <span className="grupo-tipo">
          {sub.oculto ? (
            "Parte restrita"
          ) : (
            <>
              Subprocesso · {sub.codigo} · v{sub.versao}
              {sub.versao < sub.versaoVigente && ` (como era nesta versão; hoje v${sub.versaoVigente})`}
            </>
          )}
        </span>
      </span>
      {/* No celular, chip, contagem e seta descem juntos para a segunda linha do cabeçalho. */}
      <span className="grupo-meta">
        <ChipSetor setor={sub.setor} />
        {!bloqueado && (
          <>
            {setores.length > 1 && <PontosSetores setores={setores} />}
            <span className="suave">
              {plural(sub.etapas.length, "etapa", "etapas")}
            </span>
            <span className="grupo-alternar">
              <Icone nome="chevron-baixo" />
            </span>
          </>
        )}
      </span>
    </>
  );

  return (
    <div className="grupo" style={estiloSetor(sub.setor.cor)} data-aberto={aberto}>
      <Titulo className="grupo-nivel">
        {bloqueado ? (
          <button type="button" className="grupo-cabeca" onClick={() => props.aoSelecionar(numeracao)} aria-haspopup="dialog">
            {cabeca}
          </button>
        ) : (
          <button
            type="button"
            className="grupo-cabeca"
            onClick={() => props.alternar(numeracao)}
            aria-expanded={aberto}
            aria-controls={idCorpo}
          >
            {cabeca}
          </button>
        )}
      </Titulo>
      {bloqueado && notaEncaixe && <div className="grupo-corpo">{notaEncaixe}</div>}
      {sub.restrito && sub.resumo && <p className="grupo-resumo-restrito">{sub.resumo}</p>}
      {sub.restrito && (
        <div className="grupo-restrito">
          <Icone nome="cadeado" tamanho={16} />
          <span>{avisoRestrito(sub.setor.nome, sub.codigo, sub.oculto)}</span>
          {!sub.oculto && <PedirAcesso processoId={sub.processoId} compacto />}
        </div>
      )}
      {sub.ciclo && !sub.restrito && (
        <div className="grupo-restrito">
          <Icone nome="alerta" tamanho={16} /> Este subprocesso já aparece acima nesta cadeia — o detalhamento não é repetido.
        </div>
      )}
      {!sub.restrito && !sub.ciclo && sub.etapas.length === 0 && (
        <div className="grupo-restrito">
          <Icone nome="info" tamanho={16} /> Este processo ainda não tem etapas registradas.
        </div>
      )}
      {/* O corpo fica sempre na página, para a sanfona abrir e fechar deslizando; fechado, ele é
          inert (fora do Tab, do leitor de tela e da busca da página). O div do meio é o que encolhe:
          o respiro do corpo, nele, impediria a linha da grade de chegar a zero. */}
      {!bloqueado && (
        <div className="grupo-sanfona" inert={!aberto}>
          <div>
            <div className="grupo-corpo" id={idCorpo}>
              {notaEncaixe}
              {sub.resumo && (
                <p className="apoio grupo-resumo">
                  {sub.resumo}
                </p>
              )}
              <Fluxo {...props} etapas={sub.etapas} prefixo={numeracao} depois={seguinte} nivelTitulo={nivel + 1} />
              <div className="grupo-abrir">
                <Link href={`/processos/${sub.processoId}`} className="btn btn-fantasma btn-sm">
                  Ver processo completo ({sub.codigo}) <Icone nome="seta-direita" tamanho={16} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
