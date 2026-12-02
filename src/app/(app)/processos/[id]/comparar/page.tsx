import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { dataHora, normalizar, plural } from "@/lib/formatos";
import { TIPO_IMAGEM } from "@/lib/imagens";
import { podeSaberQueAplicacaoExiste, podeSaberQueExiste, podeVer, type QuemAcessa } from "@/lib/permissoes";
import { mini } from "@/lib/processos";
import { juntarComE, tituloOculto } from "@/lib/texto";
import type { SetorMini } from "@/lib/tipos";
import { Icone, type NomeIcone } from "@/components/Icone";
import { CabecalhoPagina, ChipSetor, Markdown } from "@/components/basicos";

export const metadata = { title: "Comparar versões" };

type Status = "igual" | "alterada" | "adicionada" | "removida";
type EtapaCmp = {
  chave: string;
  titulo: string;
  sub: boolean;
  setor: SetorMini;
  setorAntes: SetorMini | null;
  campos: Record<string, string>;
  anexos: string[];
};

const ROTULOS: Record<string, string> = {
  descricao: "Como fazer",
  responsavel: "Quem faz",
  prazo: "Prazo",
  ferramentas: "Ferramentas",
  aplicacoes: "Aplicações",
  setor: "Setor que executa",
  caminhos: "Caminhos da bifurcação",
};

// Aplicações vinculadas (ao processo ou a uma etapa), com o que decide se a pessoa sabe delas.
const aplicacoesVinculadas = {
  orderBy: { aplicacao: { nome: "asc" } },
  select: {
    aplicacao: {
      select: {
        nome: true,
        visibilidade: true,
        usadaPor: { select: { setorId: true } },
        mantidaPorId: true,
        compartilhamentos: { select: { setorId: true } },
      },
    },
  },
} satisfies Prisma.Versao$aplicacoesArgs;

const nomesConhecidos = (u: QuemAcessa, vinculos: { aplicacao: Parameters<typeof podeSaberQueAplicacaoExiste>[1] & { nome: string } }[]) =>
  vinculos
    .map((x) => x.aplicacao)
    .filter((a) => podeSaberQueAplicacaoExiste(u, a))
    .map((a) => a.nome)
    .join(", ");

async function carregarVersao(processoId: string, numero: number) {
  return db.versao.findUnique({
    where: { processoId_numero: { processoId, numero } },
    include: {
      autor: { select: { nome: true } },
      anexos: { where: { tipo: { not: TIPO_IMAGEM } }, select: { nome: true, etapaId: true } },
      aplicacoes: aplicacoesVinculadas,
      etapas: {
        orderBy: { ordem: "asc" },
        include: {
          setor: true,
          subprocesso: {
            select: { id: true, titulo: true, setor: true, setorId: true, visibilidade: true, compartilhamentos: { select: { setorId: true } } },
          },
          galhos: { orderBy: { ordem: "asc" }, select: { id: true, titulo: true } },
          aplicacoes: aplicacoesVinculadas,
        },
      },
    },
  });
}

type Versao = NonNullable<Awaited<ReturnType<typeof carregarVersao>>>;

type EtapaVersao = Versao["etapas"][number];

// Na ordem em que aparecem no processo: cada bifurcação seguida das etapas dos seus caminhos.
// `anterior` é de quem a etapa recebe o trabalho, que nem sempre é a de cima na lista: num caminho,
// a de cima no mesmo caminho, ou a bifurcação na primeira; no tronco, a de cima no tronco (depois
// da junção, a própria bifurcação).
function emOrdem(v: Versao) {
  const lista: { e: EtapaVersao; caminho: string | null; anterior: EtapaVersao | null }[] = [];
  const doLugar = (galhoId: string | null) => v.etapas.filter((e) => e.galhoId === galhoId);
  let anteriorNoTronco: EtapaVersao | null = null;
  for (const e of doLugar(null)) {
    lista.push({ e, caminho: null, anterior: anteriorNoTronco });
    for (const g of e.galhos) {
      let anterior = e;
      for (const x of doLugar(g.id)) {
        lista.push({ e: x, caminho: g.titulo, anterior });
        anterior = x;
      }
    }
    anteriorNoTronco = e;
  }
  return lista;
}

function paraComparacao(u: QuemAcessa, v: Versao, setorDono: SetorMini): EtapaCmp[] {
  const usadas = new Map<string, number>();
  const setorDe = (e: EtapaVersao) => (e.subprocesso ? mini(e.subprocesso.setor) : e.setor ? mini(e.setor) : setorDono);
  return emOrdem(v).map(({ e, caminho, anterior }) => {
    const sub = e.subprocesso;
    const decisao = e.tipo === "DECISAO";
    const propria = sub ? `sub:${sub.id}` : `${decisao ? "d" : "t"}:${normalizar(e.titulo).trim()}`;
    // Etapas de um caminho são pareadas dentro do mesmo caminho (pelo nome dele).
    const base = caminho ? `c:${normalizar(caminho).trim()}|${propria}` : propria;
    const n = (usadas.get(base) ?? 0) + 1;
    usadas.set(base, n);
    const setor = setorDe(e);
    // Subprocesso oculto para quem compara: só o setor, como no fluxo.
    const titulo = sub ? (podeSaberQueExiste(u, sub) ? sub.titulo : tituloOculto(sub.setor.nome)) : e.titulo;
    return {
      chave: `${base}#${n}`,
      titulo: caminho ? `Caminho “${caminho}” › ${titulo}` : decisao ? `Bifurcação: ${titulo}` : titulo,
      sub: !!sub,
      setor,
      setorAntes: anterior && setorDe(anterior),
      campos: {
        descricao: e.descricao,
        responsavel: e.responsavel,
        prazo: e.prazo,
        ferramentas: e.ferramentas,
        aplicacoes: nomesConhecidos(u, e.aplicacoes),
        setor: setor.nome,
        caminhos: e.galhos.map((g) => g.titulo).join(" · "),
      },
      anexos: v.anexos.filter((a) => a.etapaId === e.id).map((a) => a.nome),
    };
  });
}

// Como no Fluxo, o chip do setor só aparece na primeira etapa e onde o setor muda, já como a
// passagem ("→ Financeiro"); nas outras, o setor fica na cor da faixa da etapa.
function chipDoSetor({ setor, setorAntes }: EtapaCmp) {
  if (setorAntes?.id === setor.id) return null;
  return <ChipSetor setor={setor} passa={!!setorAntes} />;
}

function diferencas(a: EtapaCmp, b: EtapaCmp) {
  const campos = Object.keys(ROTULOS).filter((k) => a.campos[k].trim() !== b.campos[k].trim());
  if (a.anexos.join("|") !== b.anexos.join("|")) campos.push("anexos");
  return campos;
}

export default async function PaginaComparar({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ de?: string; para?: string }>;
}) {
  const u = await exigirUsuario();
  const { id } = await params;
  const p = await db.processo.findUnique({
    where: { id },
    include: {
      setor: true,
      compartilhamentos: { select: { setorId: true } },
      versoes: { select: { numero: true }, orderBy: { numero: "desc" } },
    },
  });
  if (!p || !podeVer(u, p)) notFound();

  const sp = await searchParams;
  const para = Math.min(Number(sp.para) || p.versaoAtual, p.versaoAtual);
  const de = Math.max(1, Math.min(Number(sp.de) || para - 1, para));
  const [vDe, vPara] = await Promise.all([carregarVersao(p.id, de), carregarVersao(p.id, para)]);
  if (!vDe || !vPara) notFound();

  const setorDono = mini(p.setor);
  const antes = paraComparacao(u, vDe, setorDono);
  const depois = paraComparacao(u, vPara, setorDono);
  const mapaAntes = new Map(antes.map((e) => [e.chave, e]));
  const mapaDepois = new Map(depois.map((e) => [e.chave, e]));

  const statusAntes = antes.map((e) => {
    const outro = mapaDepois.get(e.chave);
    return { e, status: (!outro ? "removida" : diferencas(e, outro).length ? "alterada" : "igual") as Status };
  });
  const statusDepois = depois.map((e) => {
    const outro = mapaAntes.get(e.chave);
    const campos = outro ? diferencas(outro, e) : [];
    return { e, campos, status: (!outro ? "adicionada" : campos.length ? "alterada" : "igual") as Status };
  });

  const resumo = {
    adicionadas: statusDepois.filter((x) => x.status === "adicionada").length,
    removidas: statusAntes.filter((x) => x.status === "removida").length,
    alteradas: statusDepois.filter((x) => x.status === "alterada").length,
  };

  const camposGerais = (
    [
      ["Título", vDe.titulo, vPara.titulo],
      ["Resumo", vDe.resumo, vPara.resumo],
      ["Objetivo", vDe.objetivo, vPara.objetivo],
      ["Quando começa", vDe.gatilho, vPara.gatilho],
      ["O que entrega", vDe.resultado, vPara.resultado],
      ["Aplicações do processo", nomesConhecidos(u, vDe.aplicacoes), nomesConhecidos(u, vPara.aplicacoes)],
      ["Instruções gerais", vDe.instrucoes, vPara.instrucoes],
    ] as const
  ).filter(([, a, b]) => a.trim() !== b.trim());

  const anexosGeraisAntes = vDe.anexos.filter((a) => !a.etapaId).map((a) => a.nome);
  const anexosGeraisDepois = vPara.anexos.filter((a) => !a.etapaId).map((a) => a.nome);
  const anexosNovos = anexosGeraisDepois.filter((n) => !anexosGeraisAntes.includes(n));
  const anexosSairam = anexosGeraisAntes.filter((n) => !anexosGeraisDepois.includes(n));

  // O estado da etapa nunca fica só na cor: o selo leva ícone e texto.
  const seloStatus: Record<Exclude<Status, "igual">, { rotulo: string; icone: NomeIcone }> = {
    alterada: { rotulo: "Alterada", icone: "editar" },
    adicionada: { rotulo: "Nova", icone: "mais" },
    removida: { rotulo: "Saiu", icone: "menos" },
  };
  const selo = (status: Status) =>
    status !== "igual" && (
      <span className="cmp-selo">
        <Icone nome={seloStatus[status].icone} tamanho={12} /> {seloStatus[status].rotulo}
      </span>
    );

  // Só o que mudou, numa frase: "2 etapas novas e 1 etapa saiu".
  const mudancasEtapas = [
    resumo.adicionadas > 0 && plural(resumo.adicionadas, "etapa nova", "etapas novas"),
    resumo.alteradas > 0 && plural(resumo.alteradas, "etapa alterada", "etapas alteradas"),
    resumo.removidas > 0 && (resumo.removidas === 1 ? "1 etapa saiu" : `${resumo.removidas} etapas saíram`),
  ].filter((x): x is string => !!x);

  return (
    <>
      <div className="trilha">
        <Link href="/processos">Processos</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <Link href={`/processos/${p.id}?aba=historico`}>{p.codigo}</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <span>Comparar versões</span>
      </div>
      <CabecalhoPagina
        titulo={
          <>
            O que <b>mudou</b>
          </>
        }
        apoio={p.titulo}
      >
        <form className="grupo-botoes" method="get">
          <label className="suave" htmlFor="de">
            De
          </label>
          <select id="de" name="de" className="select cmp-versao" defaultValue={de}>
            {p.versoes.map((v) => (
              <option key={v.numero} value={v.numero}>
                v{v.numero}
              </option>
            ))}
          </select>
          <label className="suave" htmlFor="para">
            para
          </label>
          <select id="para" name="para" className="select cmp-versao" defaultValue={para}>
            {p.versoes.map((v) => (
              <option key={v.numero} value={v.numero}>
                v{v.numero}
              </option>
            ))}
          </select>
          <button className="btn btn-secundario">Comparar</button>
        </form>
      </CabecalhoPagina>

      <div className="grade grade-2 cmp-versoes">
        {[vDe, vPara].map((v, i) => (
          <div key={i === 0 ? "antes" : "depois"} className="cartao cartao-corpo">
            <div className="rotulo">{i === 0 ? "Antes" : "Depois"}</div>
            <div className="cmp-versao-titulo">
              Versão {v.numero} {v.numero === p.versaoAtual && <span className="selo vigente">Vigente</span>}
            </div>
            <div className="suave">
              {dataHora(v.criadoEm)} · {v.autor.nome}
            </div>
            <p className="lt-mudanca">{v.mudancas}</p>
          </div>
        ))}
      </div>

      {de === para ? (
        <div className="aviso">
          <Icone nome="info" /> Escolha duas versões diferentes para comparar.
        </div>
      ) : (
        <>
          <p className="cmp-resumo">
            {mudancasEtapas.length
              ? `Da versão ${de} para a ${para}: ${juntarComE(mudancasEtapas)}.`
              : "Nenhuma etapa mudou entre essas versões."}
          </p>

          <div className="cmp-colunas">
            <section>
              <h2 className="rotulo cmp-coluna-titulo">Etapas na versão {de}</h2>
              {statusAntes.map(({ e, status }, i) => (
                <div key={e.chave} className="cmp-etapa" data-status={status}>
                  <div className="cmp-etapa-topo">
                    <span className="cmp-titulo">
                      {i + 1}. {e.sub && <Icone nome="subprocesso" tamanho={14} />} {e.titulo}
                    </span>
                    {selo(status)}
                  </div>
                  {chipDoSetor(e)}
                </div>
              ))}
              {!antes.length && <p className="suave">Sem etapas.</p>}
            </section>
            <section>
              <h2 className="rotulo cmp-coluna-titulo">Etapas na versão {para}</h2>
              {statusDepois.map(({ e, status, campos }, i) => (
                <div key={e.chave} className="cmp-etapa" data-status={status}>
                  <div className="cmp-etapa-topo">
                    <span className="cmp-titulo">
                      {i + 1}. {e.sub && <Icone nome="subprocesso" tamanho={14} />} {e.titulo}
                    </span>
                    {selo(status)}
                  </div>
                  {chipDoSetor(e)}
                  {status === "alterada" && (
                    <div className="suave cmp-mudou">
                      Mudou: {campos.map((c) => (c === "anexos" ? "anexos" : ROTULOS[c].toLowerCase())).join(", ")}
                    </div>
                  )}
                </div>
              ))}
              {!depois.length && <p className="suave">Sem etapas.</p>}
            </section>
          </div>

          {(camposGerais.length > 0 || anexosNovos.length > 0 || anexosSairam.length > 0) && (
            <section className="cartao cartao-corpo">
              <h2 className="titulo-secao cmp-outras-titulo">Outras mudanças</h2>
              {camposGerais.map(([rotulo, a, b]) => (
                <div key={rotulo} className="cmp-campo">
                  <div>
                    <div className="rotulo">{rotulo} · antes</div>
                    <div className="antes">{a.trim() ? <Markdown texto={a} /> : "—"}</div>
                  </div>
                  <div>
                    <div className="rotulo">{rotulo} · depois</div>
                    <div className="depois">{b.trim() ? <Markdown texto={b} /> : "—"}</div>
                  </div>
                </div>
              ))}
              {(anexosNovos.length > 0 || anexosSairam.length > 0) && (
                <div className="cmp-campo">
                  <div>
                    <div className="rotulo">Anexos que saíram</div>
                    <div className="antes">{anexosSairam.join(", ") || "—"}</div>
                  </div>
                  <div>
                    <div className="rotulo">Anexos novos</div>
                    <div className="depois">{anexosNovos.join(", ") || "—"}</div>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
