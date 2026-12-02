"use client";

import { useEffect, useRef } from "react";
import { juntarComE } from "@/lib/texto";
import type { AplicacaoParaVincular } from "@/lib/tipos";
import { Icone } from "../Icone";

// O painel da etapa e a aba Contexto levam para cá ("Vincular aplicação"): o editor foca esta
// escolha. A do processo inteiro usa a chave CHAVE_DO_PROCESSO.
export const idEscolhaAplicacao = (chave: string) => `apl-escolha-${chave}`;
export const CHAVE_DO_PROCESSO = "processo";

// Aplicações cadastradas na Central que a etapa (ou o processo inteiro) usa. Ferramentas de fora
// (RM, e-mail, SharePoint) continuam no campo de texto "Ferramentas e apoio".
export function CampoAplicacoes({
  chave,
  ids,
  disponiveis,
  aoMudar,
  rotulo = "Aplicações da Central",
  ajuda = "Na etapa, quem tem acesso abre a aplicação com um clique; quem não tem pode pedir.",
}: {
  chave: string;
  ids: string[];
  disponiveis: AplicacaoParaVincular[];
  aoMudar: (ids: string[]) => void;
  rotulo?: string;
  ajuda?: string;
}) {
  const escolha = useRef<HTMLSelectElement>(null);
  const focarEscolha = useRef(false);
  const idRotulo = `apl-${chave}`;

  // Depois de redesenhar: com todas as aplicações vinculadas, a escolha estava desligada e só
  // aceita o foco quando volta a ter opções.
  useEffect(() => {
    if (!focarEscolha.current) return;
    focarEscolha.current = false;
    escolha.current?.focus();
  });
  const vinculadas = ids.flatMap((id) => disponiveis.filter((a) => a.id === id));
  const restantes = disponiveis.filter((a) => !ids.includes(a.id));
  // Agrupadas pelos setores que usam ("Comercial e Administrativo" é um grupo à parte).
  const porSetor = new Map<string, { rotulo: string; lista: AplicacaoParaVincular[] }>();
  for (const a of restantes) {
    const chave = a.usadaPor.map((s) => s.id).join("|");
    const grupo = porSetor.get(chave) ?? { rotulo: juntarComE(a.usadaPor.map((s) => s.nome)), lista: [] };
    grupo.lista.push(a);
    porSetor.set(chave, grupo);
  }

  // O botão clicado some com a etiqueta; o foco vai para a escolha, em vez de cair no BODY.
  function tirar(id: string) {
    focarEscolha.current = true;
    aoMudar(ids.filter((x) => x !== id));
  }

  const doProcesso = chave === CHAVE_DO_PROCESSO;
  return (
    <div className="campo" role="group" aria-labelledby={idRotulo}>
      <span id={idRotulo} className="campo-rotulo">
        {rotulo}
      </span>
      {vinculadas.length > 0 && (
        <ul className="vinculos">
          {vinculadas.map((a) => (
            <li key={a.id} className="vinculo">
              <Icone nome="aplicacao" tamanho={14} />
              <span>{a.nome}</span>
              <button
                type="button"
                className="vinculo-tirar"
                aria-label={`Tirar ${a.nome} ${doProcesso ? "do processo" : "desta etapa"}`}
                onClick={() => tirar(a.id)}
              >
                <Icone nome="fechar" tamanho={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <select
        ref={escolha}
        id={idEscolhaAplicacao(chave)}
        className="select"
        value=""
        disabled={!restantes.length}
        aria-label={doProcesso ? "Vincular aplicação ao processo" : "Vincular aplicação à etapa"}
        aria-describedby={`${idRotulo}-ajuda`}
        onChange={(e) => e.target.value && aoMudar([...ids, e.target.value])}
      >
        <option value="">
          {restantes.length
            ? "Vincular uma aplicação…"
            : `Todas as aplicações já estão ${doProcesso ? "neste processo" : "nesta etapa"}`}
        </option>
        {[...porSetor.entries()].map(([grupoChave, grupo]) => (
          <optgroup key={grupoChave} label={grupo.rotulo}>
            {grupo.lista.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <span id={`${idRotulo}-ajuda`} className="campo-ajuda">
        {ajuda}
      </span>
    </div>
  );
}
