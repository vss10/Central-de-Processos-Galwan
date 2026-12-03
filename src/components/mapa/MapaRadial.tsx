import type { CSSProperties, ReactNode } from "react";
import type { Desenho } from "@/lib/mapa";
import type { SetorMini } from "@/lib/tipos";
import { ProcessosDoMapa } from "./ProcessosDoMapa";
import { ZoomDoMapa } from "./ZoomDoMapa";

export type NoDoMapa = { setor: SetorMini; resumo: string; meu?: boolean };

// O quadro do desenho (em unidades) escala com a largura da página; caixas e códigos são HTML
// posicionado em porcentagem do quadro, e as linhas, SVGs com o mesmo quadro por baixo. Aqui fica o
// que não reage ao mouse (os raios claros e o centro); o resto está em ProcessosDoMapa. Com `zoom`
// (o Início), o mapa fica dentro do ZoomDoMapa.
export function MapaRadial({
  desenho,
  nos,
  centro,
  estiloCentro,
  rotulo,
  zoom = false,
}: {
  desenho: Desenho;
  nos: Map<string, NoDoMapa>;
  centro: ReactNode;
  estiloCentro?: CSSProperties;
  rotulo: string;
  zoom?: boolean;
}) {
  const { largura, altura } = desenho;
  const em = (p: { x: number; y: number }) => ({ left: `${(p.x / largura) * 100}%`, top: `${(p.y / altura) * 100}%` });

  const mapa = (
    <div className="mapa" role="group" aria-label={rotulo} style={{ aspectRatio: `${largura} / ${altura}` }}>
      <svg className="mapa-linhas" viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" aria-hidden>
        {desenho.raios.map((r) => (
          <line key={r.id} className="mapa-raio" x1={r.de.x} y1={r.de.y} x2={r.para.x} y2={r.para.y} />
        ))}
      </svg>

      {/* Os setores vão como objeto: um Map não passa do servidor para o navegador. */}
      <ProcessosDoMapa desenho={desenho} setores={Object.fromEntries(nos)} />

      <div className="mapa-centro" data-setor={estiloCentro ? "" : undefined} style={{ ...em(desenho.centro), ...estiloCentro }}>
        {centro}
      </div>
    </div>
  );
  return zoom ? <ZoomDoMapa proporcao={largura / altura}>{mapa}</ZoomDoMapa> : mapa;
}
