"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { tamanhoArquivo } from "@/lib/formatos";
import { Icone } from "./Icone";

// Envio do arquivo de importação. Se o arquivo tiver problemas, a lista inteira aparece de uma
// vez, com o lugar de cada um; se estiver certo, o editor abre com o rascunho.
export function ImportarProcesso() {
  const router = useRouter();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erros, setErros] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const caixaErros = useRef<HTMLDivElement>(null);

  // O foco vai para a lista assim que ela aparece: o leitor de tela lê os problemas, e quem usa
  // teclado segue dali.
  useEffect(() => {
    if (erros.length) caixaErros.current?.focus();
  }, [erros]);

  function escolher(f: File | null) {
    setArquivo(f);
    setErros([]);
  }

  function soltar(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setArrastando(false);
    const f = e.dataTransfer.files?.[0];
    if (f) escolher(f);
  }

  function mostrarErros(lista: string[]) {
    setErros(lista);
    setEnviando(false);
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!arquivo) return mostrarErros(["Escolha o arquivo de importação (.zip ou .json)."]);
    setEnviando(true);
    setErros([]);
    const dados = new FormData();
    dados.set("arquivo", arquivo);
    try {
      const r = await fetch("/api/importar", { method: "POST", body: dados });
      const corpo: { ok?: boolean; chave?: string; erros?: string[] } | null = await r.json().catch(() => null);
      if (r.ok && corpo?.ok && corpo.chave) {
        router.push(`/processos/importar/${corpo.chave}`);
        return;
      }
      mostrarErros(corpo?.erros?.length ? corpo.erros : ["Não foi possível importar agora. Tente de novo em instantes."]);
    } catch {
      mostrarErros(["Não foi possível falar com o servidor. Confira a conexão e tente de novo."]);
    }
  }

  return (
    <form className="cartao cartao-corpo importar-envio" onSubmit={enviar} noValidate>
      <h2 className="titulo-secao">Enviar o arquivo</h2>
      <label
        className="zona-arquivo"
        data-arrastando={arrastando || undefined}
        data-escolhido={arquivo ? true : undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setArrastando(true);
        }}
        onDragLeave={() => setArrastando(false)}
        onDrop={soltar}
      >
        <input
          type="file"
          className="sr-only"
          accept=".zip,.json,application/zip,application/json"
          aria-describedby="zona-arquivo-ajuda"
          onChange={(e) => escolher(e.target.files?.[0] ?? null)}
        />
        <Icone nome="importar" tamanho={22} />
        <span className="zona-arquivo-texto">
          {arquivo ? (
            <>
              <b>{arquivo.name}</b> · {tamanhoArquivo(arquivo.size)}
            </>
          ) : (
            <>
              <b>Escolha o arquivo</b> ou arraste para cá
            </>
          )}
        </span>
        <span id="zona-arquivo-ajuda" className="suave">
          {arquivo ? "Para trocar, escolha outro arquivo." : ".zip com o processo.json e os arquivos, ou só o processo.json. Até 50 MB."}
        </span>
      </label>

      {erros.length > 0 && (
        <div ref={caixaErros} tabIndex={-1} className="aviso erro importar-erros" role="alert">
          <Icone nome="alerta" tamanho={18} />
          <div>
            <p>
              <b>{erros.length === 1 ? "Não deu para importar:" : `Não deu para importar. Corrija estes ${erros.length} pontos no arquivo e envie de novo:`}</b>
            </p>
            <ul>
              {erros.map((erro, i) => (
                <li key={i}>{erro}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="grupo-botoes">
        <button type="submit" className="btn btn-primario" disabled={enviando}>
          <Icone nome="importar" tamanho={16} /> {enviando ? "Conferindo o arquivo…" : "Importar e revisar"}
        </button>
      </div>
    </form>
  );
}
