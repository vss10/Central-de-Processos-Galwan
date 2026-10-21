"use client";

import { useEffect, useMemo, useState } from "react";
import { estiloSetor } from "@/lib/cores";
import type { SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, MiniBlocos } from "../basicos";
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
    (itens ?? []).forEach((p) => m.set(p.setor.id, p.setor));
    return [...m.values()];
  }, [itens]);

  const lista = useMemo(
    () => filtrarItens(itens ?? [], termo).filter((p) => (!setor || p.setor.id === setor) && !p.arquivado),
    [itens, termo, setor],
  );

  return (
    <Modal titulo="Encaixar um processo existente" aoFechar={aoFechar} largo>
      <p className="apoio" style={{ fontSize: 14, marginBottom: 14 }}>
        O processo escolhido vira uma etapa deste. Ele continua sendo mantido pelo setor dele — quando ganhar uma nova
        versão, a mudança aparece aqui automaticamente.
      </p>
      <input
        className="input"
        placeholder="Buscar por título, código ou assunto…"
        value={termo}
        onChange={(e) => setTermo(e.target.value)}
        aria-label="Buscar processo para encaixar"
      />
      {setores.length > 1 && (
        <div className="filtros" style={{ margin: "12px 0 0" }}>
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
              <span className="grupo-botoes" style={{ gap: 8 }}>
                <ChipSetor setor={p.setor} />
                <span className="codigo">{p.codigo}</span>
                <span className="suave">
                  v{p.versao} · {p.totalEtapas} etapas
                </span>
                {p.id === excluir && <span className="suave">(este processo)</span>}
              </span>
              <strong>{p.titulo}</strong>
              {p.resumo && <span className="suave">{p.resumo}</span>}
              <MiniBlocos blocos={p.blocos} />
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
