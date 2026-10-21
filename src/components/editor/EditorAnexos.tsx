"use client";

import { useRef, useState } from "react";
import { tamanhoArquivo } from "@/lib/formatos";
import { ROTULO_ANEXO, type AnexoEntrada, type TipoAnexo } from "@/lib/tipos";
import { Icone } from "../Icone";

export type AnexoEd = AnexoEntrada & { enviando?: boolean; erro?: string };

export const novaChave = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function tipoPorNome(nome: string): TipoAnexo {
  if (/skill/i.test(nome) || /\.(skill|zip)$/i.test(nome)) return "SKILL";
  if (/\.(dotx|xltx|potx)$/i.test(nome) || /modelo|template|minuta/i.test(nome)) return "MODELO";
  return "DOCUMENTO";
}

async function enviar(arquivo: File) {
  const fd = new FormData();
  fd.append("arquivo", arquivo);
  const r = await fetch("/api/upload", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({ erro: "Falha no envio." }));
  if (!r.ok) throw new Error(j.erro ?? "Falha no envio.");
  return j as { chave: string; nome: string; mime: string; tamanho: number };
}

export function EditorAnexos({
  anexos,
  etapaChave,
  aoMudar,
  compacto = false,
}: {
  anexos: AnexoEd[];
  etapaChave: string | null;
  aoMudar: (atualizar: (todos: AnexoEd[]) => AnexoEd[]) => void;
  compacto?: boolean;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [sobre, setSobre] = useState(false);
  const meus = anexos.filter((a) => a.etapaChave === etapaChave);

  const atualizar = (chave: string, parcial: Partial<AnexoEd>) =>
    aoMudar((todos) => todos.map((a) => (a.chave === chave ? { ...a, ...parcial } : a)));

  function receber(arquivos: FileList | null) {
    if (!arquivos) return;
    for (const arquivo of Array.from(arquivos)) {
      const chave = novaChave();
      aoMudar((todos) => [
        ...todos,
        {
          chave,
          tipo: tipoPorNome(arquivo.name),
          nome: arquivo.name.replace(/\.[^.]+$/, ""),
          descricao: "",
          arquivo: null,
          arquivoNome: arquivo.name,
          mime: arquivo.type,
          tamanho: arquivo.size,
          url: null,
          etapaChave,
          enviando: true,
        },
      ]);
      enviar(arquivo)
        .then((r) => atualizar(chave, { arquivo: r.chave, mime: r.mime, tamanho: r.tamanho, enviando: false }))
        .catch((e: Error) => atualizar(chave, { enviando: false, erro: e.message }));
    }
  }

  function adicionarLink() {
    aoMudar((todos) => [
      ...todos,
      {
        chave: novaChave(),
        tipo: "LINK",
        nome: "",
        descricao: "",
        arquivo: null,
        arquivoNome: null,
        mime: null,
        tamanho: null,
        url: "https://",
        etapaChave,
      },
    ]);
  }

  return (
    <div className="pilha" style={{ gap: 10 }}>
      {meus.map((a) => (
        <div key={a.chave} className="anexo-editor">
          <select
            className="select"
            value={a.tipo}
            aria-label="Tipo de anexo"
            onChange={(e) => atualizar(a.chave, { tipo: e.target.value as TipoAnexo })}
          >
            {(Object.keys(ROTULO_ANEXO) as TipoAnexo[])
              .filter((t) => (a.arquivoNome ? t !== "LINK" : true))
              .map((t) => (
                <option key={t} value={t}>
                  {ROTULO_ANEXO[t]}
                </option>
              ))}
          </select>
          <div className="pilha" style={{ gap: 6 }}>
            <input
              className="input"
              placeholder="Nome (ex.: Skill de minuta de adesão)"
              aria-label="Nome do anexo"
              value={a.nome}
              onChange={(e) => atualizar(a.chave, { nome: e.target.value })}
            />
            {a.arquivoNome ? (
              <span className="arquivo-nome">
                <Icone nome="arquivo" tamanho={13} /> {a.arquivoNome} {a.tamanho ? `· ${tamanhoArquivo(a.tamanho)}` : ""}
                {a.enviando && " · enviando…"}
                {a.erro && <b style={{ color: "var(--vermelho)" }}> · {a.erro}</b>}
              </span>
            ) : (
              <input
                className="input"
                placeholder="https://"
                aria-label="Endereço do link"
                inputMode="url"
                value={a.url ?? ""}
                onChange={(e) => atualizar(a.chave, { url: e.target.value })}
              />
            )}
            {!compacto && (
              <input
                className="input"
                placeholder="Para que serve (opcional)"
                aria-label="Para que serve o anexo"
                value={a.descricao}
                onChange={(e) => atualizar(a.chave, { descricao: e.target.value })}
              />
            )}
          </div>
          <button
            type="button"
            className="btn btn-fantasma btn-icone btn-sm"
            aria-label="Remover anexo"
            onClick={() => aoMudar((todos) => todos.filter((x) => x.chave !== a.chave))}
          >
            <Icone nome="lixeira" tamanho={16} />
          </button>
        </div>
      ))}

      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 10 }}>
        <div
          className="soltar-arquivo"
          data-sobre={sobre}
          role="button"
          tabIndex={0}
          onClick={() => entrada.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && entrada.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setSobre(true);
          }}
          onDragLeave={() => setSobre(false)}
          onDrop={(e) => {
            e.preventDefault();
            setSobre(false);
            receber(e.dataTransfer.files);
          }}
        >
          <Icone nome="enviar" />
          <span>
            {compacto ? "Anexar arquivo" : "Arraste arquivos aqui ou clique para escolher"}
            <br />
            <small className="suave">Skills (.zip, .skill, SKILL.md), modelos, documentos · até 50 MB</small>
          </span>
        </div>
        <button type="button" className="btn btn-secundario" style={{ height: "auto" }} onClick={adicionarLink}>
          <Icone nome="link" tamanho={16} /> Link
        </button>
      </div>
      <input
        ref={entrada}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          receber(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
