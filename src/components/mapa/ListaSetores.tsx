import Link from "next/link";
import { estiloSetor } from "@/lib/cores";
import { resumoDoSetor, type SetorNoMapa } from "@/lib/mapa";
import { juntarComE } from "@/lib/texto";
import type { AplicacaoCartao, ProcessoResumo } from "@/lib/tipos";
import { Icone } from "../Icone";

export type GrupoDaLista = {
  no: SetorNoMapa;
  processos: ProcessoResumo[]; // do setor
  passam: ProcessoResumo[]; // de outros setores, com etapas neste
  aplicacoes: AplicacaoCartao[]; // que o setor usa
  mantidas: AplicacaoCartao[]; // que o setor mantém para outros setores
};

function ItemAplicacao({ a, apoio }: { a: AplicacaoCartao; apoio: string }) {
  return (
    <li>
      <Link href={`/aplicacoes#aplicacao-${a.id}`} className="lista-mapa-item">
        <span className="lista-mapa-icone" aria-hidden>
          <Icone nome="aplicacao" tamanho={16} />
        </span>
        <span className="lista-mapa-item-texto">
          <strong>{a.nome}</strong>
          <span className="suave">
            {a.restrita && <Icone nome="cadeado" tamanho={12} />} {apoio}
          </span>
        </span>
      </Link>
    </li>
  );
}

function ItemProcesso({ p, setorDaLista }: { p: ProcessoResumo; setorDaLista: string }) {
  const outros = p.numeros.setores.filter((s) => s.id !== setorDaLista).map((s) => s.nome);
  return (
    <li>
      <Link href={`/processos/${p.id}`} className="lista-mapa-item">
        <span className="codigo">{p.codigo}</span>
        <span className="lista-mapa-item-texto">
          <strong>{p.titulo}</strong>
          <span className="suave">
            {p.restrito ? (
              <>
                <Icone nome="cadeado" tamanho={12} /> Sem acesso: abra para pedir
              </>
            ) : outros.length ? (
              `passa por ${juntarComE(outros)}`
            ) : (
              "só neste setor"
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

// A visão em lista do mapa: no celular, sempre; no computador, quando a pessoa escolhe. Um setor
// por sanfona, o da pessoa primeiro e aberto. Sem JavaScript: é um <details>.
export function ListaSetores({ grupos }: { grupos: GrupoDaLista[] }) {
  return (
    <ul className="lista-mapa">
      {grupos.map(({ no, processos, passam, aplicacoes, mantidas }) => (
        <li key={no.setor.id}>
          <details className="lista-mapa-setor" open={no.meu} style={estiloSetor(no.setor.cor)}>
            <summary>
              <span className="lista-mapa-lasca" aria-hidden />
              <span className="lista-mapa-titulo">
                <strong>{no.setor.nome}</strong>
                <span className="suave">
                  {no.meu && "seu setor · "}
                  {resumoDoSetor(no)}
                </span>
              </span>
              <Icone nome="chevron-baixo" className="lista-mapa-seta" />
            </summary>
            <div className="lista-mapa-corpo">
              {processos.length > 0 && (
                <section>
                  <h3 className="rotulo">Processos</h3>
                  <ul>
                    {processos.map((p) => (
                      <ItemProcesso key={p.id} p={p} setorDaLista={no.setor.id} />
                    ))}
                  </ul>
                </section>
              )}
              {passam.length > 0 && (
                <section>
                  <h3 className="rotulo">De outros setores, com etapas aqui</h3>
                  <ul>
                    {passam.map((p) => (
                      <ItemProcesso key={p.id} p={p} setorDaLista={no.setor.id} />
                    ))}
                  </ul>
                </section>
              )}
              {aplicacoes.length > 0 && (
                <section>
                  <h3 className="rotulo">Aplicações</h3>
                  <ul>
                    {aplicacoes.map((a) => (
                      <ItemAplicacao key={a.id} a={a} apoio={a.descricao || (a.restrita ? "Sem acesso" : "")} />
                    ))}
                  </ul>
                </section>
              )}
              {mantidas.length > 0 && (
                <section>
                  <h3 className="rotulo">Mantidas para outros setores</h3>
                  <ul>
                    {mantidas.map((a) => (
                      <ItemAplicacao
                        key={a.id}
                        a={a}
                        apoio={`usada por ${juntarComE(a.usadaPor.map((s) => s.nome))}${a.observacaoManutencao && ` · com ${a.observacaoManutencao}`}`}
                      />
                    ))}
                  </ul>
                </section>
              )}
              {!processos.length && !passam.length && !aplicacoes.length && !mantidas.length && (
                <p className="suave">Nada cadastrado ainda.</p>
              )}
              <Link href={`/setores/${no.setor.slug}`} className="btn btn-fantasma btn-sm lista-mapa-abrir">
                Abrir {no.setor.nome} <Icone nome="seta-direita" tamanho={16} />
              </Link>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
