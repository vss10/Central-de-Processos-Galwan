import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { estiloSetor } from "@/lib/cores";
import { plural } from "@/lib/formatos";
import { listarAplicacoes } from "@/lib/aplicacoes";
import { desenharMapa, ligacoesDoMapa } from "@/lib/mapa";
import { MapaRadial, type NoDoMapa } from "@/components/mapa/MapaRadial";
import { ehAdmin, podeCadastrarAplicacao } from "@/lib/permissoes";
import { listarProcessos, listarSetores, mini } from "@/lib/processos";
import { Icone } from "@/components/Icone";
import { CartaoProcesso } from "@/components/basicos";
import { Biblioteca } from "@/components/Biblioteca";
import { BotaoCadastrarAplicacao } from "@/components/aplicacoes/FormAplicacao";
import { CartaoAplicacao } from "@/components/aplicacoes/CartaoAplicacao";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const s = await db.setor.findUnique({ where: { slug }, select: { nome: true } });
  return { title: s?.nome ?? "Setor" };
}

export default async function PaginaSetor({ params }: { params: Promise<{ slug: string }> }) {
  const u = await exigirUsuario();
  const { slug } = await params;
  const setor = await db.setor.findUnique({
    where: { slug },
    include: { _count: { select: { usuarios: { where: { ativo: true } } } } },
  });
  if (!setor) notFound();

  const [todos, setores, aplicacoes] = await Promise.all([
    listarProcessos(u, {}, { comRestritos: true }),
    listarSetores(),
    listarAplicacoes(u, { OR: [{ usadaPor: { some: { setorId: setor.id } } }, { mantidaPorId: setor.id }] }),
  ]);
  const cadastraAplicacoes = podeCadastrarAplicacao(u);
  const quem = { setorId: u.setorId, admin: ehAdmin(u) };
  const usadas = aplicacoes.filter((a) => a.usadaPor.some((s) => s.id === setor.id));
  const mantidas = aplicacoes.filter((a) => !a.usadaPor.some((s) => s.id === setor.id));

  // Mini-mapa: o setor no centro e, em volta, os setores com que ele divide processos.
  const ligacoesDoSetor = ligacoesDoMapa(todos).filter((l) => l.a === setor.id || l.b === setor.id);
  const emComum = (id: string) => ligacoesDoSetor.find((l) => l.a === id || l.b === id)?.processos.length ?? 0;
  const vizinhos = setores.filter((s) => s.id !== setor.id && emComum(s.id) > 0);
  // Até dois vizinhos, um de cada lado e numa faixa baixa; com mais, o anel precisa de altura.
  const poucos = vizinhos.length <= 2;
  const desenho = desenharMapa(
    vizinhos.map((s) => s.id),
    ligacoesDoSetor,
    {
      largura: 1000,
      altura: poucos ? 160 : 360,
      raioX: 380,
      raioY: poucos ? 0 : 120,
      centroId: setor.id,
      caixaCentro: { x: 120, y: 48 },
      caixaNo: { x: 225, y: 88 },
      inicio: 0,
    },
  );
  const noMapa = new Map<string, NoDoMapa>([
    [setor.id, { setor: mini(setor), resumo: "" }],
    ...vizinhos.map((s): [string, NoDoMapa] => [s.id, { setor: s, resumo: plural(emComum(s.id), "processo em comum", "processos em comum") }]),
  ]);
  const doSetor = todos.filter((p) => p.setor.id === setor.id);
  const ativos = doSetor.filter((p) => !p.arquivado);
  const comCadeado = ativos.filter((p) => p.restrito).length;
  const passamPorAqui = todos.filter(
    (p) => p.setor.id !== setor.id && !p.arquivado && p.numeros.setores.some((s) => s.id === setor.id),
  );
  const ehMeuSetor = u.setorId === setor.id;

  return (
    <>
      <section className="proc-cabeca" style={estiloSetor(setor.cor)}>
        <div className="proc-topo">
          <div>
            <h1>
              <b>{setor.nome}</b>
            </h1>
            {setor.descricao && (
              <p className="apoio setor-descricao">
                {setor.descricao}
              </p>
            )}
            <div className="proc-meta">
              <span>
                <Icone nome="processos" tamanho={16} /> {plural(ativos.length, "processo", "processos")}
                {comCadeado > 0 && ` · ${comCadeado} com cadeado`}
              </span>
              <span>
                <Icone nome="aplicacao" tamanho={16} /> {plural(usadas.length, "aplicação", "aplicações")}
                {mantidas.length > 0 && ` · mantém ${plural(mantidas.length, "aplicação", "aplicações")} de outros setores`}
              </span>
              <span>
                <Icone nome="usuarios" tamanho={16} /> {plural(setor._count.usuarios, "pessoa", "pessoas")}
              </span>
              {!ehMeuSetor && (
                <span>
                  <Icone nome="cadeado" tamanho={16} /> Os processos com cadeado abrem para quem tem acesso; abra um deles para
                  pedir
                </span>
              )}
            </div>
          </div>
          {(ehMeuSetor || u.papel === "ADMIN") && (
            <Link href="/processos/novo" className="btn btn-primario">
              <Icone nome="mais" tamanho={16} /> Documentar processo
            </Link>
          )}
        </div>
      </section>

      {vizinhos.length > 0 && (
        <div className="mapa-setor-envoltorio">
          <section className="mapa-setor" aria-labelledby="mapa-do-setor">
            <h2 id="mapa-do-setor" className="titulo-secao">
              Setores que dividem processos com {setor.nome}
            </h2>
            <p className="apoio">Clique num código ou numa linha para ver o processo, ou num setor para ir até ele.</p>
            <MapaRadial
              desenho={desenho}
              nos={noMapa}
              rotulo={`Setores que dividem processos com ${setor.nome}`}
              estiloCentro={estiloSetor(setor.cor)}
              centro={
                <>
                  <strong>{setor.nome}</strong>
                  <span>
                    {plural(ativos.length, "processo", "processos")} · {plural(usadas.length, "aplicação", "aplicações")}
                  </span>
                </>
              }
            />
          </section>
        </div>
      )}

      <Biblioteca processos={doSetor} setores={setores} usuarioId={u.id} setorUsuario={u.setorId} esconderSetores />

      <section className="secao-aplicacoes" aria-labelledby="aplicacoes-do-setor">
        <div className="secao-aplicacoes-cabeca">
          <div>
            <h2 id="aplicacoes-do-setor" className="titulo-secao">
              Aplicações
            </h2>
            <p className="apoio">
              {aplicacoes.some((a) => a.restrita)
                ? "Você vê o que existe e para que serve. O link aparece só para quem tem acesso."
                : `Sistemas, painéis e automações que o setor ${setor.nome} usa.`}
            </p>
          </div>
          {cadastraAplicacoes && <BotaoCadastrarAplicacao setores={setores} quem={quem} setorInicial={setor.id} />}
        </div>
        {usadas.length ? (
          <div className="grade grade-cartoes">
            {usadas.map((a) => (
              <CartaoAplicacao key={a.id} a={a} setores={setores} quem={quem} />
            ))}
          </div>
        ) : (
          <p className="suave">
            {mantidas.length
              ? `Nenhuma aplicação usada pelo setor ${setor.nome}.`
              : cadastraAplicacoes
                ? "Nenhuma aplicação cadastrada. Use Cadastrar aplicação para a primeira."
                : "Nenhuma aplicação cadastrada."}
          </p>
        )}
        {mantidas.length > 0 && (
          <>
            <h3 className="rotulo secao-aplicacoes-mantidas">Mantidas pelo setor {setor.nome} para outros setores</h3>
            <div className="grade grade-cartoes">
              {mantidas.map((a) => (
                <CartaoAplicacao key={a.id} a={a} setores={setores} quem={quem} />
              ))}
            </div>
          </>
        )}
      </section>

      {passamPorAqui.length > 0 && (
        <section className="passam-por-aqui">
          <h2 className="titulo-secao">Processos de outros setores que passam por {setor.nome}</h2>
          <p className="apoio passam-por-aqui-apoio">
            {setor.nome} executa ao menos uma etapa destes processos. Para cruzar com outro setor, use a{" "}
            <Link href={`/processos?setores=${setor.slug}`}>lista de processos filtrada por {setor.nome}</Link>.
          </p>
          <div className="grade grade-cartoes">
            {passamPorAqui.map((p) => (
              <CartaoProcesso key={p.id} p={p} destaque={[setor.id]} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
