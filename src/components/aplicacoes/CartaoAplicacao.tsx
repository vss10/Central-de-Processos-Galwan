"use client";

import { useState } from "react";
import { estiloSetor } from "@/lib/cores";
import type { AplicacaoCartao, SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, SeloAcesso } from "../basicos";
import { PedirAcesso } from "../processo/PedirAcesso";
import { FormAplicacao } from "./FormAplicacao";

// Todos veem o nome e para que serve; o link só chega a quem tem acesso (sem ele, `url` vem nulo do
// servidor). `setores` serve à edição, para quem pode editar.
export function CartaoAplicacao({ a, setores }: { a: AplicacaoCartao; setores: SetorMini[] }) {
  const [editando, setEditando] = useState(false);
  return (
    <article id={`aplicacao-${a.id}`} className="ca" data-restrita={a.restrita || undefined} style={estiloSetor(a.setor.cor)}>
      <div className="ca-topo">
        <ChipSetor setor={a.setor} />
        {a.restrita ? (
          <span className="selo acesso">
            <Icone nome="cadeado" tamanho={13} /> Sem acesso
          </span>
        ) : (
          <SeloAcesso visibilidade={a.visibilidade} compartilhado={a.compartilhadoCom.length} />
        )}
        {a.editavel && (
          <button type="button" className="btn btn-fantasma btn-icone btn-sm ca-editar" aria-label={`Editar ${a.nome}`} onClick={() => setEditando(true)}>
            <Icone nome="editar" tamanho={16} />
          </button>
        )}
      </div>
      <h3 className="ca-nome">
        <Icone nome="aplicacao" tamanho={18} /> {a.nome}
      </h3>
      {a.descricao && <p className="ca-descricao">{a.descricao}</p>}
      <div className="ca-rodape">
        {a.url ? (
          <a href={a.url} target="_blank" rel="noopener noreferrer" className="btn btn-tonal btn-sm">
            Abrir aplicação <Icone nome="externo" tamanho={16} />
            <span className="sr-only"> (abre em outra aba)</span>
          </a>
        ) : (
          <>
            <p className="ca-sem-link">
              <Icone nome="cadeado" tamanho={14} /> O link é só para o setor {a.setor.nome} e quem ele liberou.
            </p>
            <PedirAcesso aplicacaoId={a.id} jaPedido={a.jaPedido} compacto />
          </>
        )}
      </div>
      {editando && (
        <FormAplicacao aplicacao={a} setores={setores} setoresDono={[a.setor]} aoFechar={() => setEditando(false)} />
      )}
    </article>
  );
}
