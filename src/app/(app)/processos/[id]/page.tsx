import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { estiloSetor } from "@/lib/cores";
import { data, dataHora, relativo } from "@/lib/formatos";
import { podeEditar } from "@/lib/permissoes";
import { carregarProcesso, listarOndeEUsado, listarSetores } from "@/lib/processos";
import { achatar } from "@/lib/arvore";
import { Icone } from "@/components/Icone";
import { Avatar, ChipSetor, Markdown, SeloAcesso, Vazio } from "@/components/basicos";
import { ListaAnexos } from "@/components/ListaAnexos";
import { VisoesProcesso } from "@/components/processo/VisoesProcesso";
import { PainelAcesso } from "@/components/processo/PainelAcesso";
import { listaFerramentas } from "@/lib/texto";
import type { AnexoView } from "@/lib/tipos";

type Aba = "fluxo" | "documentacao" | "historico" | "uso" | "acesso";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await db.processo.findUnique({ where: { id }, select: { codigo: true } });
  return { title: p?.codigo ?? "Processo" };
}

export default async function PaginaProcesso({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string; v?: string }>;
}) {
  const u = await exigirUsuario();
  const { id } = await params;
  const sp = await searchParams;
  const numero = sp.v && /^\d+$/.test(sp.v) ? Number(sp.v) : undefined;
  const dados = await carregarProcesso(u, id, numero);
  if (!dados) notFound();

  if (dados.proibido) {
    return (
      <div style={{ maxWidth: 640 }}>
        <div className="trilha">
          <Link href="/processos">Processos</Link>
        </div>
        <h1 className="titulo-pagina">{dados.processo.titulo}</h1>
        <span className="marcador" />
        <div className="aviso" style={{ marginTop: 24 }}>
          <Icone nome="cadeado" />
          <span>
            Este processo pertence ao setor <b>{dados.processo.setor.nome}</b> e não está compartilhado com o seu setor.
            Se você precisa dele, peça ao responsável ou a um administrador para compartilhá-lo.
          </span>
        </div>
      </div>
    );
  }

  const { processo: p, versao, etapas, anexosGerais } = dados;
  const editavel = podeEditar(u, p);
  const vendoAntiga = versao.numero !== p.versaoAtual;
  const usos = await listarOndeEUsado(u, p.id);
  const abasValidas: Aba[] = ["fluxo", "documentacao", "historico", "uso", ...(editavel ? (["acesso"] as Aba[]) : [])];
  const aba: Aba = abasValidas.includes(sp.aba as Aba) ? (sp.aba as Aba) : "fluxo";
  const qs = (a: Aba) => `?aba=${a}${vendoAntiga ? `&v=${versao.numero}` : ""}`;

  const passos = achatar(etapas);
  const ferramentas = [...new Set(passos.flatMap((x) => listaFerramentas(x.no.ferramentas)))];
  const anexosEtapas: AnexoView[] = passos.flatMap((x) => x.no.anexos);
  const skills = [...anexosGerais, ...anexosEtapas].filter((a) => a.tipo === "SKILL");

  return (
    <>
      <div className="trilha">
        <Link href="/processos">Processos</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <Link href={`/setores/${p.setor.slug}`}>{p.setor.nome}</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <span>{p.codigo}</span>
      </div>

      <section className="proc-cabeca" style={estiloSetor(p.setor.cor)}>
        <div className="proc-topo">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="grupo-botoes" style={{ gap: 8 }}>
              <ChipSetor setor={p.setor} link />
              <span className="codigo">{p.codigo}</span>
              <SeloAcesso visibilidade={p.visibilidade} compartilhado={p.compartilhamentos.length} />
              {p.exemplo && <span className="selo exemplo">Exemplo</span>}
              {p.arquivado && <span className="selo arquivado">Arquivado</span>}
            </div>
            <h1>{versao.titulo}</h1>
            {versao.resumo && (
              <p className="apoio" style={{ marginTop: 8, maxWidth: 820, fontSize: 16 }}>
                {versao.resumo}
              </p>
            )}
          </div>
          <div className="grupo-botoes">
            {!vendoAntiga && etapas.length > 0 && (
              <Link href={`/executar/${p.id}`} className="btn btn-primario">
                <Icone nome="executar" tamanho={16} /> Executar passo a passo
              </Link>
            )}
            {editavel && !p.arquivado && (
              <Link href={`/processos/${p.id}/editar`} className="btn btn-secundario">
                <Icone nome="editar" tamanho={16} /> Registrar nova versão
              </Link>
            )}
          </div>
        </div>
        <div className="proc-meta">
          <span>
            <Avatar nome={p.responsavel.nome} pequeno /> Responsável: <b>{p.responsavel.nome}</b>
            {!p.responsavel.ativo && " (inativo)"}
          </span>
          <span>
            <span className="selo versao">v{versao.numero}</span>
            {vendoAntiga ? "versão do histórico" : "vigente"} · registrada {relativo(versao.criadoEm)} por{" "}
            {versao.autor.nome}
          </span>
          {p.tags && (
            <span>
              {p.tags
                .split(",")
                .filter(Boolean)
                .map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
            </span>
          )}
        </div>
      </section>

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

      <nav className="abas" aria-label="Seções do processo">
        <Link className="aba" href={qs("fluxo")} aria-current={aba === "fluxo" ? "page" : undefined}>
          <Icone nome="fluxo" tamanho={16} /> Passo a passo
        </Link>
        <Link className="aba" href={qs("documentacao")} aria-current={aba === "documentacao" ? "page" : undefined}>
          <Icone nome="documento" tamanho={16} /> Documentação e anexos
          {anexosGerais.length + anexosEtapas.length > 0 && (
            <span className="contagem">{anexosGerais.length + anexosEtapas.length}</span>
          )}
        </Link>
        <Link className="aba" href={qs("historico")} aria-current={aba === "historico" ? "page" : undefined}>
          <Icone nome="historico" tamanho={16} /> Histórico <span className="contagem">{p.versoes.length}</span>
        </Link>
        <Link className="aba" href={qs("uso")} aria-current={aba === "uso" ? "page" : undefined}>
          <Icone nome="subprocesso" tamanho={16} /> Onde é usado
          {usos.length > 0 && <span className="contagem">{usos.length}</span>}
        </Link>
        {editavel && (
          <Link className="aba" href={qs("acesso")} aria-current={aba === "acesso" ? "page" : undefined}>
            <Icone nome="cadeado" tamanho={16} /> Acesso e responsável
          </Link>
        )}
      </nav>

      {aba === "fluxo" && <VisoesProcesso etapas={etapas} />}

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
                    <h3 className="rotulo" style={{ marginBottom: 6 }}>
                      {rotulo}
                    </h3>
                    <Markdown texto={texto} />
                  </div>
                ) : null,
              )}
              {!versao.objetivo && !versao.gatilho && !versao.resultado && (
                <p className="suave">Objetivo, gatilho e entrega ainda não foram descritos.</p>
              )}
            </div>
            <div className="cartao cartao-corpo">
              <h3 className="rotulo" style={{ marginBottom: 10 }}>
                Instruções gerais
              </h3>
              {versao.instrucoes ? <Markdown texto={versao.instrucoes} /> : <p className="suave">Sem instruções gerais.</p>}
            </div>
          </div>
          <div className="pilha">
            <div className="cartao cartao-corpo">
              <h3 className="rotulo" style={{ marginBottom: 10 }}>
                Anexos do processo
              </h3>
              <ListaAnexos anexos={anexosGerais} vazio="Nenhum anexo geral." />
            </div>
            {skills.length > 0 && (
              <div className="cartao cartao-corpo">
                <h3 className="rotulo" style={{ marginBottom: 10 }}>
                  Skills do Claude usadas no processo
                </h3>
                <ListaAnexos anexos={skills} />
              </div>
            )}
            {anexosEtapas.length > 0 && (
              <div className="cartao cartao-corpo">
                <h3 className="rotulo" style={{ marginBottom: 10 }}>
                  Anexos das etapas
                </h3>
                <ListaAnexos anexos={anexosEtapas} />
              </div>
            )}
            {ferramentas.length > 0 && (
              <div className="cartao cartao-corpo">
                <h3 className="rotulo" style={{ marginBottom: 10 }}>
                  Ferramentas citadas nas etapas
                </h3>
                <div className="grupo-botoes">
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
        <div style={{ maxWidth: 860 }}>
          <p className="apoio" style={{ marginBottom: 20 }}>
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
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <div>
                      <strong>Versão {ver.numero}</strong>
                      {ver.numero === p.versaoAtual && (
                        <span className="selo publico" style={{ marginLeft: 8 }}>
                          Vigente
                        </span>
                      )}
                      <div className="suave">
                        {dataHora(ver.criadoEm)} · {ver.autor.nome} · {ver._count.etapas} etapas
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
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      {aba === "uso" &&
        (usos.length ? (
          <div className="pilha" style={{ maxWidth: 860 }}>
            <p className="apoio">
              Processos que encaixam <b>{p.titulo}</b> como uma das etapas. Mudanças aqui aparecem automaticamente neles.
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
                  <span className="grupo-botoes" style={{ gap: 8 }}>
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
            <p>Quando alguém encaixar este processo como etapa de outro, ele aparece aqui.</p>
          </Vazio>
        ))}

      {aba === "acesso" && editavel && (
        <PainelAcesso
          processo={{
            id: p.id,
            titulo: p.titulo,
            visibilidade: p.visibilidade as "SETOR" | "PUBLICO",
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
    </>
  );
}
