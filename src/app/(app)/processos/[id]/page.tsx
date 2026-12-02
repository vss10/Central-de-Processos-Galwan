import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario, getUsuarioAtual } from "@/lib/auth";
import { db } from "@/lib/db";
import { estiloSetor } from "@/lib/cores";
import { data, dataHora, mesAno, plural, relativo } from "@/lib/formatos";
import { prazoDaRevisao, situacaoDaRevisao, textoDoPrazo, vencimentoDaRevisao } from "@/lib/revisoes";
import { pedidoAberto } from "@/lib/pedidos";
import { filtroAplicacoesConhecidas, podeEditar, podeSaberQueExiste } from "@/lib/permissoes";
import { carregarProcesso, listarOndeEUsado, listarSetores } from "@/lib/processos";
import { achatar, todasAsEtapas } from "@/lib/arvore";
import { Icone } from "@/components/Icone";
import { Avatar, ChipSetor, Markdown, SeloAcesso, Vazio } from "@/components/basicos";
import { ListaAnexos } from "@/components/ListaAnexos";
import {
  AbasProcesso,
  AvisoRegistrada,
  BotaoComoLer,
  BotaoExecutar,
  ControlesVisao,
  PercursoDoProcesso,
  ProcessoInterativo,
  ResumoPercurso,
  VisoesProcesso,
} from "@/components/processo/VisoesProcesso";
import { PainelAcesso } from "@/components/processo/PainelAcesso";
import { EtiquetaAplicacao } from "@/components/processo/EtiquetaAplicacao";
import { PedirAcesso } from "@/components/processo/PedirAcesso";
import { EditarTituloResumo } from "@/components/processo/EditarTituloResumo";
import { ConfirmarRevisao, PrazoRevisao } from "@/components/processo/RevisaoDoProcesso";
import { ajusteDoEvento, avisoJaPedido, avisoRestrito, ferramentasAlemDasAplicacoes } from "@/lib/texto";
import type { AnexoView, Visibilidade } from "@/lib/tipos";

type Aba = "fluxo" | "documentacao" | "historico" | "uso" | "acesso";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [u, p] = await Promise.all([
    getUsuarioAtual(),
    db.processo.findUnique({
      where: { id },
      select: { codigo: true, setorId: true, visibilidade: true, compartilhamentos: { select: { setorId: true } } },
    }),
  ]);
  // O título da aba não pode confirmar o código de um processo oculto.
  return { title: p && u && podeSaberQueExiste(u, p) ? p.codigo : "Processo" };
}

export default async function PaginaProcesso({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; v?: string; registrada?: string }>;
}) {
  const u = await exigirUsuario();
  const { id } = await params;
  const sp = await searchParams;
  const numero = sp.v && /^\d+$/.test(sp.v) ? Number(sp.v) : undefined;
  const dados = await carregarProcesso(u, id, numero);
  if (!dados) notFound();

  if (dados.proibido) {
    const bloqueado = dados.processo;
    const aberto = await pedidoAberto(u, bloqueado.id);
    const jaPedido = aberto
      ? avisoJaPedido(aberto.solicitante.id === u.id ? null : aberto.solicitante.nome, u.setor.nome, dataHora(aberto.criadoEm), bloqueado.setor.nome)
      : null;
    return (
      <div className="coluna-estreita">
        <div className="trilha">
          <Link href="/processos">Processos</Link>
          <Icone nome="chevron-direita" tamanho={12} />
          <Link href={`/setores/${bloqueado.setor.slug}`}>{bloqueado.setor.nome}</Link>
          <Icone nome="chevron-direita" tamanho={12} />
          <span>{bloqueado.codigo}</span>
        </div>
        <h1 className="titulo-pagina">{bloqueado.titulo}</h1>
        <span className="marcador" />
        {bloqueado.resumo && <p className="proc-resumo">{bloqueado.resumo}</p>}
        <div className="aviso aviso-bloqueado">
          <Icone nome="cadeado" tamanho={16} />
          <span>{avisoRestrito(bloqueado.setor.nome)}</span>
        </div>
        <PedirAcesso processoId={bloqueado.id} jaPedido={jaPedido} />
      </div>
    );
  }

  const { processo: p, versao, etapas, anexosGerais, aplicacoesDoProcesso, ultimaRevisao } = dados;
  const editavel = podeEditar(u, p);
  const vendoAntiga = versao.numero !== p.versaoAtual;
  // Revisão periódica: arquivados e exemplos não pedem; só quem edita revisa, na versão vigente.
  const pedeRevisao = !p.arquivado && !p.exemplo;
  const situacao = situacaoDaRevisao(p.revisadoEm, p.revisarACadaMeses);
  const vence = vencimentoDaRevisao(p.revisadoEm, p.revisarACadaMeses);
  const revisa = editavel && pedeRevisao && !vendoAntiga;
  const avisoRevisao = revisa && vence && (situacao === "VENCIDA" || situacao === "VENCE_LOGO");
  const usos = await listarOndeEUsado(u, p.id);
  // Sem aplicação que a pessoa possa vincular, o editor nem mostra o campo: o painel não oferece.
  const podeVincular =
    editavel && !p.arquivado && !vendoAntiga && (await db.aplicacao.count({ where: filtroAplicacoesConhecidas(u) })) > 0;
  const abasValidas: Aba[] = ["fluxo", "documentacao", "historico", "uso", ...(editavel ? (["acesso"] as Aba[]) : [])];
  const aba: Aba = abasValidas.includes(sp.aba as Aba) ? (sp.aba as Aba) : "fluxo";
  const qs = (a: Aba) => `?aba=${a}${vendoAntiga ? `&v=${versao.numero}` : ""}`;
  // Só confirma a versão que acabou de virar a vigente; um endereço antigo não repete o aviso.
  const registrada = Number(sp.registrada) === p.versaoAtual ? p.versaoAtual : undefined;
  // Título e resumo mudados sem nova versão: cada ajuste aparece na versão que estava vigente.
  const ajustes =
    aba === "historico"
      ? (
          await db.evento.findMany({
            where: { processoId: p.id, tipo: { in: ["RENOMEOU", "RESUMO"] } },
            orderBy: { criadoEm: "asc" },
            select: { id: true, tipo: true, descricao: true, criadoEm: true, usuario: { select: { nome: true } } },
          })
        ).flatMap((e) => {
          const a = ajusteDoEvento(e.tipo, e.descricao);
          return a ? [{ id: e.id, ...a, criadoEm: e.criadoEm, quem: e.usuario.nome }] : [];
        })
      : [];
  const inicioDa = new Map(p.versoes.map((v) => [v.numero, v.criadoEm]));
  const ajustesDaVersao = (numero: number) => {
    const inicio = inicioDa.get(numero);
    const fim = inicioDa.get(numero + 1);
    return ajustes.filter((a) => inicio && a.criadoEm >= inicio && (!fim || a.criadoEm < fim));
  };

  const passos = achatar(etapas);
  const aplicacoes = [...new Map(passos.flatMap((x) => x.no.aplicacoes).map((a) => [a.id, a])).values()];
  const ferramentas = [...new Set(passos.flatMap((x) => ferramentasAlemDasAplicacoes(x.no.ferramentas, x.no.aplicacoes)))];
  // Anexos de todos os caminhos, não só do que está no percurso; cada um com a etapa de onde vem.
  const comAnexos = todasAsEtapas(etapas).filter((x) => x.no.anexos.length > 0);
  const anexosEtapas: AnexoView[] = comAnexos.flatMap((x) => x.no.anexos);
  const origemAnexos = Object.fromEntries(
    comAnexos.flatMap((x) => x.no.anexos.map((a) => [a.id, `Etapa ${x.numeracao} · ${x.no.titulo}`])),
  );
  const tags = p.tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <ProcessoInterativo
      etapas={etapas}
      aba={aba}
      hrefEtapas={qs("fluxo")}
      hrefExecutar={vendoAntiga ? undefined : `/executar/${p.id}`}
      hrefVincular={podeVincular ? `/processos/${p.id}/editar` : undefined}
    >
      <div className="trilha">
        <Link href="/processos">Processos</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <Link href={`/setores/${p.setor.slug}`}>{p.setor.nome}</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <span>{p.codigo}</span>
      </div>

      <AvisoRegistrada processoId={p.id} numero={registrada} />

      <section className="proc-cabeca com-faixa">
        <div className="proc-topo">
          <div className="proc-titulo">
            <div className="proc-selos">
              <span className="codigo">{p.codigo}</span>
              <ChipSetor setor={p.setor} link />
              <SeloAcesso
                visibilidade={p.visibilidade}
                compartilhado={p.compartilhamentos.length}
                nomes={p.compartilhamentos.map((c) => c.setor.nome)}
              />
              {p.exemplo && <span className="selo exemplo">Exemplo</span>}
              {p.arquivado && <span className="selo arquivado">Arquivado</span>}
            </div>
            <div className="proc-titulo-linha">
              <h1>{versao.titulo}</h1>
              {editavel && !p.arquivado && !vendoAntiga && (
                <EditarTituloResumo processoId={p.id} titulo={versao.titulo} resumo={versao.resumo} />
              )}
            </div>
            {versao.resumo && <p className="proc-resumo">{versao.resumo}</p>}
            {aplicacoesDoProcesso.length > 0 && (
              <div className="proc-aplicacoes">
                <span className="proc-aplicacoes-rotulo">
                  {aplicacoesDoProcesso.length === 1 ? "Aplicação do processo" : "Aplicações do processo"}
                </span>
                {aplicacoesDoProcesso.map((a) => (
                  <EtiquetaAplicacao key={a.id} a={a} />
                ))}
              </div>
            )}
          </div>
          <div className="proc-lado">
            <div className="grupo-botoes proc-acoes">
              {!vendoAntiga && etapas.length > 0 && <BotaoExecutar processoId={p.id} versao={versao.numero} />}
              {editavel && !p.arquivado && (
                <Link href={`/processos/${p.id}/editar`} className="btn btn-secundario">
                  <Icone nome="editar" tamanho={16} /> Registrar nova versão
                </Link>
              )}
            </div>
            {aba === "fluxo" && <BotaoComoLer onde="cabecalho" />}
          </div>
        </div>
        <div className="proc-meta">
          <span>
            <Avatar nome={p.responsavel.nome} pequeno /> Responsável: <b>{p.responsavel.nome}</b>
            {!p.responsavel.ativo && " (inativo)"}
          </span>
          <span>
            v{versao.numero} {vendoAntiga ? "do histórico" : "vigente"}, registrada {relativo(versao.criadoEm)}
          </span>
          {pedeRevisao && <span>Revisado em {mesAno(p.revisadoEm)}</span>}
          <ResumoPercurso />
        </div>
        <PercursoDoProcesso />
      </section>

      {avisoRevisao && (
        <div className="aviso aviso-revisao" data-situacao={situacao} role="status">
          <Icone nome="relogio" tamanho={16} />
          <span>
            A revisão deste processo {prazoDaRevisao(vence)}
            {situacao === "VENCIDA" ? ` (${data(vence)})` : ""}. Confira se ele continua sendo feito assim.
          </span>
          <span className="grupo-botoes">
            <ConfirmarRevisao processoId={p.id} primario />
            <Link href={`/processos/${p.id}/editar`} className="btn btn-fantasma btn-sm">
              Registrar nova versão
            </Link>
          </span>
        </div>
      )}

      {vendoAntiga && (
        <div className="banner-versao">
          <span>
            <Icone nome="historico" tamanho={16} /> Você está vendo a <b>versão {versao.numero}</b>, de{" "}
            {data(versao.criadoEm)} — é como o processo era feito antes. A versão vigente é a {p.versaoAtual}.
          </span>
          <span className="grupo-botoes">
            <Link className="btn btn-secundario btn-sm" href={`/processos/${p.id}/comparar?de=${versao.numero}&para=${p.versaoAtual}`}>
              <Icone nome="comparar" tamanho={16} /> Comparar com a vigente
            </Link>
            <Link className="btn btn-primario btn-sm" href={`/processos/${p.id}`}>
              Ver versão vigente
            </Link>
          </span>
        </div>
      )}

      <div className="abas-linha">
        <AbasProcesso atual={aba}>
          <Link className="aba" href={qs("fluxo")} aria-current={aba === "fluxo" ? "page" : undefined}>
            <Icone nome="fluxo" tamanho={16} /> Etapas
          </Link>
          <Link className="aba" href={qs("documentacao")} aria-current={aba === "documentacao" ? "page" : undefined}>
            <Icone nome="documento" tamanho={16} /> <span className="aba-longo">Contexto e anexos</span>
            <span className="aba-curto">Contexto</span>
            {anexosGerais.length + anexosEtapas.length > 0 && (
              <span className="contagem">{anexosGerais.length + anexosEtapas.length}</span>
            )}
          </Link>
          <Link className="aba" href={qs("historico")} aria-current={aba === "historico" ? "page" : undefined}>
            <Icone nome="historico" tamanho={16} /> Histórico <span className="contagem">{p.versoes.length}</span>
          </Link>
          <Link className="aba" href={qs("uso")} aria-current={aba === "uso" ? "page" : undefined}>
            <Icone nome="subprocesso" tamanho={16} /> <span className="aba-longo">Onde é usado</span>
            <span className="aba-curto">Uso</span>
            {usos.length > 0 && <span className="contagem">{usos.length}</span>}
          </Link>
          {editavel && (
            <Link className="aba" href={qs("acesso")} aria-current={aba === "acesso" ? "page" : undefined}>
              <Icone nome="cadeado" tamanho={16} /> Acesso
            </Link>
          )}
        </AbasProcesso>
        {aba === "fluxo" && <ControlesVisao />}
      </div>

      {aba === "fluxo" && <VisoesProcesso />}

      {aba === "documentacao" && (
        <div className="grade grade-documentacao">
          <div className="pilha">
            <div className="cartao cartao-corpo pilha">
              {[
                ["Objetivo", versao.objetivo],
                ["Quando começa", versao.gatilho],
                ["O que entrega", versao.resultado],
              ].map(([rotulo, texto]) =>
                texto ? (
                  <div key={rotulo}>
                    <h3 className="rotulo rotulo-campo">{rotulo}</h3>
                    <Markdown texto={texto} />
                  </div>
                ) : null,
              )}
              {!versao.objetivo && !versao.gatilho && !versao.resultado && (
                <p className="suave">Objetivo, quando começa e o que entrega ainda não foram descritos.</p>
              )}
              {tags.length > 0 && (
                <div>
                  <h3 className="rotulo">Palavras-chave</h3>
                  <div className="proc-tags">
                    {tags.map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="cartao cartao-corpo">
              <h3 className="rotulo rotulo-secao">Instruções gerais</h3>
              {versao.instrucoes ? <Markdown texto={versao.instrucoes} /> : <p className="suave">Sem instruções gerais.</p>}
            </div>
          </div>
          <div className="pilha">
            {pedeRevisao && (
              <div className="cartao cartao-corpo cartao-revisao" id="revisao">
                <h3 className="rotulo rotulo-secao">Revisão</h3>
                <p>
                  Revisado em <b>{data(p.revisadoEm)}</b>
                  {ultimaRevisao &&
                    (ultimaRevisao.semVersao
                      ? `, por ${ultimaRevisao.quem}, que confirmou que continua igual.`
                      : `, por ${ultimaRevisao.quem}, com o registro de uma versão.`)}
                </p>
                <p className="suave">
                  {vence ? (
                    <>
                      Próxima revisão em {data(vence)} ({textoDoPrazo(p.revisarACadaMeses)}).
                    </>
                  ) : (
                    "Sem revisão periódica."
                  )}
                </p>
                {revisa && (
                  <div className="pilha compacta revisao-acoes">
                    <PrazoRevisao processoId={p.id} meses={p.revisarACadaMeses} />
                    <div className="grupo-botoes">
                      <ConfirmarRevisao processoId={p.id} />
                    </div>
                    <p className="campo-ajuda">Registrar uma nova versão também conta como revisão.</p>
                  </div>
                )}
              </div>
            )}
            {(aplicacoesDoProcesso.length > 0 || podeVincular) && (
              <div className="cartao cartao-corpo">
                <h3 className="rotulo rotulo-secao">Aplicações do processo</h3>
                {aplicacoesDoProcesso.length > 0 ? (
                  <div className="grupo-botoes">
                    {aplicacoesDoProcesso.map((a) => (
                      <EtiquetaAplicacao key={a.id} a={a} />
                    ))}
                  </div>
                ) : (
                  <p className="suave">Nenhuma aplicação ligada ao processo inteiro.</p>
                )}
                {podeVincular && (
                  <p className="proc-vincular">
                    <Link href={`/processos/${p.id}/editar?campo=aplicacoes`} className="btn btn-fantasma btn-sm">
                      <Icone nome={aplicacoesDoProcesso.length ? "editar" : "mais"} tamanho={16} />
                      {aplicacoesDoProcesso.length ? "Alterar aplicações" : "Vincular aplicação"}
                    </Link>
                    <span className="campo-ajuda">Para quando o processo é feito quase todo dentro de uma aplicação. Entra na próxima versão.</span>
                  </p>
                )}
              </div>
            )}
            {/* Uma lista só: cada anexo aparece uma vez, no grupo de onde vem (as skills do Claude
                têm o tipo escrito no próprio item). */}
            <div className="cartao cartao-corpo">
              <h3 className="rotulo rotulo-secao">Anexos</h3>
              {anexosGerais.length + anexosEtapas.length === 0 ? (
                <p className="suave">Nenhum anexo neste processo.</p>
              ) : (
                <>
                  {anexosGerais.length > 0 && (
                    <section className="anexos-grupo">
                      <h4>Para o processo inteiro</h4>
                      <ListaAnexos anexos={anexosGerais} />
                    </section>
                  )}
                  {anexosEtapas.length > 0 && (
                    <section className="anexos-grupo">
                      <h4>Por etapa</h4>
                      <ListaAnexos anexos={anexosEtapas} origem={origemAnexos} />
                    </section>
                  )}
                </>
              )}
            </div>
            {(aplicacoes.length > 0 || ferramentas.length > 0) && (
              <div className="cartao cartao-corpo">
                <h3 className="rotulo rotulo-secao">Ferramentas citadas nas etapas</h3>
                <div className="grupo-botoes">
                  {aplicacoes.map((a) => (
                    <EtiquetaAplicacao key={a.id} a={a} />
                  ))}
                  {ferramentas.map((f) => (
                    <span key={f} className="ferramenta">
                      <Icone nome={/claude|skill/i.test(f) ? "skill" : "ferramenta"} tamanho={13} /> {f}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {aba === "historico" && (
        <div className="coluna-leitura">
          <p className="apoio historico-apoio">
            Cada versão registra como o processo passou a ser feito e o que mudou em relação à anterior. As versões
            antigas continuam disponíveis para consulta.
          </p>
          <ol className="linha-tempo">
            {p.versoes.map((ver) => (
              <li
                key={ver.id}
                className="lt-item"
                data-atual={ver.numero === p.versaoAtual}
                data-vendo={ver.numero === versao.numero}
              >
                <div className="lt-marca">v{ver.numero}</div>
                <div className="lt-conteudo">
                  <div className="lt-topo">
                    <div>
                      <strong>Versão {ver.numero}</strong>
                      {ver.numero === p.versaoAtual && (
                        <span className="selo vigente lt-vigente">
                          Vigente
                        </span>
                      )}
                      <div className="suave">
                        {dataHora(ver.criadoEm)} · {ver.autor.nome} · {plural(ver._count.etapas, "etapa", "etapas")}
                      </div>
                    </div>
                    <div className="grupo-botoes">
                      {ver.numero !== versao.numero && (
                        <Link className="btn btn-fantasma btn-sm" href={`/processos/${p.id}?v=${ver.numero}`}>
                          <Icone nome="olho" tamanho={16} /> Ver
                        </Link>
                      )}
                      {ver.numero > 1 && (
                        <Link
                          className="btn btn-secundario btn-sm"
                          href={`/processos/${p.id}/comparar?de=${ver.numero - 1}&para=${ver.numero}`}
                        >
                          <Icone nome="comparar" tamanho={16} /> O que mudou
                        </Link>
                      )}
                    </div>
                  </div>
                  <p className="lt-mudanca">{ver.mudancas}</p>
                  {ajustesDaVersao(ver.numero).length > 0 && (
                    <ul className="lt-ajustes">
                      {ajustesDaVersao(ver.numero).map((a) => (
                        <li key={a.id}>
                          <b>{a.campo === "titulo" ? "Título alterado" : "Resumo alterado"}</b> sem nova versão, em{" "}
                          {dataHora(a.criadoEm)}, por {a.quem}.{" "}
                          {a.antes ? (
                            <span className="suave">
                              {a.campo === "titulo" ? "Antes se chamava" : "Antes era"} “{a.antes}”
                              {/[.!?…]$/.test(a.antes) ? "" : "."}
                            </span>
                          ) : (
                            <span className="suave">Antes não havia resumo.</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {aba === "uso" &&
        (usos.length ? (
          <div className="pilha coluna-leitura">
            <p className="apoio">
              Processos que encaixam <b>{p.titulo}</b> como subprocesso. Mudanças aqui aparecem automaticamente neles.
            </p>
            {usos.map((x) =>
              x.restrito ? (
                <div key={x.id} className="escolha" style={estiloSetor(x.setor.cor)}>
                  <span className="suave">
                    <Icone nome="cadeado" tamanho={14} /> Um processo do setor {x.setor.nome} (acesso restrito)
                  </span>
                </div>
              ) : (
                <Link key={x.id} href={`/processos/${x.id}`} className="escolha" style={estiloSetor(x.setor.cor)}>
                  <span className="grupo-botoes escolha-topo">
                    <ChipSetor setor={x.setor} />
                    <span className="codigo">{x.codigo}</span>
                    {x.arquivado && <span className="selo arquivado">Arquivado</span>}
                  </span>
                  <strong>{x.titulo}</strong>
                </Link>
              ),
            )}
          </div>
        ) : (
          <Vazio titulo="Ainda não é usado em outro processo.">
            <p>Quando alguém encaixar este processo como subprocesso de outro, ele aparece aqui.</p>
          </Vazio>
        ))}

      {aba === "acesso" && editavel && (
        <PainelAcesso
          processo={{
            id: p.id,
            titulo: p.titulo,
            visibilidade: p.visibilidade as Visibilidade,
            arquivado: p.arquivado,
            setorId: p.setorId,
            setorNome: p.setor.nome,
            responsavelId: p.responsavel.id,
            responsavelNome: p.responsavel.ativo ? p.responsavel.nome : `${p.responsavel.nome} (inativo)`,
            compartilhadoCom: p.compartilhamentos.map((c) => c.setorId),
          }}
          setores={await listarSetores()}
          pessoas={(
            await db.usuario.findMany({
              where: { ativo: true, ...(u.papel === "ADMIN" ? {} : { setorId: p.setorId }) },
              select: { id: true, nome: true, setor: { select: { nome: true } } },
              orderBy: { nome: "asc" },
            })
          ).map((x) => ({ id: x.id, nome: x.nome, setor: x.setor.nome }))}
          usadoEm={usos.length}
        />
      )}
    </ProcessoInterativo>
  );
}
