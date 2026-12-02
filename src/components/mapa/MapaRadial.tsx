import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { estiloSetor } from "@/lib/cores";
import type { Desenho } from "@/lib/mapa";
import type { SetorMini } from "@/lib/tipos";
import { ProcessosDoMapa } from "./ProcessosDoMapa";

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
  // Os nomes vão para o componente do balão como objeto: um Map não passa do servidor para o navegador.
  const nomes = Object.fromEntries([...nos].map(([id, no]) => [id, no.setor.nome]));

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

      <ProcessosDoMapa desenho={desenho} nomes={nomes} />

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
    </div>
  );
}
