"use client";

import { useState } from "react";
import { tamanhoArquivo } from "@/lib/formatos";
import { ROTULO_ANEXO, type AnexoView } from "@/lib/tipos";
import { Icone, type NomeIcone } from "./Icone";
import { Markdown } from "./basicos";
import { Modal } from "./Modal";

const ICONE_ANEXO: Record<AnexoView["tipo"], NomeIcone> = {
  SKILL: "skill",
  MODELO: "modelo",
  DOCUMENTO: "documento",
  LINK: "link",
};

const PODE_VER = /\.(md|markdown|txt|json|ya?ml|csv)$/i;

const LIMITE_PREVIA = 200_000;

// `origem`: de que etapa é cada anexo ("Etapa 2.3 · Gerar a minuta"), pelo id dele.
export function ListaAnexos({ anexos, vazio, origem }: { anexos: AnexoView[]; vazio?: string; origem?: Record<string, string> }) {
  const [vendo, setVendo] = useState<{ nome: string; texto: string; md: boolean } | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);

  if (!anexos.length) return vazio ? <p className="suave">{vazio}</p> : null;

  async function visualizar(a: AnexoView) {
    setAbrindo(a.id);
    let texto: string;
    try {
      const r = await fetch(`/api/anexos/${a.id}?ver=1`);
      texto = r.ok ? await r.text() : "Não foi possível abrir o arquivo. Use “Baixar” para obtê-lo.";
    } catch {
      texto = "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";
    } finally {
      setAbrindo(null);
    }
    // Arquivos muito grandes travariam a tela: mostra o começo e indica o download.
    if (texto.length > LIMITE_PREVIA) {
      texto = `${texto.slice(0, LIMITE_PREVIA)}\n\n[…] Arquivo grande: mostrando só o começo. Use “Baixar” para ver o arquivo inteiro.`;
    }
    setVendo({ nome: a.arquivoNome ?? a.nome, texto, md: /\.(md|markdown)$/i.test(a.arquivoNome ?? "") });
  }

  return (
    <>
      <ul className="anexos">
        {anexos.map((a) => (
          <li key={a.id} className="anexo" data-tipo={a.tipo}>
            <span className="anexo-icone">
              <Icone nome={ICONE_ANEXO[a.tipo]} />
            </span>
            <div className="anexo-info">
              {origem?.[a.id] && <div className="anexo-origem">{origem[a.id]}</div>}
              <div className="anexo-nome">{a.nome}</div>
              <div className="anexo-sub">
                {ROTULO_ANEXO[a.tipo]}
                {a.arquivoNome && ` · ${a.arquivoNome}`}
                {a.tamanho ? ` · ${tamanhoArquivo(a.tamanho)}` : ""}
              </div>
              {a.descricao && <div className="anexo-sub">{a.descricao}</div>}
            </div>
            <div className="grupo-botoes">
              {a.temArquivo && PODE_VER.test(a.arquivoNome ?? "") && (
                <button
                  type="button"
                  className="btn btn-fantasma btn-sm"
                  onClick={() => visualizar(a)}
                  disabled={abrindo === a.id}
                  aria-label={`Ver ${a.nome}`}
                >
                  <Icone nome="olho" tamanho={16} /> {abrindo === a.id ? "Abrindo…" : "Ver"}
                </button>
              )}
              {a.temArquivo && (
                <a className="btn btn-secundario btn-sm" href={`/api/anexos/${a.id}`}>
                  <Icone nome="baixar" tamanho={16} /> Baixar
                </a>
              )}
              {a.url && (
                <a className="btn btn-secundario btn-sm" href={a.url} target="_blank" rel="noreferrer noopener">
                  <Icone nome="link" tamanho={16} /> Abrir
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      {vendo && (
        <Modal titulo={vendo.nome} aoFechar={() => setVendo(null)} largo>
          {vendo.md ? <Markdown texto={vendo.texto} /> : <pre className="md">{vendo.texto}</pre>}
        </Modal>
      )}
    </>
  );
}
