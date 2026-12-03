import Link from "next/link";
import { assistenteConfigurado } from "@/lib/assistente/instrucoes";
import { exigirUsuario } from "@/lib/auth";
import { listarAplicacoes } from "@/lib/aplicacoes";
import { db } from "@/lib/db";
import { plural, relativo } from "@/lib/formatos";
import { desenharMapa, ligacoesDoMapa, nosDoMapa, ramosDoMapa, resumoDoSetor } from "@/lib/mapa";
import { filtroVisiveis } from "@/lib/permissoes";
import { listarProcessos, listarSetores } from "@/lib/processos";
import { fraseDoEvento } from "@/lib/texto";
import { Icone } from "@/components/Icone";
import { AbrirAssistente, Assistente } from "@/components/assistente/Assistente";
import { Avatar, CartaoProcesso, Vazio } from "@/components/basicos";
import { ContinuarExecucao } from "@/components/ContinuarExecucao";
import { PrimeirosPassos } from "@/components/PrimeirosPassos";
import { ListaSetores } from "@/components/mapa/ListaSetores";
import { MapaRadial, type NoDoMapa } from "@/components/mapa/MapaRadial";

export default async function Inicio({ searchParams }: { searchParams: Promise<{ visao?: string }> }) {
  const u = await exigirUsuario();
  const visao = (await searchParams).visao === "lista" ? "lista" : "mapa";
  const [conhecidos, setores, aplicacoes, eventos] = await Promise.all([
    listarProcessos(u, { arquivado: false }, { comRestritos: true }),
    listarSetores(),
    listarAplicacoes(u),
    db.evento.findMany({
      where: { processoId: { not: null }, processo: filtroVisiveis(u) },
      include: {
        usuario: { select: { nome: true } },
        processo: { select: { id: true, titulo: true, codigo: true, setor: { select: { cor: true } } } },
      },
      orderBy: { criadoEm: "desc" },
      take: 12,
    }),
  ]);
  const processos = conhecidos.filter((p) => !p.restrito);

  const meus = processos.filter((p) => p.responsavel.id === u.id);
  const multissetoriais = processos.filter((p) => p.numeros.setores.length > 1);
  const exemplo = multissetoriais.find((p) => p.exemplo) ?? multissetoriais[0];

  const nos = nosDoMapa(setores, conhecidos, aplicacoes, u.setorId);
  const ligacoes = ligacoesDoMapa(conhecidos);
  const ramos = ramosDoMapa(conhecidos);
  const desenho = desenharMapa(setores.map((s) => s.id), ligacoes, {
    largura: 1000,
    altura: 600,
    raioX: 400,
    raioY: 232,
    // A caixa Galwan tem três linhas: o nome, os números e o convite do assistente.
    caixaCentro: { x: 130, y: 72 },
    caixaNo: { x: 225, y: 88 },
    ramos,
  });
  const exemploDeCodigo = (ligacoes[0] ?? ramos[0])?.processos[0]?.codigo;
  const noMapa = new Map<string, NoDoMapa>(nos.map((n) => [n.setor.id, { setor: n.setor, resumo: resumoDoSetor(n), meu: n.meu }]));
  // Na lista, o setor da pessoa vem primeiro (e aberto); os outros, na ordem do menu.
  const grupos = [...nos]
    .sort((a, b) => Number(b.meu) - Number(a.meu))
    .map((no) => ({
      no,
      processos: conhecidos.filter((p) => p.setor.id === no.setor.id),
      passam: processos.filter((p) => p.setor.id !== no.setor.id && p.numeros.setores.some((s) => s.id === no.setor.id)),
      aplicacoes: aplicacoes.filter((a) => a.usadaPor.some((s) => s.id === no.setor.id)),
      mantidas: aplicacoes.filter((a) => a.mantidaPor.id === no.setor.id && !a.usadaPor.some((s) => s.id === no.setor.id)),
    }));

  return (
    <>
      <ContinuarExecucao processos={processos.map((p) => ({ id: p.id, codigo: p.codigo, titulo: p.titulo, versao: p.versao }))} />

      <Assistente
        configurado={assistenteConfigurado()}
        admin={u.papel === "ADMIN"}
        processos={conhecidos.map((p) => ({ codigo: p.codigo, id: p.id }))}
      >
        <section className="mapa-secao" aria-labelledby="mapa-titulo">
          <div className="mapa-cabeca">
            <div>
              <h1 id="mapa-titulo" className="titulo-pagina">
                Mapa da <b>Galwan</b>
              </h1>
              <span className="marcador" />
              <p className="apoio cabecalho-apoio">
                Os setores, os processos que passam de um para outro e as aplicações de cada um. Clique num setor para abrir, ou
                no centro para perguntar sobre os processos.
              </p>
            </div>
            {/* Sem o mapa na tela (celular ou lista), o assistente abre por aqui. */}
            <AbrirAssistente className="btn btn-tonal mapa-perguntar">
              <Icone nome="skill" tamanho={16} /> Perguntar sobre os processos
            </AbrirAssistente>
            <nav className="visoes mapa-alternar" aria-label="Como ver o mapa">
              <Link href="/" className="visao" aria-current={visao === "mapa" ? "page" : undefined}>
                <Icone nome="setores" tamanho={16} /> Mapa
              </Link>
              <Link href="/?visao=lista" className="visao" aria-current={visao === "lista" ? "page" : undefined}>
                <Icone nome="menu" tamanho={16} /> Lista
              </Link>
            </nav>
          </div>

          <div className="mapa-corpo" data-visao={visao}>
            <div className="mapa-visao-mapa">
              <MapaRadial
                zoom
                desenho={desenho}
                nos={noMapa}
                rotulo="Mapa dos setores da Galwan"
                centro={
                  <AbrirAssistente className="centro-perguntar" rotulo="Galwan: faça uma pergunta sobre os processos">
                    <strong>Galwan</strong>
                    <span>
                      {plural(setores.length, "setor", "setores")} · {plural(conhecidos.length, "processo", "processos")} ·{" "}
                      {plural(aplicacoes.length, "aplicação", "aplicações")}
                    </span>
                    <span className="centro-convite">
                      <Icone nome="skill" tamanho={14} /> Faça uma pergunta
                    </span>
                  </AbrirAssistente>
                }
              />
              {exemploDeCodigo && (
                <div className="mapa-legenda">
                  {ligacoes.length > 0 && (
                    <span>
                      <i className="mapa-legenda-linha" aria-hidden /> processo que passa de um setor para outro
                    </span>
                  )}
                  {ramos.length > 0 && (
                    <span>
                      <i className="mapa-legenda-ramo" aria-hidden /> processo que fica num setor só
                    </span>
                  )}
                  <span>
                    <span className="mapa-codigo" aria-hidden>
                      {exemploDeCodigo}
                    </span>{" "}
                    clique no código ou na linha para ver o processo
                  </span>
                </div>
              )}
            </div>
            <div className="mapa-visao-lista">
              <ListaSetores grupos={grupos} />
            </div>
          </div>
        </section>
      </Assistente>

      <div className="grade grade-inicio">
        <section>
          <h2 className="titulo-secao inicio-titulo">{meus.length ? "Sob sua responsabilidade" : "Atualizados recentemente"}</h2>
          {(meus.length ? meus : processos).length ? (
            <div className="grade grade-cartoes">
              {(meus.length ? meus : processos).slice(0, 6).map((p) => (
                <CartaoProcesso key={p.id} p={p} />
              ))}
            </div>
          ) : (
            <Vazio titulo="Nenhum processo por aqui ainda.">
              <p>Comece documentando como um processo do seu setor é feito hoje.</p>
              <Link href="/processos/novo" className="btn btn-primario">
                Documentar processo
              </Link>
            </Vazio>
          )}
        </section>

        <div className="pilha">
          <PrimeirosPassos
            exemplo={exemplo && { id: exemplo.id, codigo: exemplo.codigo, titulo: exemplo.titulo, ehExemplo: exemplo.exemplo }}
            focoDepois="atividade-recente"
          />
          <section className="cartao">
            <div className="cartao-titulo">
              <h2 id="atividade-recente" className="titulo-secao" tabIndex={-1}>
                Atividade recente
              </h2>
              <Icone nome="historico" />
            </div>
            <div className="cartao-corpo atividade-corpo">
              {eventos.length ? (
                <ul className="atividade">
                  {eventos.map((e) => {
                    const f = fraseDoEvento(e.tipo, e.descricao);
                    const titulo = e.processo && (
                      <Link className="alvo" href={`/processos/${e.processo.id}`}>
                        {e.processo.titulo}
                      </Link>
                    );
                    return (
                      <li key={e.id}>
                        <Avatar nome={e.usuario.nome} pequeno />
                        <div>
                          <p>
                            <b>{e.usuario.nome}</b> {f.verbo}
                            {f.tituloNaFrase && titulo && <> {titulo}</>}
                            {f.complemento}
                          </p>
                          {!f.tituloNaFrase && titulo && <p>{titulo}</p>}
                          {f.nota && <p className="atividade-nota">{f.nota}</p>}
                          <div className="suave">{relativo(e.criadoEm)}</div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="suave atividade-vazia">Nada por enquanto.</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
