import Link from "next/link";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { estiloSetor } from "@/lib/cores";
import { relativo } from "@/lib/formatos";
import { filtroVisiveis } from "@/lib/permissoes";
import { listarProcessos } from "@/lib/processos";
import { Icone } from "@/components/Icone";
import { Avatar, CartaoProcesso, Grafismo, Vazio } from "@/components/basicos";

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
  const multissetoriais = processos.filter((p) => p.setoresEnvolvidos.length > 1);
  const trintaDias = Date.now() - 30 * 24 * 3600 * 1000;
  const recentes = processos.filter((p) => new Date(p.atualizadoEm).getTime() > trintaDias);
  const porSetor = new Map<string, number>();
  processos.forEach((p) => porSetor.set(p.setor.id, (porSetor.get(p.setor.id) ?? 0) + 1));
  const primeiroNome = u.nome.split(" ")[0];

  return (
    <>
      <section className="heroi">
        <Grafismo />
        <div className="rotulo">Central de Processos · {u.setor.nome}</div>
        <h1>
          Olá, <b>{primeiroNome}.</b>
        </h1>
        <p>Como a Galwan trabalha, setor por setor: cada processo com seu passo a passo, sua história e o que é preciso para executá-lo.</p>
        <div className="heroi-numeros">
          <div className="heroi-numero">
            <strong>{processos.length}</strong>
            <span>processos acessíveis</span>
          </div>
          <div className="heroi-numero">
            <strong>{doSetor.length}</strong>
            <span>do seu setor</span>
          </div>
          <div className="heroi-numero">
            <strong>{multissetoriais.length}</strong>
            <span>passam por vários setores</span>
          </div>
          <div className="heroi-numero">
            <strong>{recentes.length}</strong>
            <span>atualizados em 30 dias</span>
          </div>
        </div>
        <div className="heroi-acoes">
          <Link href="/processos/novo" className="btn btn-primario">
            <Icone nome="mais" tamanho={16} /> Documentar um processo
          </Link>
          <Link href={`/setores/${u.setor.slug}`} className="btn btn-claro">
            Processos de {u.setor.nome} <Icone nome="seta-direita" tamanho={16} />
          </Link>
        </div>
      </section>

      <section style={{ marginBottom: 36 }}>
        <div className="cabecalho-pagina" style={{ marginBottom: 16 }}>
          <h2 className="titulo-secao">Setores</h2>
          <Link href="/processos" className="btn btn-fantasma btn-sm">
            Ver todos os processos <Icone nome="seta-direita" tamanho={16} />
          </Link>
        </div>
        <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))", gap: 14 }}>
          {setores.map((s) => (
            <Link key={s.id} href={`/setores/${s.slug}`} className="setor-cartao" style={estiloSetor(s.cor)}>
              <span className="setor-sigla">{s.sigla}</span>
              <h3>{s.nome}</h3>
              <span className="numero">{porSetor.get(s.id) ?? 0}</span>
              <span className="suave">{(porSetor.get(s.id) ?? 0) === 1 ? "processo visível" : "processos visíveis"}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grade grade-inicio">
        <section>
          <h2 className="titulo-secao" style={{ marginBottom: 16 }}>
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
              <Link href="/processos/novo" className="btn btn-primario" style={{ marginTop: 8 }}>
                Documentar processo
              </Link>
            </Vazio>
          )}
        </section>

        <section className="cartao">
          <div className="cartao-titulo">
            <h2 className="titulo-secao" style={{ fontSize: 17 }}>
              Atividade recente
            </h2>
            <Icone nome="historico" />
          </div>
          <div className="cartao-corpo" style={{ paddingTop: 4, paddingBottom: 8 }}>
            {eventos.length ? (
              <ul className="atividade">
                {eventos.map((e) => (
                  <li key={e.id}>
                    <Avatar nome={e.usuario.nome} pequeno />
                    <div>
                      <b>{e.usuario.nome}</b> {e.descricao.length > 140 ? `${e.descricao.slice(0, 139)}…` : e.descricao}
                      {e.processo && (
                        <>
                          {" "}
                          em{" "}
                          <Link className="alvo" href={`/processos/${e.processo.id}`}>
                            {e.processo.titulo}
                          </Link>
                        </>
                      )}
                      <div className="suave">{relativo(e.criadoEm)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="suave" style={{ padding: "16px 0" }}>
                Nada por enquanto.
              </p>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
