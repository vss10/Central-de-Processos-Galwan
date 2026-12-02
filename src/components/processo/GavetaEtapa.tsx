"use client";

import Link from "next/link";
import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import type { Components, ExtraProps } from "react-markdown";
import { atalhoPermitido, useCamada } from "../useCamada";
import { LETRAS, type Passo } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { Icone } from "../Icone";
import { ChipSetor, Markdown } from "../basicos";
import { ListaAnexos } from "../ListaAnexos";
import { avisoRestrito, contarTarefas, ferramentasAlemDasAplicacoes } from "@/lib/texto";
import { EtiquetaAplicacao } from "./EtiquetaAplicacao";
import { PedirAcesso } from "./PedirAcesso";

// Lista de tarefas que se marca (no Executar). Cada item é identificado pela posição dele no
// texto, que não muda dentro de uma versão.
export type Marcaveis = { marcados: number[]; alternar: (posicao: number) => void };

// Os itens da lista leem as marcações pelo contexto, e não por uma função criada a cada
// renderização: com identidade estável, marcar um item não o desmonta, e o foco fica na caixa.
const MarcaveisContexto = createContext<Marcaveis | null>(null);

// A caixa que o markdown gera vem sem posição no texto; quem a desenha é o item.
function SemCaixa({ node: _node, ...props }: ComponentProps<"input"> & ExtraProps) {
  return props.type === "checkbox" ? null : <input {...props} />;
}

function ItemTarefa({ node, children, ...props }: ComponentProps<"li"> & ExtraProps) {
  const marcaveis = useContext(MarcaveisContexto);
  const posicao = node?.position?.start.offset;
  if (!marcaveis || !String(props.className ?? "").includes("task-list-item") || posicao === undefined) {
    return <li {...props}>{children}</li>;
  }
  // O texto inteiro do item é o rótulo da caixa; uma sublista fica fora dele, para o clique nela
  // não marcar o item de cima.
  const partes = Children.toArray(children);
  const sublistas = partes.filter((c) => isValidElement(c) && (c.type === "ul" || c.type === "ol"));
  const marcado = marcaveis.marcados.includes(posicao);
  return (
    <li {...props} data-marcado={marcado || undefined}>
      <label>
        <input type="checkbox" checked={marcado} onChange={() => marcaveis.alternar(posicao)} />
        {partes.filter((c) => !sublistas.includes(c))}
      </label>
      {sublistas}
    </li>
  );
}

const COMPONENTES_TAREFA: Components = { input: SemCaixa, li: ItemTarefa };

// Na bifurcação, `aoEscolher` (só no Executar) transforma a lista de caminhos em botões de
// escolha; no painel da etapa, ela só descreve os caminhos, porque o caminho se escolhe no
// cabeçalho. Com `marcaveis` (Executar), a lista de tarefas de "Como fazer" se marca e mostra a
// contagem. Com `hrefVincular` (quem edita o processo), "Ferramentas e apoio" leva ao editor para
// vincular aplicações a esta etapa.
export function DetalheEtapa({
  passo,
  escolhido,
  aoEscolher,
  marcaveis,
  hrefVincular,
}: {
  passo: Passo;
  escolhido?: string;
  aoEscolher?: (galhoId: string) => void;
  marcaveis?: Marcaveis;
  hrefVincular?: string;
}) {
  const { no, bloqueado } = passo;
  const ferramentas = ferramentasAlemDasAplicacoes(no.ferramentas, no.aplicacoes);
  const decisao = no.tipo === "DECISAO";
  const tarefas = contarTarefas(no.descricao);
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
                    <span className="galho-estado">
                      {ativo ? (
                        <>
                          <Icone nome="check" tamanho={14} /> Escolhido
                        </>
                      ) : (
                        <Icone nome="seta-direita" tamanho={20} />
                      )}
                    </span>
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
        <>
          {no.sub.resumo && (
            <section className="det-secao">
              <h3 className="rotulo">Resumo</h3>
              <p>{no.sub.resumo}</p>
            </section>
          )}
          <div className="aviso">
            <Icone nome="cadeado" tamanho={16} />
            <span>{avisoRestrito(no.sub.setor.nome, no.sub.codigo, no.sub.oculto)}</span>
          </div>
          {!no.sub.oculto && <PedirAcesso processoId={no.sub.processoId} compacto />}
        </>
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
      {(no.aplicacoes.length > 0 || ferramentas.length > 0 || hrefVincular) && (
        <section className="det-secao">
          <h3 className="rotulo">Ferramentas e apoio</h3>
          <div className="grupo-botoes">
            {no.aplicacoes.map((a) => (
              <EtiquetaAplicacao key={a.id} a={a} />
            ))}
            {ferramentas.map((f) => (
              <span key={f} className="ferramenta">
                <Icone nome={/claude|skill/i.test(f) ? "skill" : "ferramenta"} tamanho={13} /> {f}
              </span>
            ))}
            {hrefVincular && (
              <Link href={hrefVincular} className="btn btn-fantasma btn-sm">
                <Icone nome={no.aplicacoes.length ? "editar" : "mais"} tamanho={16} />
                {no.aplicacoes.length ? "Alterar aplicações" : "Vincular aplicação"}
              </Link>
            )}
          </div>
          {hrefVincular && (
            <p className="campo-ajuda">Abre o editor nesta etapa. O vínculo entra na próxima versão do processo.</p>
          )}
        </section>
      )}
      {no.descricao && (
        <section className="det-secao">
          <div className="det-secao-cabeca">
            <h3 className="rotulo">{decisao ? "Como decidir" : "Como fazer"}</h3>
            {tarefas > 0 &&
              (marcaveis ? (
                <span className="suave">
                  {Math.min(marcaveis.marcados.length, tarefas)} de {tarefas} {tarefas === 1 ? "item marcado" : "itens marcados"}
                </span>
              ) : (
                <span className="suave">Para marcar, execute o processo</span>
              ))}
          </div>
          <MarcaveisContexto value={marcaveis ?? null}>
            <Markdown texto={no.descricao} componentes={marcaveis ? COMPONENTES_TAREFA : undefined} />
          </MarcaveisContexto>
        </section>
      )}
      {no.anexos.length > 0 && (
        <section className="det-secao">
          <h3 className="rotulo">Anexos desta etapa</h3>
          <ListaAnexos anexos={no.anexos} />
        </section>
      )}
      {!bloqueado && !decisao && !no.descricao && !ferramentas.length && !no.aplicacoes.length && !no.anexos.length && (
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
        <span key={i} className="caminho-sub-parte">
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
  proxima,
  total,
  aoFechar,
  aoNavegar,
  mostrarPosicao,
  outroCaminho,
  hrefExecutar,
  hrefVincular,
}: {
  passo: Passo;
  proxima?: Passo;
  total: number;
  // Falso com subprocesso restrito no percurso: o "N de M" contaria cada restrito como uma etapa
  // e desmentiria as "etapas visíveis" do cabeçalho.
  mostrarPosicao: boolean;
  // O painel anda por um caminho diferente do escolhido no cabeçalho (abriu uma etapa de outro
  // caminho): o "N de M" é deste caminho, e não o do cabeçalho.
  outroCaminho: boolean;
  aoFechar: () => void;
  aoNavegar: (indice: number) => void;
  hrefExecutar?: string;
  hrefVincular?: string;
}) {
  const { no } = passo;
  const ref = useRef<HTMLElement>(null);
  const idTitulo = useId();
  useCamada(ref, aoFechar, { focoInicial: "[data-fechar]" });
  // Sentido da última troca de etapa: o conteúdo novo entra pelo lado de onde veio. Sem valor
  // na abertura, que já tem a entrada da própria gaveta.
  const [direcao, setDirecao] = useState<"frente" | "tras">();

  const navegar = useCallback(
    (indice: number) => {
      // Título e corpo são recriados a cada etapa (a key abaixo): o foco que estivesse neles
      // cairia no BODY, e o leitor de tela perderia o lugar.
      if (document.activeElement?.closest(".det-troca")) {
        ref.current?.querySelector<HTMLElement>("[data-fechar]")?.focus({ preventScroll: true });
      }
      setDirecao(indice > passo.indice ? "frente" : "tras");
      aoNavegar(indice);
    },
    [passo.indice, aoNavegar],
  );

  // Setas trocam de etapa, menos quando há um anexo aberto por cima ou o foco está num campo.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!atalhoPermitido(e, 1)) return;
      if (e.key === "ArrowRight" && passo.indice < total - 1) navegar(passo.indice + 1);
      if (e.key === "ArrowLeft" && passo.indice > 0) navegar(passo.indice - 1);
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [passo.indice, total, navegar]);

  const passaDeSetor = proxima && proxima.no.setor.id !== no.setor.id ? proxima.no.setor : null;
  const primeira = passo.indice === 0;
  const posicao = mostrarPosicao ? `${passo.indice + 1} de ${total}${outroCaminho ? " neste caminho" : ""}` : "";
  // Na abertura quem fala é o próprio painel (o título); a cada troca de etapa, esta região.
  const anuncio = direcao ? `Etapa ${passo.numeracao}${posicao && `, ${posicao}`}: ${no.titulo}. ${no.setor.nome}.` : "";

  return (
    <>
      <div className="gaveta-fundo" onClick={aoFechar} />
      <aside
        ref={ref}
        className="gaveta"
        style={estiloSetor(no.setor.cor)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
      >
        <p className="sr-only" aria-live="polite">
          {anuncio}
        </p>
        <div className="det-cabeca">
          <div className="det-topo">
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} aria-label="Fechar" data-fechar>
              <Icone nome="fechar" />
            </button>
          </div>
          {/* A key nova a cada etapa refaz a entrada; no corpo, também volta a rolagem ao topo. */}
          <div key={passo.numeracao} className="det-troca" data-direcao={direcao}>
            <h2 id={idTitulo}>{no.titulo}</h2>
            <div className="det-linha">
              <ChipSetor setor={no.setor} />
              <span className="rotulo">
                Etapa {passo.numeracao}
                {posicao && ` · ${posicao}`}
              </span>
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
              <div className="det-contexto">
                <CaminhoSub passo={passo} />
              </div>
            )}
          </div>
        </div>
        <div key={passo.numeracao} className="det-corpo det-troca" data-direcao={direcao}>
          <DetalheEtapa passo={passo} hrefVincular={hrefVincular} />
        </div>
        {passaDeSetor && (
          <div
            className="det-passagem"
            style={{ ...estiloSetor(passaDeSetor.cor), ["--c-de" as string]: no.setor.cor }}
          >
            <span className="fluxo-passagem-marca" aria-hidden />
            <span>
              A próxima etapa é do setor <b>{passaDeSetor.nome}</b>
            </span>
          </div>
        )}
        <div className="det-pe">
          {hrefExecutar && (
            <div className="det-executar">
              <Link href={hrefExecutar} className="btn btn-fantasma btn-sm">
                <Icone nome="executar" tamanho={16} /> Executar a partir desta etapa
              </Link>
            </div>
          )}
          {/* aria-disabled, e não disabled: na primeira e na última etapa o botão que acabou de ser
              usado continua com o foco, em vez de o foco cair no BODY. */}
          <button
            type="button"
            className="btn btn-secundario btn-sm det-anterior"
            aria-disabled={primeira || undefined}
            onClick={() => !primeira && navegar(passo.indice - 1)}
          >
            <Icone nome="seta-esquerda" tamanho={16} /> <span className="det-anterior-texto">Anterior</span>
          </button>
          <button
            type="button"
            className="btn btn-primario btn-sm det-proxima"
            aria-disabled={!proxima || undefined}
            onClick={() => proxima && navegar(passo.indice + 1)}
            title={proxima ? `Próxima: ${proxima.numeracao} ${proxima.no.titulo}` : undefined}
          >
            <span className="det-proxima-texto">
              {proxima ? `Próxima: ${proxima.numeracao} ${proxima.no.titulo}` : "Próxima etapa"}
            </span>
            <Icone nome="seta-direita" tamanho={16} />
          </button>
        </div>
      </aside>
    </>
  );
}
