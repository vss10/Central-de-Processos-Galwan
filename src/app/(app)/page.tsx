import Link from "next/link";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { estiloSetor } from "@/lib/cores";
import { relativo } from "@/lib/formatos";
import { filtroVisiveis } from "@/lib/permissoes";
import { listarProcessos } from "@/lib/processos";
import { fraseDoEvento, juntarComE } from "@/lib/texto";
import { Icone } from "@/components/Icone";
import { Avatar, CartaoProcesso, Grafismo, Vazio } from "@/components/basicos";
import { ContinuarExecucao } from "@/components/ContinuarExecucao";
import { PrimeirosPassos } from "@/components/PrimeirosPassos";

export default async function Inicio() {
  const u = await exigirUsuario();
  const [processos, setores, eventos] = await Promise.all([
    listarProcessos(u, { arquivado: false }),
    db.setor.findMany({ orderBy: [{ ordem: "asc" }, { nome: "asc" }] }),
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

  const doSetor = processos.filter((p) => p.setor.id === u.setorId);
  const meus = processos.filter((p) => p.responsavel.id === u.id);
  const multissetoriais = processos.filter((p) => p.numeros.setores.length > 1);
  const trintaDias = Date.now() - 30 * 24 * 3600 * 1000;
  const recentes = processos.filter((p) => new Date(p.atualizadoEm).getTime() > trintaDias);
  const porSetor = new Map<string, number>();
  processos.forEach((p) => porSetor.set(p.setor.id, (porSetor.get(p.setor.id) ?? 0) + 1));
  const setoresComProcessos = setores.filter((s) => porSetor.has(s.id));
  const setoresVazios = setores.filter((s) => !porSetor.has(s.id));
  const primeiroNome = u.nome.split(" ")[0];
  const exemplo = multissetoriais.find((p) => p.exemplo) ?? multissetoriais[0];

  // Atalhos para a biblioteca já filtrada; um número zero não leva a lugar nenhum e fica de fora.
  const atalhos = [
    { n: doSetor.length, texto: "do seu setor", href: "/processos?filtro=setor" },
    {
      n: multissetoriais.length,
      texto: multissetoriais.length === 1 ? "passa por vários setores" : "passam por vários setores",
      href: "/processos?filtro=multi",
    },
    { n: recentes.length, texto: recentes.length === 1 ? "atualizado em 30 dias" : "atualizados em 30 dias", href: "/processos" },
  ].filter((a) => a.n > 0);

  return (
    <>
      <section className="heroi">
        <Grafismo />
        <h1>
          Olá, <b>{primeiroNome}</b>.
        </h1>
        <p>Como a Galwan trabalha, setor por setor: cada processo com suas etapas, sua história e o que é preciso para executá-lo.</p>
        {atalhos.length > 0 && (
          <ul className="heroi-atalhos">
            {atalhos.map((a) => (
              <li key={a.href + a.texto}>
                <Link href={a.href}>
                  {a.n} {a.texto}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ContinuarExecucao processos={processos.map((p) => ({ id: p.id, codigo: p.codigo, titulo: p.titulo, versao: p.versao }))} />

      <div className="grade grade-inicio">
        {/* Setores na coluna dos processos, e não abaixo da grade: a Atividade recente é mais longa
            e deixaria um vazio à esquerda na primeira dobra. */}
        <div>
          <section>
            <h2 className="titulo-secao inicio-titulo">
              {meus.length ? "Sob sua responsabilidade" : "Atualizados recentemente"}
            </h2>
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

          <section className="inicio-setores">
            <div className="cabecalho-pagina">
              <h2 className="titulo-secao">Setores</h2>
              <Link href="/processos" className="btn btn-fantasma btn-sm">
                Ver todos os processos <Icone nome="seta-direita" tamanho={16} />
              </Link>
            </div>
            {setoresComProcessos.length > 0 && (
              <ul className="grade-setores">
                {setoresComProcessos.map((s) => {
                  const n = porSetor.get(s.id) ?? 0;
                  return (
                    <li key={s.id}>
                      <Link href={`/setores/${s.slug}`} className="setor-linha" style={estiloSetor(s.cor)}>
                        <span className="setor-linha-cor" aria-hidden />
                        <span className="setor-linha-nome">{s.nome}</span>
                        <span className="setor-linha-conta">
                          {n}
                          <span className="sr-only"> {n === 1 ? "processo" : "processos"}</span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {setoresVazios.length > 0 && (
              <p className="suave setores-vazios">
                Ainda sem processos visíveis para você: {juntarComE(setoresVazios.map((s) => s.nome))}.
              </p>
            )}
          </section>
        </div>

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
