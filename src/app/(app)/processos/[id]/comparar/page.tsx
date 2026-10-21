import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirUsuario } from "@/lib/auth";
import { db } from "@/lib/db";
import { estiloSetor } from "@/lib/cores";
import { dataHora, normalizar } from "@/lib/formatos";
import { TIPO_IMAGEM } from "@/lib/imagens";
import { podeVer } from "@/lib/permissoes";
import { mini } from "@/lib/processos";
import type { SetorMini } from "@/lib/tipos";
import { Icone } from "@/components/Icone";
import { ChipSetor } from "@/components/basicos";

export const metadata = { title: "Comparar versões" };

type Status = "igual" | "alterada" | "adicionada" | "removida";
type EtapaCmp = {
  chave: string;
  titulo: string;
  sub: boolean;
  setor: SetorMini;
  campos: Record<string, string>;
  anexos: string[];
};

const ROTULOS: Record<string, string> = {
  descricao: "Como fazer",
  responsavel: "Quem faz",
  prazo: "Prazo",
  ferramentas: "Ferramentas",
  setor: "Setor que executa",
  caminhos: "Caminhos da bifurcação",
};

async function carregarVersao(processoId: string, numero: number) {
  return db.versao.findUnique({
    where: { processoId_numero: { processoId, numero } },
    include: {
      autor: { select: { nome: true } },
      anexos: { where: { tipo: { not: TIPO_IMAGEM } }, select: { nome: true, etapaId: true } },
      etapas: {
        orderBy: { ordem: "asc" },
        include: {
          setor: true,
          subprocesso: { select: { id: true, titulo: true, setor: true } },
          galhos: { orderBy: { ordem: "asc" }, select: { id: true, titulo: true } },
        },
      },
    },
  });
}

type Versao = NonNullable<Awaited<ReturnType<typeof carregarVersao>>>;

type EtapaVersao = Versao["etapas"][number];

// Na ordem em que aparecem no processo: cada bifurcação seguida das etapas dos seus caminhos.
function emOrdem(v: Versao) {
  const lista: { e: EtapaVersao; caminho: string | null }[] = [];
  const doLugar = (galhoId: string | null) => v.etapas.filter((e) => e.galhoId === galhoId);
  for (const e of doLugar(null)) {
    lista.push({ e, caminho: null });
    for (const g of e.galhos) for (const x of doLugar(g.id)) lista.push({ e: x, caminho: g.titulo });
  }
  return lista;
}

function paraComparacao(v: Versao, setorDono: SetorMini): EtapaCmp[] {
  const usadas = new Map<string, number>();
  return emOrdem(v).map(({ e, caminho }) => {
    const sub = e.subprocesso;
    const decisao = e.tipo === "DECISAO";
    const propria = sub ? `sub:${sub.id}` : `${decisao ? "d" : "t"}:${normalizar(e.titulo).trim()}`;
    // Etapas de um caminho são pareadas dentro do mesmo caminho (pelo nome dele).
    const base = caminho ? `c:${normalizar(caminho).trim()}|${propria}` : propria;
    const n = (usadas.get(base) ?? 0) + 1;
    usadas.set(base, n);
    const setor = sub ? mini(sub.setor) : e.setor ? mini(e.setor) : setorDono;
    const titulo = sub?.titulo ?? e.titulo;
    return {
      chave: `${base}#${n}`,
      titulo: caminho ? `Caminho “${caminho}” › ${titulo}` : decisao ? `Bifurcação: ${titulo}` : titulo,
      sub: !!sub,
      setor,
      campos: {
        descricao: e.descricao,
        responsavel: e.responsavel,
        prazo: e.prazo,
        ferramentas: e.ferramentas,
        setor: setor.nome,
        caminhos: e.galhos.map((g) => g.titulo).join(" · "),
      },
      anexos: v.anexos.filter((a) => a.etapaId === e.id).map((a) => a.nome),
    };
  });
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
  const antes = paraComparacao(vDe, setorDono);
  const depois = paraComparacao(vPara, setorDono);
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
      ["Instruções gerais", vDe.instrucoes, vPara.instrucoes],
    ] as const
  ).filter(([, a, b]) => a.trim() !== b.trim());

  const anexosGeraisAntes = vDe.anexos.filter((a) => !a.etapaId).map((a) => a.nome);
  const anexosGeraisDepois = vPara.anexos.filter((a) => !a.etapaId).map((a) => a.nome);
  const anexosNovos = anexosGeraisDepois.filter((n) => !anexosGeraisAntes.includes(n));
  const anexosSairam = anexosGeraisAntes.filter((n) => !anexosGeraisDepois.includes(n));

  const rotuloStatus: Record<Status, string> = {
    igual: "",
    alterada: "Alterada",
    adicionada: "Nova",
    removida: "Saiu",
  };

  return (
    <>
      <div className="trilha">
        <Link href="/processos">Processos</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <Link href={`/processos/${p.id}?aba=historico`}>{p.codigo}</Link>
        <Icone nome="chevron-direita" tamanho={12} />
        <span>Comparar versões</span>
      </div>
      <div className="cabecalho-pagina">
        <div>
          <h1 className="titulo-pagina">
            O que <b>mudou</b>
          </h1>
          <span className="marcador" />
          <p className="apoio" style={{ marginTop: 12 }}>
            {p.titulo}
          </p>
        </div>
        <form className="grupo-botoes" method="get">
          <label className="suave" htmlFor="de">
            De
          </label>
          <select id="de" name="de" className="select" defaultValue={de} style={{ width: 90 }}>
            {p.versoes.map((v) => (
              <option key={v.numero} value={v.numero}>
                v{v.numero}
              </option>
            ))}
          </select>
          <label className="suave" htmlFor="para">
            para
          </label>
          <select id="para" name="para" className="select" defaultValue={para} style={{ width: 90 }}>
            {p.versoes.map((v) => (
              <option key={v.numero} value={v.numero}>
                v{v.numero}
              </option>
            ))}
          </select>
          <button className="btn btn-secundario">Comparar</button>
        </form>
      </div>

      <div className="grade grade-2" style={{ marginBottom: 22 }}>
        {[vDe, vPara].map((v, i) => (
          <div key={v.id} className="cartao cartao-corpo">
            <div className="rotulo">{i === 0 ? "Antes" : "Depois"}</div>
            <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>
              Versão {v.numero} {v.numero === p.versaoAtual && <span className="selo publico">Vigente</span>}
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
          <div className="grupo-botoes" style={{ marginBottom: 18 }}>
            <span className="selo publico">{resumo.adicionadas} etapas novas</span>
            <span className="selo exemplo">{resumo.alteradas} alteradas</span>
            <span className="selo" style={{ color: "var(--vermelho)" }}>
              {resumo.removidas} saíram
            </span>
          </div>

          <div className="cmp-colunas" style={{ marginBottom: 28 }}>
            <section>
              <h2 className="rotulo" style={{ marginBottom: 10 }}>
                Etapas na versão {de}
              </h2>
              {statusAntes.map(({ e, status }, i) => (
                <div key={e.chave} className="cmp-etapa" data-status={status} style={estiloSetor(e.setor.cor)}>
                  <div className="grupo-botoes" style={{ justifyContent: "space-between" }}>
                    <span className="cmp-titulo">
                      {i + 1}. {e.sub && <Icone nome="subprocesso" tamanho={14} />} {e.titulo}
                    </span>
                    {status !== "igual" && <span className="cmp-selo">{rotuloStatus[status]}</span>}
                  </div>
                  <ChipSetor setor={e.setor} />
                </div>
              ))}
              {!antes.length && <p className="suave">Sem etapas.</p>}
            </section>
            <section>
              <h2 className="rotulo" style={{ marginBottom: 10 }}>
                Etapas na versão {para}
              </h2>
              {statusDepois.map(({ e, status, campos }, i) => (
                <div key={e.chave} className="cmp-etapa" data-status={status} style={estiloSetor(e.setor.cor)}>
                  <div className="grupo-botoes" style={{ justifyContent: "space-between" }}>
                    <span className="cmp-titulo">
                      {i + 1}. {e.sub && <Icone nome="subprocesso" tamanho={14} />} {e.titulo}
                    </span>
                    {status !== "igual" && <span className="cmp-selo">{rotuloStatus[status]}</span>}
                  </div>
                  <ChipSetor setor={e.setor} />
                  {status === "alterada" && (
                    <div className="suave" style={{ marginTop: 6 }}>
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
              <h2 className="titulo-secao" style={{ marginBottom: 6 }}>
                Outras mudanças
              </h2>
              {camposGerais.map(([rotulo, a, b]) => (
                <div key={rotulo} className="cmp-campo">
                  <div>
                    <div className="rotulo">{rotulo} · antes</div>
                    <div className="antes">{a || "—"}</div>
                  </div>
                  <div>
                    <div className="rotulo">{rotulo} · depois</div>
                    <div className="depois">{b || "—"}</div>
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
