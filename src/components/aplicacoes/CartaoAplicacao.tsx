"use client";

import Link from "next/link";
import { useState } from "react";
import { estiloSetor } from "@/lib/cores";
import { quemMantem } from "@/lib/texto";
import type { AplicacaoCartao, SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { ChipSetor, SeloAcesso } from "../basicos";
import { PedirAcesso } from "../processo/PedirAcesso";
import { FormAplicacao, type QuemCadastra } from "./FormAplicacao";

// Todos veem o nome e para que serve; o link só chega a quem tem acesso (sem ele, `url` vem nulo do
// servidor). `setores` e `quem` servem à edição, para quem pode editar.
export function CartaoAplicacao({ a, setores, quem }: { a: AplicacaoCartao; setores: SetorMini[]; quem: QuemCadastra }) {
  const [editando, setEditando] = useState(false);
  const mantidaPorOutro = a.mantidaPor.id !== a.setor.id;
  const mostrarQuemMantem = mantidaPorOutro || a.observacaoManutencao !== "";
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
      {(mostrarQuemMantem || a.usadaEm.length > 0) && (
        <ul className="ca-detalhes">
          {mostrarQuemMantem && (
            <li>
              <Icone nome="ferramenta" tamanho={14} />
              <span>
                Mantida pelo setor <b>{quemMantem(a.mantidaPor.nome, a.observacaoManutencao)}</b>
              </span>
            </li>
          )}
          {a.usadaEm.length > 0 && (
            <li>
              <Icone nome="processos" tamanho={14} />
              <span>
                Usada em{" "}
                {a.usadaEm.map((p, i) => (
                  <span key={p.id}>
                    {i > 0 && ", "}
                    <Link href={`/processos/${p.id}`} className="codigo" title={p.titulo}>
                      {p.codigo}
                    </Link>
                  </span>
                ))}
              </span>
            </li>
          )}
        </ul>
      )}
      <div className="ca-rodape">
        {a.url ? (
          <a href={a.url} target="_blank" rel="noopener noreferrer" className="btn btn-tonal btn-sm">
            Abrir aplicação <Icone nome="externo" tamanho={16} />
            <span className="sr-only"> (abre em outra aba)</span>
          </a>
        ) : (
          <>
            <p className="ca-sem-link">
              <Icone nome="cadeado" tamanho={14} />
              {mantidaPorOutro
                ? `O link é só para os setores ${a.setor.nome} e ${a.mantidaPor.nome} e quem eles liberaram.`
                : `O link é só para o setor ${a.setor.nome} e quem ele liberou.`}
            </p>
            <PedirAcesso aplicacaoId={a.id} jaPedido={a.jaPedido} compacto />
          </>
        )}
      </div>
      {editando && <FormAplicacao aplicacao={a} setores={setores} quem={quem} aoFechar={() => setEditando(false)} />}
    </article>
  );
}
