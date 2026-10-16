"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { estiloSetor } from "@/lib/cores";
import { normalizar } from "@/lib/formatos";
import type { SetorMini } from "@/lib/tipos";
import { Icone } from "./Icone";
import { PontosSetores } from "./basicos";

export type ItemBusca = {
  id: string;
  codigo: string;
  titulo: string;
  resumo: string;
  tags: string[];
  setor: SetorMini;
  arquivado: boolean;
  totalEtapas: number;
  totalSubprocessos: number;
  setoresEnvolvidos: SetorMini[];
  versao: number;
  blocos: { cor: string; sub: boolean }[];
};

let cache: ItemBusca[] | null = null;

export async function carregarItensBusca(forcar = false): Promise<ItemBusca[]> {
  if (cache && !forcar) return cache;
  const r = await fetch("/api/busca", { cache: "no-store" });
  cache = r.ok ? await r.json() : [];
  return cache ?? [];
}

export function filtrarItens(itens: ItemBusca[], termo: string) {
  const t = normalizar(termo.trim());
  if (!t) return itens;
  const partes = t.split(/\s+/);
  return itens
    .map((p) => {
      const alvo = normalizar(`${p.codigo} ${p.titulo} ${p.resumo} ${p.tags.join(" ")} ${p.setor.nome}`);
      if (!partes.every((x) => alvo.includes(x))) return null;
      const peso = normalizar(p.titulo).startsWith(t) ? 0 : normalizar(p.titulo).includes(t) ? 1 : 2;
      return { p, peso };
    })
    .filter((x): x is { p: ItemBusca; peso: number } => !!x)
    .sort((a, b) => a.peso - b.peso)
    .map((x) => x.p);
}

export function BuscaRapida({ aoFechar }: { aoFechar: () => void }) {
  const router = useRouter();
  const [itens, setItens] = useState<ItemBusca[] | null>(null);
  const [termo, setTermo] = useState("");
  const [ativo, setAtivo] = useState(0);
  const lista = useRef<HTMLUListElement>(null);

  useEffect(() => {
    carregarItensBusca(true).then(setItens);
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const resultados = useMemo(() => filtrarItens(itens ?? [], termo).slice(0, 30), [itens, termo]);

  useEffect(() => setAtivo(0), [termo]);
  useEffect(() => {
    lista.current?.querySelector(`[data-ativo="true"]`)?.scrollIntoView({ block: "nearest" });
  }, [ativo]);

  function abrir(id: string) {
    aoFechar();
    router.push(`/processos/${id}`);
  }

  function teclado(e: React.KeyboardEvent) {
    if (e.key === "Escape") aoFechar();
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setAtivo((a) => Math.min(a + 1, resultados.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && resultados[ativo]) abrir(resultados[ativo].id);
  }

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div className="modal largo paleta-busca" role="dialog" aria-modal="true" aria-label="Buscar processos">
        <div className="paleta-campo">
          <Icone nome="busca" />
          <input
            className="input"
            autoFocus
            placeholder="Buscar por título, código, setor ou assunto…"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            onKeyDown={teclado}
            aria-label="Buscar"
          />
        </div>
        <ul className="paleta-lista" ref={lista} role="listbox">
          {resultados.map((p, i) => (
            <li
              key={p.id}
              role="option"
              aria-selected={i === ativo}
              className="paleta-item"
              data-ativo={i === ativo}
              style={estiloSetor(p.setor.cor)}
              onMouseEnter={() => setAtivo(i)}
              onClick={() => abrir(p.id)}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="paleta-item-titulo">{p.titulo}</div>
                <div className="suave">
                  {p.codigo} · {p.setor.nome} · {p.totalEtapas} etapas{p.arquivado ? " · arquivado" : ""}
                </div>
              </div>
              <PontosSetores setores={p.setoresEnvolvidos} />
              <Icone nome="chevron-direita" tamanho={16} />
            </li>
          ))}
          {!resultados.length && (
            <li className="vazio" style={{ border: "none" }}>
              {itens ? "Nenhum processo encontrado." : "Carregando…"}
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
