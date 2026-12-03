import Link from "next/link";
import { exigirUsuario } from "@/lib/auth";
import { data, dataHora, mesAno, plural } from "@/lib/formatos";
import { processosComLacuna, revisoesPendentes, setoresSemProcesso, usoDoAssistente } from "@/lib/painel";
import { ehAdmin } from "@/lib/permissoes";
import { prazoDaRevisao } from "@/lib/revisoes";
import { juntarComE } from "@/lib/texto";
import { CabecalhoPagina, ChipSetor } from "@/components/basicos";

export const metadata = { title: "Painel da documentação" };

const dolares = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" });

const SITUACOES: Record<string, string> = { RECUSADA: "recusada", ERRO: "erro", INTERROMPIDA: "interrompida" };

// O que precisa de atenção na documentação. O administrador vê a Galwan inteira; o gestor, o setor
// dele e os processos de que é responsável; os outros, só as revisões dos processos deles.
export default async function PaginaPainel() {
  const u = await exigirUsuario();
  const admin = ehAdmin(u);
  const gestor = u.papel === "GESTOR";
  const [revisoes, semProcesso, lacunas, uso] = await Promise.all([
    revisoesPendentes(u),
    admin ? setoresSemProcesso() : Promise.resolve([]),
    admin || gestor ? processosComLacuna(u) : Promise.resolve([]),
    admin ? usoDoAssistente() : Promise.resolve(null),
  ]);
  const hoje = new Date();

  return (
    <>
      <CabecalhoPagina
        titulo={
          <>
            Painel da <b>documentação</b>
          </>
        }
        apoio={
          admin
            ? "O que precisa de atenção na documentação da Galwan: revisões vencidas ou perto de vencer, setores que ainda não documentaram nenhum processo, etapas sem quem faz e o que as pessoas perguntam ao assistente."
            : gestor
              ? `O que precisa de atenção nos processos do setor ${u.setor.nome} e nos de que você é responsável.`
              : "As revisões dos processos de que você é responsável."
        }
      />

      <section className="painel-secao" aria-labelledby="painel-revisoes">
        <h2 id="painel-revisoes" className="titulo-secao">
          Revisões
        </h2>
        <p className="apoio">
          Vencidas e as que vencem nos próximos 30 dias. Abra o processo, confira se ele continua sendo feito assim e confirme,
          ou registre uma nova versão.
        </p>
        {revisoes.length ? (
          <div className="cartao rolagem-x">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Processo</th>
                  <th>Prazo</th>
                  <th>Responsável</th>
                  <th>Revisado em</th>
                </tr>
              </thead>
              <tbody>
                {revisoes.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/processos/${r.id}?aba=documentacao#revisao`} className="painel-processo">
                        <span className="codigo">{r.codigo}</span> {r.titulo}
                      </Link>
                      <div>
                        <ChipSetor setor={r.setor} />
                      </div>
                    </td>
                    <td className="sem-quebra">
                      <span className="selo-revisao" data-situacao={r.situacao}>
                        {prazoDaRevisao(new Date(r.vence), hoje)}
                      </span>
                      <div className="suave">{data(r.vence)}</div>
                    </td>
                    <td>{r.responsavel}</td>
                    <td className="sem-quebra">{data(r.revisadoEm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="cartao cartao-corpo suave">Nenhuma revisão vencida ou perto de vencer.</p>
        )}
      </section>

      {admin && (
        <section className="painel-secao" aria-labelledby="painel-setores">
          <h2 id="painel-setores" className="titulo-secao">
            Setores sem processo
          </h2>
          <p className="apoio">Setores que ainda não têm nenhum processo documentado (os de exemplo e os arquivados não contam).</p>
          {semProcesso.length ? (
            <div className="cartao rolagem-x">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Setor</th>
                    <th>Pessoas</th>
                    <th>Gestor</th>
                  </tr>
                </thead>
                <tbody>
                  {semProcesso.map((s) => (
                    <tr key={s.setor.id}>
                      <td>
                        <ChipSetor setor={s.setor} link />
                      </td>
                      <td className="sem-quebra">{plural(s.pessoas, "pessoa", "pessoas")}</td>
                      <td>{s.gestores.length ? juntarComE(s.gestores) : <span className="suave">Sem gestor cadastrado</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="cartao cartao-corpo suave">Todos os setores têm pelo menos um processo documentado.</p>
          )}
        </section>
      )}

      {(admin || gestor) && (
        <section className="painel-secao" aria-labelledby="painel-lacunas">
          <h2 id="painel-lacunas" className="titulo-secao">
            Etapas sem quem faz
          </h2>
          <p className="apoio">
            Tarefas sem “Quem faz” e bifurcações sem “Quem decide”, na versão vigente. Sem isso, a etapa depende de quem já
            sabe fazer.
          </p>
          {lacunas.length ? (
            <div className="cartao rolagem-x">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Processo</th>
                    <th>Etapas sem quem faz</th>
                    <th>
                      <span className="sr-only">Ação</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lacunas.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <Link href={`/processos/${p.id}`} className="painel-processo">
                          <span className="codigo">{p.codigo}</span> {p.titulo}
                        </Link>
                        <div>
                          <ChipSetor setor={p.setor} />
                        </div>
                      </td>
                      <td className="sem-quebra">
                        {p.semQuem} de {plural(p.etapas, "etapa", "etapas")}
                      </td>
                      <td className="sem-quebra">
                        <Link href={`/processos/${p.id}/editar?etapa=${p.primeiraEtapaId}`} className="btn btn-fantasma btn-sm">
                          Preencher<span className="sr-only"> em {p.codigo}</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="cartao cartao-corpo suave">Todas as etapas dizem quem faz.</p>
          )}
        </section>
      )}

      {uso && (
        <section className="painel-secao" aria-labelledby="painel-assistente">
          <h2 id="painel-assistente" className="titulo-secao">
            Perguntas ao assistente
          </h2>
          <p className="apoio">
            O que as pessoas perguntam no centro do mapa: uma pergunta sem resposta na documentação mostra o que falta
            documentar. O custo é uma estimativa pelo preço de tabela da API; a conta oficial fica no Console da Anthropic.
          </p>
          <p className="painel-uso">
            Em {mesAno(new Date())}: <b>{plural(uso.perguntas, "pergunta", "perguntas")}</b> de {plural(uso.pessoas, "pessoa", "pessoas")},
            cerca de <b>{dolares.format(uso.custoUsd)}</b>.
          </p>
          {uso.recentes.length ? (
            <div className="cartao rolagem-x">
              <table className="tabela">
                <thead>
                  <tr>
                    <th>Pergunta</th>
                    <th>Quem</th>
                    <th>Quando</th>
                    <th>Custo</th>
                  </tr>
                </thead>
                <tbody>
                  {uso.recentes.map((p) => (
                    <tr key={p.id}>
                      <td className="painel-pergunta">
                        <span className="painel-pergunta-texto" title={p.pergunta}>
                          {p.pergunta}
                        </span>
                        {SITUACOES[p.situacao] && (
                          <div>
                            <span className="selo">{SITUACOES[p.situacao]}</span>
                          </div>
                        )}
                      </td>
                      <td>{p.quem}</td>
                      <td className="sem-quebra">{dataHora(p.criadoEm)}</td>
                      <td className="sem-quebra">{dolares.format(p.custoUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="cartao cartao-corpo suave">Ninguém perguntou nada ao assistente ainda.</p>
          )}
        </section>
      )}
    </>
  );
}
