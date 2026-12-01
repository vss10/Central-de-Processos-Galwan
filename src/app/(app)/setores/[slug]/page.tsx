import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { estiloSetor } from "@/lib/cores";
import { plural } from "@/lib/formatos";
import { listarProcessos, listarSetores } from "@/lib/processos";
import { Icone } from "@/components/Icone";
import { CartaoProcesso } from "@/components/basicos";
import { Biblioteca } from "@/components/Biblioteca";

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

  const [todos, setores] = await Promise.all([listarProcessos(u, {}, { comRestritos: true }), listarSetores()]);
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

      <Biblioteca processos={doSetor} setores={setores} usuarioId={u.id} setorUsuario={u.setorId} esconderSetores />

      {passamPorAqui.length > 0 && (
        <section className="passam-por-aqui">
          <h2 className="titulo-secao">Processos de outros setores que passam por {setor.nome}</h2>
          <p className="apoio passam-por-aqui-apoio">
            {setor.nome} executa ao menos uma etapa destes processos.
          </p>
          <div className="grade grade-cartoes">
            {passamPorAqui.map((p) => (
              <CartaoProcesso key={p.id} p={p} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
