"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { estiloSetor } from "@/lib/cores";
import { normalizar } from "@/lib/formatos";
import type { ProcessoResumo, SetorMini } from "@/lib/tipos";
import { Icone } from "./Icone";
import { CartaoProcesso, Vazio } from "./basicos";

type Filtro = "todos" | "setor" | "meus" | "multi" | "arquivados";
type Ordem = "recentes" | "titulo" | "codigo";

const FILTROS: [Filtro, string][] = [
  ["todos", "Todos"],
  ["setor", "Do meu setor"],
  ["meus", "Sob minha responsabilidade"],
  ["multi", "Passam por vários setores"],
  ["arquivados", "Arquivados"],
];

export function Biblioteca({
  processos,
  setores,
  usuarioId,
  setorUsuario,
  filtroInicial,
  esconderSetores = false,
}: {
  processos: ProcessoResumo[];
  setores: SetorMini[];
  usuarioId: string;
  setorUsuario: string;
  filtroInicial?: string;
  esconderSetores?: boolean;
}) {
  const [termo, setTermo] = useState("");
  const [filtro, setFiltro] = useState<Filtro>(
    FILTROS.some(([f]) => f === filtroInicial) ? (filtroInicial as Filtro) : "todos",
  );
  const [setor, setSetor] = useState<string | null>(null);
  const [ordem, setOrdem] = useState<Ordem>("recentes");

  const setoresComProcessos = setores.filter((s) => processos.some((p) => p.setor.id === s.id));

  const lista = useMemo(() => {
    const t = normalizar(termo.trim());
    const partes = t ? t.split(/\s+/) : [];
    const filtrados = processos.filter((p) => {
      if (filtro === "arquivados" ? !p.arquivado : p.arquivado) return false;
      if (filtro === "setor" && p.setor.id !== setorUsuario) return false;
      if (filtro === "meus" && p.responsavel.id !== usuarioId) return false;
      if (filtro === "multi" && p.setoresEnvolvidos.length < 2) return false;
      if (setor && p.setor.id !== setor) return false;
      if (partes.length) {
        const alvo = normalizar(`${p.codigo} ${p.titulo} ${p.resumo} ${p.tags.join(" ")} ${p.responsavel.nome}`);
        if (!partes.every((x) => alvo.includes(x))) return false;
      }
      return true;
    });
    return filtrados.sort((a, b) =>
      ordem === "titulo"
        ? a.titulo.localeCompare(b.titulo, "pt-BR")
        : ordem === "codigo"
          ? a.codigo.localeCompare(b.codigo, "pt-BR", { numeric: true })
          : b.atualizadoEm.localeCompare(a.atualizadoEm),
    );
  }, [processos, termo, filtro, setor, ordem, setorUsuario, usuarioId]);

  return (
    <>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <div style={{ position: "relative", flex: "1 1 320px" }}>
          <span style={{ position: "absolute", left: 12, top: 11, color: "var(--ink-soft)" }}>
            <Icone nome="busca" />
          </span>
          <input
            className="input"
            style={{ paddingLeft: 40 }}
            placeholder="Filtrar por título, código, palavra-chave ou responsável…"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            aria-label="Filtrar processos"
          />
        </div>
        <select className="select" style={{ width: 200 }} value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} aria-label="Ordenar">
          <option value="recentes">Mais recentes</option>
          <option value="titulo">Título (A–Z)</option>
          <option value="codigo">Código</option>
        </select>
      </div>

      <div className="filtros">
        {FILTROS.map(([f, rotulo]) => (
          <button key={f} type="button" className="filtro" aria-pressed={filtro === f} onClick={() => setFiltro(f)}>
            {rotulo}
          </button>
        ))}
      </div>
      {!esconderSetores && setoresComProcessos.length > 1 && (
        <div className="filtros">
          <span className="rotulo" style={{ marginRight: 4 }}>
            Setor
          </span>
          {setoresComProcessos.map((s) => (
            <button
              key={s.id}
              type="button"
              className="filtro"
              style={estiloSetor(s.cor)}
              aria-pressed={setor === s.id}
              onClick={() => setSetor(setor === s.id ? null : s.id)}
            >
              <span className="ponto" /> {s.nome}
            </button>
          ))}
        </div>
      )}

      <p className="suave" style={{ marginBottom: 14 }}>
        {lista.length} {lista.length === 1 ? "processo" : "processos"}
      </p>

      {lista.length ? (
        <div className="grade grade-cartoes">
          {lista.map((p) => (
            <CartaoProcesso key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <Vazio titulo="Nenhum processo encontrado.">
          <p>Ajuste os filtros ou documente um processo novo.</p>
          <Link href="/processos/novo" className="btn btn-primario" style={{ marginTop: 8 }}>
            <Icone nome="mais" tamanho={16} /> Documentar processo
          </Link>
        </Vazio>
      )}
    </>
  );
}
