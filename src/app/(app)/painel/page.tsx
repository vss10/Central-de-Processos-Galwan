import Link from "next/link";
import { exigirUsuario } from "@/lib/auth";
import { data, plural } from "@/lib/formatos";
import { processosComLacuna, revisoesPendentes, setoresSemProcesso } from "@/lib/painel";
import { ehAdmin } from "@/lib/permissoes";
import { prazoDaRevisao } from "@/lib/revisoes";
import { juntarComE } from "@/lib/texto";
import { CabecalhoPagina, ChipSetor } from "@/components/basicos";

export const metadata = { title: "Painel da documentação" };

// O que precisa de atenção na documentação. O administrador vê a Galwan inteira; o gestor, o setor
// dele e os processos de que é responsável; os outros, só as revisões dos processos deles.
export default async function PaginaPainel() {
  const u = await exigirUsuario();
  const admin = ehAdmin(u);
  const gestor = u.papel === "GESTOR";
  const [revisoes, semProcesso, lacunas] = await Promise.all([
    revisoesPendentes(u),
    admin ? setoresSemProcesso() : Promise.resolve([]),
    admin || gestor ? processosComLacuna(u) : Promise.resolve([]),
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
            ? "O que precisa de atenção na documentação da Galwan: revisões vencidas ou perto de vencer, setores que ainda não documentaram nenhum processo e etapas sem quem faz."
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
    </>
  );
}
