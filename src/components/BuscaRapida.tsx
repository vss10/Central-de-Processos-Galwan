"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { estiloSetor } from "@/lib/cores";
import { normalizar } from "@/lib/formatos";
import { partesRealce, trechoEmVolta } from "@/lib/texto";
import type { NumerosProcesso, SetorMini } from "@/lib/tipos";
import { Icone } from "./Icone";
import { ContagemProcesso, FaixaPercurso } from "./basicos";
import { podeSair } from "./saidaProtegida";
import { useCamada } from "./useCamada";

export type ItemBusca = {
  id: string;
  codigo: string;
  titulo: string;
  resumo: string;
  tags: string[];
  setor: SetorMini;
  arquivado: boolean;
  versao: number;
  numeros: NumerosProcesso;
  restrito: boolean;
};

let cache: ItemBusca[] | null = null;

export async function carregarItensBusca(forcar = false): Promise<ItemBusca[]> {
  if (cache && !forcar) return cache;
  const r = await fetch("/api/busca", { cache: "no-store" });
  if (!r.ok) throw new Error(`Busca indisponível (${r.status})`);
  cache = (await r.json()) as ItemBusca[];
  return cache;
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

// O termo buscado em destaque, para a pessoa ver por que o resultado apareceu.
function Realce({ texto, termos }: { texto: string; termos: string[] }) {
  return (
    <>
      {partesRealce(texto, termos).map((p, i) =>
        p.realce ? (
          <mark key={i} className="realce">
            {p.texto}
          </mark>
        ) : (
          p.texto
        ),
      )}
    </>
  );
}

const temRealce = (texto: string, termos: string[]) => partesRealce(texto, termos).some((x) => x.realce);

// O termo que não está no título costuma estar no resumo: mostra o pedaço do resumo em volta dele.
// Se estiver só nas palavras-chave, mostra as que bateram.
function TrechoDoResultado({ p, termos }: { p: ItemBusca; termos: string[] }) {
  if (!termos.length || temRealce(p.titulo, termos)) return null;
  const trecho = trechoEmVolta(p.resumo, termos);
  const tags = trecho ? [] : p.tags.filter((t) => temRealce(t, termos));
  if (!trecho && !tags.length) return null;
  return (
    <div className="paleta-item-trecho">
      {trecho ? (
        <Realce texto={trecho} termos={termos} />
      ) : (
        <>
          {tags.length === 1 ? "Palavra-chave: " : "Palavras-chave: "}
          {tags.map((t, i) => (
            <span key={t}>
              {i > 0 && ", "}
              <Realce texto={t} termos={termos} />
            </span>
          ))}
        </>
      )}
    </div>
  );
}

export function BuscaRapida({ aoFechar }: { aoFechar: () => void }) {
  const router = useRouter();
  const [itens, setItens] = useState<ItemBusca[] | null>(null);
  const [termo, setTermo] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [falhou, setFalhou] = useState(false);
  const lista = useRef<HTMLUListElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  useCamada(caixa, aoFechar);

  useEffect(() => {
    // Abre na hora com o que já foi carregado e atualiza em seguida.
    if (cache) setItens(cache);
    carregarItensBusca(true)
      .then(setItens)
      .catch(() => setFalhou(true));
  }, []);

  const resultados = useMemo(() => filtrarItens(itens ?? [], termo).slice(0, 30), [itens, termo]);
  const termos = termo.trim().split(/\s+/).filter(Boolean);
  const carregando = !itens && !falhou;
  const semResultado = !!itens && !resultados.length;
  // Fora da lista: um listbox só pode ter opções. A região viva fica sempre na tela, para o leitor
  // de tela ouvir cada troca de estado.
  const estado = !itens
    ? falhou
      ? "Não foi possível carregar a busca. Confira a conexão e tente de novo."
      : "Carregando…"
    : semResultado
      ? termo.trim()
        ? `Nenhum processo encontrado para “${termo.trim()}”.`
        : "Nenhum processo por aqui ainda."
      : "";

  useEffect(() => setAtivo(0), [termo]);
  useEffect(() => {
    lista.current?.querySelector(`[data-ativo="true"]`)?.scrollIntoView({ block: "nearest" });
  }, [ativo]);

  function ir(href: string) {
    if (!podeSair()) return;
    aoFechar();
    router.push(href);
  }
  const abrir = (id: string) => ir(`/processos/${id}`);

  function teclado(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAtivo((a) => Math.min(a + 1, resultados.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAtivo((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && resultados[ativo]) abrir(resultados[ativo].id);
  }

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <div ref={caixa} className="modal largo paleta-busca" role="dialog" aria-modal="true" aria-label="Buscar processos">
        <div className="paleta-campo">
          <Icone nome="busca" />
          <input
            className="input"
            placeholder="Buscar por título, código, setor ou assunto…"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            onKeyDown={teclado}
            aria-label="Buscar"
            role="combobox"
            aria-expanded="true"
            aria-controls="busca-resultados"
            aria-autocomplete="list"
            aria-activedescendant={resultados[ativo] ? `busca-op-${resultados[ativo].id}` : undefined}
          />
        </div>
        <ul className="paleta-lista" ref={lista} role="listbox" id="busca-resultados" aria-label="Resultados">
          {resultados.map((p, i) => (
            <li
              key={p.id}
              id={`busca-op-${p.id}`}
              role="option"
              aria-selected={i === ativo}
              className="paleta-item"
              data-ativo={i === ativo}
              style={estiloSetor(p.setor.cor)}
              onMouseEnter={() => setAtivo(i)}
              onClick={() => abrir(p.id)}
            >
              <div className="paleta-item-texto">
                <div className="paleta-item-titulo">
                  <Realce texto={p.titulo} termos={termos} />
                </div>
                <div className="suave">
                  <Realce texto={p.codigo} termos={termos} /> · <Realce texto={p.setor.nome} termos={termos} /> ·{" "}
                  {p.restrito ? (
                    <span className="paleta-sem-acesso">
                      <Icone nome="cadeado" tamanho={12} /> sem acesso
                    </span>
                  ) : (
                    <ContagemProcesso numeros={p.numeros} />
                  )}
                  {p.arquivado ? " · arquivado" : ""}
                </div>
                <TrechoDoResultado p={p} termos={termos} />
              </div>
              <span className="paleta-faixa">
                <FaixaPercurso variante="fina" trechos={p.numeros.trechos} />
              </span>
              <Icone nome="chevron-direita" tamanho={16} />
            </li>
          ))}
        </ul>
        {carregando && (
          <div className="paleta-esqueletos" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="paleta-esqueleto">
                <span className="esqueleto" />
                <span className="esqueleto" />
              </div>
            ))}
          </div>
        )}
        <div className={estado && !carregando ? "vazio paleta-vazio" : undefined}>
          <p role="status" className={carregando ? "sr-only" : undefined}>
            {estado}
          </p>
          {semResultado && (
            <span className="grupo-botoes">
              <button type="button" className="btn btn-secundario btn-sm" onClick={() => ir("/processos")}>
                Ver todos os processos
              </button>
              <button type="button" className="btn btn-primario btn-sm" onClick={() => ir("/processos/novo")}>
                <Icone nome="mais" tamanho={16} /> Documentar processo
              </button>
            </span>
          )}
        </div>
        <div className="paleta-rodape suave" aria-hidden>
          <span>
            <kbd className="tecla">↑</kbd> <kbd className="tecla">↓</kbd> navegar
          </span>
          <span>
            <kbd className="tecla">Enter</kbd> abrir
          </span>
          <span>
            <kbd className="tecla">Esc</kbd> fechar
          </span>
        </div>
      </div>
    </div>
  );
}
