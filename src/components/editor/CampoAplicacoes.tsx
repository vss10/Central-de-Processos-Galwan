"use client";

import { useEffect, useRef } from "react";
import type { AplicacaoParaVincular, SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";

// O painel da etapa leva para cá ("Vincular aplicação"): o editor abre a etapa e foca esta escolha.
export const idEscolhaAplicacao = (chave: string) => `apl-escolha-${chave}`;

// Aplicações cadastradas na Central que a etapa usa. Ferramentas de fora (RM, e-mail, SharePoint)
// continuam no campo de texto "Ferramentas e apoio".
export function CampoAplicacoes({
  chave,
  ids,
  disponiveis,
  aoMudar,
}: {
  chave: string;
  ids: string[];
  disponiveis: AplicacaoParaVincular[];
  aoMudar: (ids: string[]) => void;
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
  const porSetor = new Map<string, { setor: SetorMini; lista: AplicacaoParaVincular[] }>();
  for (const a of restantes) {
    const grupo = porSetor.get(a.setor.id) ?? { setor: a.setor, lista: [] };
    grupo.lista.push(a);
    porSetor.set(a.setor.id, grupo);
  }

  // O botão clicado some com a etiqueta; o foco vai para a escolha, em vez de cair no BODY.
  function tirar(id: string) {
    focarEscolha.current = true;
    aoMudar(ids.filter((x) => x !== id));
  }

  return (
    <div className="campo" role="group" aria-labelledby={idRotulo}>
      <span id={idRotulo} className="campo-rotulo">
        Aplicações da Central
      </span>
      {vinculadas.length > 0 && (
        <ul className="vinculos">
          {vinculadas.map((a) => (
            <li key={a.id} className="vinculo">
              <Icone nome="aplicacao" tamanho={14} />
              <span>{a.nome}</span>
              <button type="button" className="vinculo-tirar" aria-label={`Tirar ${a.nome} desta etapa`} onClick={() => tirar(a.id)}>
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
        aria-label="Vincular aplicação à etapa"
        aria-describedby={`${idRotulo}-ajuda`}
        onChange={(e) => e.target.value && aoMudar([...ids, e.target.value])}
      >
        <option value="">{restantes.length ? "Vincular uma aplicação…" : "Todas as aplicações já estão nesta etapa"}</option>
        {[...porSetor.values()].map(({ setor, lista }) => (
          <optgroup key={setor.id} label={setor.nome}>
            {lista.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <span id={`${idRotulo}-ajuda`} className="campo-ajuda">
        Na etapa, quem tem acesso abre a aplicação com um clique; quem não tem pode pedir.
      </span>
    </div>
  );
}
