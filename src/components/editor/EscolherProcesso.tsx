"use client";

import { useEffect, useMemo, useState } from "react";
import { estiloSetor } from "@/lib/cores";
import { contagemDoProcesso } from "@/lib/texto";
import type { SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, FaixaPercurso } from "../basicos";
import { Modal } from "../Modal";
import { carregarItensBusca, filtrarItens, type ItemBusca } from "../BuscaRapida";

export function EscolherProcesso({
  excluir,
  aoEscolher,
  aoFechar,
}: {
  excluir: string | null;
  aoEscolher: (p: ItemBusca) => void;
  aoFechar: () => void;
}) {
  const [itens, setItens] = useState<ItemBusca[] | null>(null);
  const [termo, setTermo] = useState("");
  const [setor, setSetor] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    carregarItensBusca(true)
      .then(setItens)
      .catch(() => setFalhou(true));
  }, []);

  const setores = useMemo(() => {
    const m = new Map<string, SetorMini>();
    (itens ?? []).filter((p) => !p.restrito).forEach((p) => m.set(p.setor.id, p.setor));
    return [...m.values()];
  }, [itens]);

  // Só encaixa o que a pessoa vê: o servidor recusa subprocesso novo sem acesso.
  const lista = useMemo(
    () => filtrarItens(itens ?? [], termo).filter((p) => (!setor || p.setor.id === setor) && !p.arquivado && !p.restrito),
    [itens, termo, setor],
  );

  return (
    <Modal titulo="Encaixar subprocesso" aoFechar={aoFechar} largo>
      <p className="apoio escolher-apoio">
        O processo escolhido vira uma etapa deste, como subprocesso. Ele continua sendo mantido pelo setor dele: quando
        ganhar uma nova versão, a mudança aparece aqui automaticamente.
      </p>
      <input
        className="input"
        placeholder="Buscar por título, código ou assunto…"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        aria-label="Buscar processo para encaixar como subprocesso"
      />
      {setores.length > 1 && (
        <div className="filtros escolher-filtros">
          <button type="button" className="filtro" aria-pressed={!setor} onClick={() => setSetor(null)}>
            Todos
          </button>
          {setores.map((s) => (
            <button
              key={s.id}
              type="button"
              className="filtro"
              style={estiloSetor(s.cor)}
              aria-pressed={setor === s.id}
              onClick={() => setSetor(setor === s.id ? null : s.id)}
            >
              <span className="ponto" /> {s.nome}
            </button>
          ))}
        </div>
      )}
      <ul className="escolha-lista">
        {lista.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className="escolha"
              style={estiloSetor(p.setor.cor)}
              disabled={p.id === excluir}
              onClick={() => aoEscolher(p)}
            >
              <span className="grupo-botoes escolha-topo">
                <ChipSetor setor={p.setor} />
                <span className="codigo">{p.codigo}</span>
                <span className="suave">
                  v{p.versao} · {contagemDoProcesso(p.numeros)}
                </span>
                {p.id === excluir && <span className="suave">(este processo)</span>}
              </span>
              <strong>{p.titulo}</strong>
              {p.resumo && <span className="suave">{p.resumo}</span>}
              <FaixaPercurso variante="fina" trechos={p.numeros.trechos} />
            </button>
          </li>
        ))}
        {itens && !lista.length && (
          <li className="vazio">
            <Icone nome="busca" /> Nenhum processo encontrado.
          </li>
        )}
        {!itens && (
          <li className="suave" role="status">
            {falhou ? "Não foi possível carregar os processos. Feche e tente de novo." : "Carregando…"}
          </li>
        )}
      </ul>
    </Modal>
  );
}
