"use client";

import { useId, useState } from "react";
import type { Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import type { NoEtapa, SetorMini } from "@/lib/tipos";
import { ferramentasAlemDasAplicacoes, previaTexto } from "@/lib/texto";
import { chavesCitadas, urlImagem } from "@/lib/imagens";
import { Icone } from "../Icone";
import { ChipSetor } from "../basicos";

const AVISO_BLOQUEADO = {
  restrito: "Subprocesso restrito",
  ciclo: "Subprocesso que já aparece acima nesta cadeia",
  vazio: "Subprocesso ainda sem etapas",
} as const;

// O nome da caixa para o leitor de tela é só "Etapa 1.2: título"; setor, quem faz e prazo vão
// na descrição, para a prévia do texto não ser lida inteira a cada etapa.
function descricaoAcessivel(no: NoEtapa, bloqueado: Passo["bloqueado"]) {
  const decisao = no.tipo === "DECISAO";
  return [
    decisao && `Bifurcação em ${no.galhos.length} caminhos`,
    bloqueado && AVISO_BLOQUEADO[bloqueado],
    no.setor.nome,
    no.responsavel && `${decisao ? "Quem decide" : "Quem faz"}: ${no.responsavel}`,
    no.prazo && `Prazo: ${no.prazo}`,
  ]
    .filter(Boolean)
    .join(". ");
}

// `setorContexto` é o setor que estava com o processo logo antes desta etapa: o chip de setor só
// aparece quando a etapa muda de mãos, na forma "→ Jurídico".
// A compacta (Mapa por setores) mostra só a numeração e o título; o resto fica no painel.
export function CaixaEtapa({
  no,
  numeracao,
  selecionada,
  aoClicar,
  compacta = false,
  bloqueado = null,
  setorContexto,
}: {
  no: NoEtapa;
  numeracao?: string;
  selecionada?: boolean;
  aoClicar?: () => void;
  compacta?: boolean;
  bloqueado?: Passo["bloqueado"];
  setorContexto?: SetorMini;
}) {
  const idDescricao = useId();
  const [printFalhou, setPrintFalhou] = useState(false);
  // A caixa inteira é um botão: aqui a aplicação é só o nome; o link fica no painel da etapa.
  const ferramentas = [
    ...no.aplicacoes.map((a) => ({ nome: a.nome, aplicacao: true })),
    ...ferramentasAlemDasAplicacoes(no.ferramentas, no.aplicacoes).map((nome) => ({ nome, aplicacao: false })),
  ];
  const prints = compacta || printFalhou ? [] : chavesCitadas([no.descricao]);
  const mudaDeSetor = !setorContexto || setorContexto.id !== no.setor.id;
  const iconeTitulo = bloqueado ? (
    <Icone nome={bloqueado === "restrito" ? "cadeado" : "subprocesso"} tamanho={14} />
  ) : (
    !compacta && no.tipo === "DECISAO" && <Icone nome="galhos" tamanho={14} />
  );
  return (
    <button
      type="button"
      className="caixa"
      style={estiloSetor(no.setor.cor)}
      data-selecionada={selecionada || undefined}
      data-tipo={no.tipo}
      data-compacta={compacta || undefined}
      data-print={prints.length > 0 || undefined}
      onClick={aoClicar}
      aria-label={numeracao ? `Etapa ${numeracao}: ${no.titulo}` : no.titulo}
      aria-describedby={idDescricao}
      aria-haspopup={aoClicar ? "dialog" : undefined}
      title={compacta ? no.titulo : undefined}
    >
      <span id={idDescricao} className="sr-only">
        {descricaoAcessivel(no, bloqueado)}
      </span>
      {compacta ? (
        <>
          <span className="raia-num">{numeracao}</span>
          <span className="caixa-titulo">
            {iconeTitulo} {no.titulo}
          </span>
        </>
      ) : (
        <>
          <div className="caixa-texto">
            <div className="caixa-titulo">
              {iconeTitulo} {no.titulo}
            </div>
            <div className="caixa-topo">
              {mudaDeSetor && <ChipSetor setor={no.setor} passa={!!setorContexto} />}
              {no.responsavel && (
                <span className="info-item">
                  <Icone nome="pessoa" tamanho={14} /> {no.tipo === "DECISAO" ? `Decide: ${no.responsavel}` : no.responsavel}
                </span>
              )}
              {no.prazo && (
                <span className="info-item">
                  <Icone nome="relogio" tamanho={14} /> {no.prazo}
                </span>
              )}
            </div>
            {no.descricao && <div className="caixa-desc">{previaTexto(no.descricao)}</div>}
            {(ferramentas.length > 0 || no.anexos.length > 0) && (
              <div className="caixa-rodape">
                {ferramentas.slice(0, 4).map((f) => (
                  <span key={f.nome} className="ferramenta" data-aplicacao={f.aplicacao || undefined}>
                    <Icone nome={f.aplicacao ? "aplicacao" : /claude|skill/i.test(f.nome) ? "skill" : "ferramenta"} tamanho={12} />
                    {f.nome}
                  </span>
                ))}
                {no.anexos.length > 0 && (
                  <span className="anexo-contagem">
                    <Icone nome="arquivo" tamanho={14} /> {no.anexos.length}
                  </span>
                )}
              </div>
            )}
          </div>
          {prints.length > 0 && (
            <span className="caixa-print">
              <img src={urlImagem(prints[0])} alt="" loading="lazy" onError={() => setPrintFalhou(true)} />
              {prints.length > 1 && <span className="caixa-print-mais">+{prints.length - 1}</span>}
            </span>
          )}
        </>
      )}
    </button>
  );
}
