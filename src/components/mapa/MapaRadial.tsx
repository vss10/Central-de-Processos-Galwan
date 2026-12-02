import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { estiloSetor } from "@/lib/cores";
import { codigosVisiveis, type Desenho } from "@/lib/mapa";
import type { SetorMini } from "@/lib/tipos";

export type NoDoMapa = { setor: SetorMini; resumo: string; meu?: boolean };

// O quadro do desenho (em unidades) escala com a largura da página; caixas e códigos são HTML
// posicionado em porcentagem do quadro, e as linhas, um SVG com o mesmo quadro por baixo.
export function MapaRadial({
  desenho,
  nos,
  centro,
  estiloCentro,
  rotulo,
}: {
  desenho: Desenho;
  nos: Map<string, NoDoMapa>;
  centro: ReactNode;
  estiloCentro?: CSSProperties;
  rotulo: string;
}) {
  const { largura, altura } = desenho;
  const em = (p: { x: number; y: number }) => ({ left: `${(p.x / largura) * 100}%`, top: `${(p.y / altura) * 100}%` });
  const nome = (id: string) => nos.get(id)?.setor.nome ?? "";

  return (
    <div className="mapa" role="group" aria-label={rotulo} style={{ aspectRatio: `${largura} / ${altura}` }}>
      <svg className="mapa-linhas" viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" aria-hidden>
        {desenho.raios.map((r) => (
          <line key={r.id} className="mapa-raio" x1={r.de.x} y1={r.de.y} x2={r.para.x} y2={r.para.y} />
        ))}
        {desenho.ligacoes.map((l) => (
          <path key={`${l.a}|${l.b}`} className="mapa-ligacao" d={l.caminho} />
        ))}
      </svg>

      <div className="mapa-centro" data-setor={estiloCentro ? "" : undefined} style={{ ...em(desenho.centro), ...estiloCentro }}>
        {centro}
      </div>

      {desenho.nos.map((p) => {
        const no = nos.get(p.id);
        if (!no) return null;
        return (
          <Link
            key={p.id}
            href={`/setores/${no.setor.slug}`}
            className="mapa-no"
            data-meu={no.meu || undefined}
            style={{ ...em(p), ...estiloSetor(no.setor.cor) }}
          >
            {no.meu && <span className="mapa-meu">seu setor</span>}
            <span className="mapa-no-nome">{no.setor.nome}</span>
            <span className="mapa-no-resumo">{no.resumo}</span>
          </Link>
        );
      })}

      {desenho.ligacoes.map((l) => (
        <div key={`${l.a}|${l.b}`} className="mapa-codigos" style={em(l.rotulo)}>
          {l.processos.slice(0, codigosVisiveis(l.processos.length)).map((p) => (
            <Link
              key={p.id}
              href={`/processos/${p.id}`}
              className="mapa-codigo"
              title={p.titulo}
              aria-label={`${p.codigo}, ${p.titulo}: passa por ${nome(l.a)} e ${nome(l.b)}`}
            >
              {p.codigo}
            </Link>
          ))}
          {l.processos.length > codigosVisiveis(l.processos.length) && (
            <Link
              href="/processos?filtro=multi"
              className="mapa-codigo mapa-codigo-mais"
              aria-label={`Mais ${l.processos.length - codigosVisiveis(l.processos.length)} processos entre ${nome(l.a)} e ${nome(l.b)}`}
            >
              +{l.processos.length - codigosVisiveis(l.processos.length)}
            </Link>
          )}
        </div>
      ))}
    </div>
  );
}
