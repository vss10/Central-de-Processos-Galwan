// Peças visuais simples, usadas tanto no servidor quanto no navegador.
import type { ReactNode } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { estiloSetor } from "@/lib/cores";
import { iniciais } from "@/lib/formatos";
import { chaveDaUrl } from "@/lib/imagens";
import type { ProcessoResumo, SetorMini, Visibilidade } from "@/lib/tipos";
import { Icone } from "./Icone";
import { ImagemPrint } from "./ImagemPrint";

export function ChipSetor({ setor, link = false }: { setor: Pick<SetorMini, "nome" | "cor" | "slug">; link?: boolean }) {
  if (link) {
    return (
      <Link href={`/setores/${setor.slug}`} className="chip-setor" style={estiloSetor(setor.cor)}>
        {setor.nome}
      </Link>
    );
  }
  return (
    <span className="chip-setor" style={estiloSetor(setor.cor)}>
      {setor.nome}
    </span>
  );
}

export function PontosSetores({ setores }: { setores: Pick<SetorMini, "id" | "nome" | "cor">[] }) {
  return (
    <span className="pontos-setores" title={`Passa por: ${setores.map((s) => s.nome).join(", ")}`}>
      {setores.map((s) => (
        <i key={s.id} style={estiloSetor(s.cor)} />
      ))}
    </span>
  );
}

export function Avatar({ nome, pequeno = false }: { nome: string; pequeno?: boolean }) {
  return (
    <span className={`avatar${pequeno ? " pequeno" : ""}`} aria-hidden>
      {iniciais(nome)}
    </span>
  );
}

export function SeloAcesso({
  visibilidade,
  compartilhado,
}: {
  visibilidade: Visibilidade | string;
  compartilhado: number;
}) {
  if (visibilidade === "PUBLICO") {
    return (
      <span className="selo publico">
        <Icone nome="globo" tamanho={13} /> Público
      </span>
    );
  }
  if (compartilhado > 0) {
    return (
      <span className="selo compartilhado">
        <Icone nome="compartilhar" tamanho={13} /> Compartilhado
      </span>
    );
  }
  return (
    <span className="selo">
      <Icone nome="cadeado" tamanho={13} /> Setor
    </span>
  );
}

export function MiniBlocos({ blocos }: { blocos: ProcessoResumo["blocos"] }) {
  if (!blocos.length) return null;
  return (
    <div className="mini-blocos" aria-hidden>
      {blocos.slice(0, 16).map((b, i) => (
        <i key={i} className={b.sub ? "sub" : undefined} style={estiloSetor(b.cor)} />
      ))}
    </div>
  );
}

export function CartaoProcesso({ p }: { p: ProcessoResumo }) {
  return (
    <Link href={`/processos/${p.id}`} className="cp" style={estiloSetor(p.setor.cor)}>
      <div className="cp-topo">
        <ChipSetor setor={p.setor} />
        <SeloAcesso visibilidade={p.visibilidade} compartilhado={p.compartilhadoCom.length} />
        {p.exemplo && <span className="selo exemplo">Exemplo</span>}
        {p.arquivado && <span className="selo arquivado">Arquivado</span>}
        <span className="codigo">{p.codigo}</span>
      </div>
      <h3 className="cp-titulo">{p.titulo}</h3>
      {p.resumo && <p className="cp-resumo">{p.resumo}</p>}
      <MiniBlocos blocos={p.blocos} />
      <div className="cp-rodape">
        <span className="selo versao">v{p.versao}</span>
        <span>
          {p.totalEtapas} {p.totalEtapas === 1 ? "etapa" : "etapas"}
          {p.setoresEnvolvidos.length > 1 && ` · ${p.setoresEnvolvidos.length} setores`}
        </span>
        <span className="pessoa">
          <Avatar nome={p.responsavel.nome} pequeno />
        </span>
      </div>
    </Link>
  );
}

export function Markdown({ texto }: { texto: string }) {
  if (!texto.trim()) return null;
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
          // Só prints guardados na Central; imagem de outro endereço não é carregada.
          img: ({ src, alt }) => {
            const chave = chaveDaUrl(src);
            return chave ? <ImagemPrint chave={chave} legenda={alt ?? ""} /> : <span className="suave">[imagem externa não exibida]</span>;
          },
        }}
      >
        {texto}
      </ReactMarkdown>
    </div>
  );
}

// Grafismo de faixas diagonais da marca (Branding Book 3.4.3).
export function Grafismo({ className = "grafismo" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 600 400" preserveAspectRatio="xMaxYMid slice" aria-hidden>
      <g fill="#002142">
        <polygon points="250,400 330,400 560,0 480,0" opacity="0.85" />
        <polygon points="390,400 470,400 700,0 620,0" opacity="0.85" />
        <polygon points="110,400 160,400 390,0 340,0" opacity="0.45" />
      </g>
      <rect x="0" y="392" width="90" height="8" fill="#a90a12" />
    </svg>
  );
}

export function Vazio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="vazio">
      <h3>{titulo}</h3>
      {children}
    </div>
  );
}
