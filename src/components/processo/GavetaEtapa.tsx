"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { atalhoPermitido, useCamada } from "../useCamada";
import { LETRAS, type Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { Icone } from "../Icone";
import { ChipSetor, Markdown } from "../basicos";
import { ListaAnexos } from "../ListaAnexos";
import { listaFerramentas } from "@/lib/texto";

// Na bifurcação, `aoEscolher` transforma a lista de caminhos em botões de escolha.
export function DetalheEtapa({
  passo,
  escolhido,
  aoEscolher,
  textoEscolha = "Seguir por este caminho",
}: {
  passo: Passo;
  escolhido?: string;
  aoEscolher?: (galhoId: string) => void;
  textoEscolha?: string;
}) {
  const { no, bloqueado } = passo;
  const ferramentas = listaFerramentas(no.ferramentas);
  const decisao = no.tipo === "DECISAO";
  return (
    <>
      {decisao && (
        <section className="det-secao">
          <h3 className="rotulo">Caminhos possíveis</h3>
          <ul className="opcoes-galho">
            {no.galhos.map((g, gi) => {
              const n = g.etapas.length;
              const ativo = g.id === escolhido;
              const conteudo = (
                <>
                  <span className="galho-letra">{LETRAS[gi]}</span>
                  <span className="galho-info">
                    <strong>{g.titulo}</strong>
                    {g.descricao && <span>{g.descricao}</span>}
                    <span className="suave">{n ? `${n} ${n === 1 ? "etapa própria" : "etapas próprias"}` : "Sem etapas próprias"}</span>
                  </span>
                  {aoEscolher && (
                    <span className="galho-estado">{ativo ? <><Icone nome="check" tamanho={14} /> Escolhido</> : textoEscolha}</span>
                  )}
                </>
              );
              return (
                <li key={g.id}>
                  {aoEscolher ? (
                    <button type="button" className="opcao-galho" aria-pressed={ativo} onClick={() => aoEscolher(g.id)}>
                      {conteudo}
                    </button>
                  ) : (
                    <div className="opcao-galho">{conteudo}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {bloqueado === "restrito" && no.sub && (
        <div className="aviso">
          <Icone nome="cadeado" />
          <span>
            Esta etapa é conduzida pelo setor <b>{no.sub.setor.nome}</b> ({no.sub.codigo}). O passo a passo dela não
            está compartilhado com o seu setor — peça acesso ao responsável pelo processo.
          </span>
        </div>
      )}
      {bloqueado === "ciclo" && (
        <div className="aviso atencao">
          <Icone nome="alerta" /> Este subprocesso já aparece acima nesta mesma cadeia.
        </div>
      )}
      {bloqueado === "vazio" && no.sub && (
        <div className="aviso">
          <Icone nome="info" />
          <span>
            O processo <Link href={`/processos/${no.sub.processoId}`}>{no.sub.titulo}</Link> ainda não tem etapas
            registradas.
          </span>
        </div>
      )}
      {ferramentas.length > 0 && (
        <section className="det-secao">
          <h3 className="rotulo">Ferramentas e apoio</h3>
          <div className="grupo-botoes">
            {ferramentas.map((f) => (
              <span key={f} className="ferramenta">
                <Icone nome={/claude|skill/i.test(f) ? "skill" : "ferramenta"} tamanho={13} /> {f}
              </span>
            ))}
          </div>
        </section>
      )}
      {no.descricao && (
        <section className="det-secao">
          <h3 className="rotulo">{decisao ? "Como decidir" : "Como fazer"}</h3>
          <Markdown texto={no.descricao} />
        </section>
      )}
      {no.anexos.length > 0 && (
        <section className="det-secao">
          <h3 className="rotulo">Anexos desta etapa</h3>
          <ListaAnexos anexos={no.anexos} />
        </section>
      )}
      {!bloqueado && !decisao && !no.descricao && !ferramentas.length && !no.anexos.length && (
        <p className="suave">Nenhuma instrução detalhada foi registrada para esta etapa.</p>
      )}
    </>
  );
}

export const temContexto = (passo: Passo) => passo.caminho.length > 0 || passo.galhos.length > 0;

// Onde a etapa está: dentro de quais subprocessos e em qual caminho de cada bifurcação.
export function CaminhoSub({ passo }: { passo: Passo }) {
  if (!temContexto(passo)) return null;
  return (
    <div className="caminho-sub">
      {passo.caminho.length > 0 && <span>Dentro de</span>}
      {passo.caminho.map((s, i) => (
        <span key={i} style={{ display: "contents" }}>
          {i > 0 && <Icone nome="chevron-direita" tamanho={12} />}
          <Link href={`/processos/${s.processoId}`} style={estiloSetor(s.setor.cor)}>
            {s.codigo} · {s.titulo}
          </Link>
        </span>
      ))}
      {passo.galhos.map((g) => (
        <span key={g.decisaoId} className="caminho-galho">
          <Icone nome="galhos" tamanho={12} /> Caminho {g.letra} · {g.titulo}
        </span>
      ))}
    </div>
  );
}

export function GavetaEtapa({
  passo,
  total,
  aoFechar,
  aoNavegar,
  aoEscolher,
  escolhido,
}: {
  passo: Passo;
  total: number;
  aoFechar: () => void;
  aoNavegar: (indice: number) => void;
  aoEscolher?: (decisaoId: string, galhoId: string) => void;
  escolhido?: string;
}) {
  const { no } = passo;
  const ref = useRef<HTMLElement>(null);
  useCamada(ref, aoFechar, { focoInicial: "[data-fechar]" });

  // Setas trocam de etapa, menos quando há um anexo aberto por cima ou o foco está num campo.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!atalhoPermitido(e, 1)) return;
      if (e.key === "ArrowRight" && passo.indice < total - 1) aoNavegar(passo.indice + 1);
      if (e.key === "ArrowLeft" && passo.indice > 0) aoNavegar(passo.indice - 1);
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [passo.indice, total, aoNavegar]);

  return (
    <>
      <div className="gaveta-fundo" onClick={aoFechar} />
      <aside ref={ref} className="gaveta" style={estiloSetor(no.setor.cor)} role="dialog" aria-modal="true" aria-label={no.titulo} tabIndex={-1}>
        <div className="det-faixa" />
        <div className="det-cabeca">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span className="rotulo">
              Etapa {passo.numeracao} · {passo.indice + 1} de {total}
            </span>
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} aria-label="Fechar" data-fechar>
              <Icone nome="fechar" />
            </button>
          </div>
          <h2>{no.titulo}</h2>
          <div className="det-linha">
            <ChipSetor setor={no.setor} />
            {no.responsavel && (
              <span className="info-item">
                <Icone nome="pessoa" tamanho={14} /> {no.responsavel}
              </span>
            )}
            {no.prazo && (
              <span className="info-item">
                <Icone nome="relogio" tamanho={14} /> {no.prazo}
              </span>
            )}
          </div>
          {temContexto(passo) && (
            <div style={{ marginTop: 12 }}>
              <CaminhoSub passo={passo} />
            </div>
          )}
        </div>
        <div className="det-corpo">
          <DetalheEtapa
            passo={passo}
            escolhido={escolhido ?? no.galhos[0]?.id}
            aoEscolher={aoEscolher && ((g) => aoEscolher(no.id, g))}
            textoEscolha="Ver este caminho"
          />
        </div>
        <div className="det-pe">
          <button
            type="button"
            className="btn btn-secundario btn-sm"
            disabled={passo.indice === 0}
            onClick={() => aoNavegar(passo.indice - 1)}
          >
            <Icone nome="seta-esquerda" tamanho={16} /> Anterior
          </button>
          <button
            type="button"
            className="btn btn-primario btn-sm"
            disabled={passo.indice >= total - 1}
            onClick={() => aoNavegar(passo.indice + 1)}
          >
            Próxima etapa <Icone nome="seta-direita" tamanho={16} />
          </button>
        </div>
      </aside>
    </>
  );
}
