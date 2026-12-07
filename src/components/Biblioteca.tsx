"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { estiloSetor } from "@/lib/cores";
import { enderecoDosSetores, passaPor, passaPorTodos, setoresDoEndereco } from "@/lib/filtro-setores";
import { normalizar, plural } from "@/lib/formatos";
import { juntarComE } from "@/lib/texto";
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
  setoresIniciais,
  esconderSetores = false,
}: {
  processos: ProcessoResumo[];
  setores: SetorMini[];
  usuarioId: string;
  setorUsuario: string;
  filtroInicial?: string;
  setoresIniciais?: string; // o ?setores= do endereço (slugs separados por vírgula)
  esconderSetores?: boolean;
}) {
  const [termo, setTermo] = useState("");
  const [filtro, setFiltro] = useState<Filtro>(
    FILTROS.some(([f]) => f === filtroInicial) ? (filtroInicial as Filtro) : "todos",
  );
  const [marcados, setMarcados] = useState<string[]>(() => setoresDoEndereco(setoresIniciais, setores));
  const [ordem, setOrdem] = useState<Ordem>("recentes");

  // Um setor marcado pelo endereço continua na lista mesmo sem processo, para poder ser desmarcado.
  const setoresDoFiltro = setores.filter((s) => marcados.includes(s.id) || processos.some((p) => passaPor(p, s.id)));
  const nomesMarcados = setores.filter((s) => marcados.includes(s.id)).map((s) => s.nome);

  function aplicarSetores(novos: string[]) {
    setMarcados(novos);
    // O endereço acompanha o filtro para o link poder ser enviado. O replaceState não recarrega a
    // página; os slugs só têm letras, números e hífen, então a vírgula vai sem codificar.
    const params = new URLSearchParams(window.location.search);
    params.delete("setores");
    const valor = enderecoDosSetores(novos, setores);
    const busca = [params.toString(), valor && `setores=${valor}`].filter(Boolean).join("&");
    window.history.replaceState(null, "", `${window.location.pathname}${busca ? `?${busca}` : ""}`);
  }

  const alternarSetor = (id: string) =>
    aplicarSetores(marcados.includes(id) ? marcados.filter((m) => m !== id) : [...marcados, id]);

  const lista = useMemo(() => {
    const t = normalizar(termo.trim());
    const partes = t ? t.split(/\s+/) : [];
    const filtrados = processos.filter((p) => {
      if (filtro === "arquivados" ? !p.arquivado : p.arquivado) return false;
      if (filtro === "setor" && p.setor.id !== setorUsuario) return false;
      if (filtro === "meus" && p.responsavel.id !== usuarioId) return false;
      if (filtro === "multi" && p.numeros.setores.length < 2) return false;
      if (!passaPorTodos(p, marcados)) return false;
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
  }, [processos, termo, filtro, marcados, ordem, setorUsuario, usuarioId]);

  return (
    <>
      <div className="barra-filtro biblioteca-filtro">
        <div className="campo-busca">
          <span className="campo-busca-icone">
            <Icone nome="busca" />
          </span>
          <input
            className="input"
            placeholder="Filtrar por título, código, palavra-chave ou responsável…"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            aria-label="Filtrar processos"
          />
        </div>
        <select className="select select-ordem" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)} aria-label="Ordenar">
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
      {!esconderSetores && (setoresDoFiltro.length > 1 || marcados.length > 0) && (
        <div className="filtros" role="group" aria-label="Setores por onde o processo passa">
          <span className="rotulo">Passa por</span>
          {setoresDoFiltro.map((s) => (
            <button
              key={s.id}
              type="button"
              className="filtro"
              style={estiloSetor(s.cor)}
              aria-pressed={marcados.includes(s.id)}
              onClick={() => alternarSetor(s.id)}
            >
              <span className="ponto" /> {s.nome}
            </button>
          ))}
          {marcados.length > 0 && (
            <button type="button" className="btn btn-fantasma btn-sm" onClick={() => aplicarSetores([])}>
              Limpar
            </button>
          )}
        </div>
      )}

      <p className="suave biblioteca-contagem">
        {marcados.length
          ? `${plural(lista.length, "processo passa", "processos passam")} por ${juntarComE(nomesMarcados)}`
          : plural(lista.length, "processo", "processos")}
      </p>

      {lista.length ? (
        <div className="grade grade-cartoes">
          {lista.map((p) => (
            <CartaoProcesso key={p.id} p={p} destaque={marcados} />
          ))}
        </div>
      ) : (
        <Vazio titulo="Nenhum processo encontrado.">
          <p>Ajuste os filtros ou documente um processo novo.</p>
          <Link href="/processos/novo" className="btn btn-primario">
            <Icone nome="mais" tamanho={16} /> Documentar processo
          </Link>
        </Vazio>
      )}
    </>
  );
}
