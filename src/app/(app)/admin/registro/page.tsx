import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { exigirAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { dataHora } from "@/lib/formatos";
import { fraseDoEvento } from "@/lib/texto";
import { CabecalhoPagina, Vazio } from "@/components/basicos";

export const metadata = { title: "Registro de atividades" };

const POR_PAGINA = 50;

const FILTROS = {
  todos: { rotulo: "Tudo", where: {} },
  admin: { rotulo: "Administração", where: { processoId: null } },
  processos: { rotulo: "Processos", where: { processoId: { not: null } } },
} satisfies Record<string, { rotulo: string; where: Prisma.EventoWhereInput }>;

type Filtro = keyof typeof FILTROS;

export default async function PaginaRegistro({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string; pagina?: string }>;
}) {
  await exigirAdmin();
  const sp = await searchParams;
  const filtro: Filtro = sp.filtro && sp.filtro in FILTROS ? (sp.filtro as Filtro) : "todos";
  const pagina = Math.max(1, Math.min(10_000, Number.parseInt(sp.pagina ?? "1", 10) || 1));
  const where = FILTROS[filtro].where;

  const [eventos, total] = await Promise.all([
    db.evento.findMany({
      where,
      include: {
        usuario: { select: { nome: true, email: true } },
        processo: { select: { id: true, codigo: true, titulo: true } },
      },
      orderBy: { criadoEm: "desc" },
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
    db.evento.count({ where }),
  ]);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const link = (f: Filtro, p = 1) => `/admin/registro?filtro=${f}${p > 1 ? `&pagina=${p}` : ""}`;

  return (
    <>
      <CabecalhoPagina
        titulo={
          <>
            Registro de <b>atividades</b>
          </>
        }
        apoio="Tudo o que foi feito na Central, com data e autor: versões e acessos dos processos, e as ações de administração (cadastro e desativação de pessoas, senhas provisórias, setores)."
      />

      <nav className="abas" aria-label="Filtrar registro">
        {(Object.keys(FILTROS) as Filtro[]).map((f) => (
          <Link key={f} className="aba" href={link(f)} aria-current={f === filtro ? "page" : undefined}>
            {FILTROS[f].rotulo}
          </Link>
        ))}
      </nav>

      {eventos.length ? (
        <div className="cartao rolagem-x">
          <table className="tabela">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Quem</th>
                <th>O que</th>
              </tr>
            </thead>
            <tbody>
              {eventos.map((e) => {
                const f = fraseDoEvento(e.tipo, e.descricao, true);
                const processo = e.processo && (
                  <Link href={`/processos/${e.processo.id}`}>
                    {e.processo.codigo} · {e.processo.titulo}
                  </Link>
                );
                return (
                  <tr key={e.id}>
                    <td className="sem-quebra">{dataHora(e.criadoEm)}</td>
                    <td>
                      <b>{e.usuario.nome}</b>
                      <div className="suave">{e.usuario.email}</div>
                    </td>
                    <td>
                      {f.verbo}
                      {f.tituloNaFrase && processo && <> {processo}</>}
                      {f.complemento}
                      {!f.tituloNaFrase && processo && <div>{processo}</div>}
                      {f.nota && <div className="suave registro-nota">{f.nota}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Vazio titulo="Nada registrado por aqui ainda." />
      )}

      {paginas > 1 && (
        <div className="paginacao">
          {pagina > 1 && (
            <Link className="btn btn-fantasma btn-sm" href={link(filtro, pagina - 1)}>
              Mais recentes
            </Link>
          )}
          <span className="suave">
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas && (
            <Link className="btn btn-fantasma btn-sm" href={link(filtro, pagina + 1)}>
              Mais antigos
            </Link>
          )}
        </div>
      )}
    </>
  );
}
