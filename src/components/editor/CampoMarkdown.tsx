"use client";

// Campo de instruções com prints: o texto aparece em trechos e cada print aparece como imagem,
// com legenda e o botão de marcar. Por baixo o valor continua sendo Markdown (veja lib/blocos.ts).
import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { dividir, inserirEm, juntar, limparLegenda, normalizar, type Bloco } from "@/lib/blocos";
import { MIMES_IMAGEM, TAMANHO_MAXIMO_IMAGEM, urlImagem } from "@/lib/imagens";
import { Icone } from "../Icone";
import { Markdown } from "../basicos";
import { MarcarPrint } from "./MarcarPrint";

const novoId = () => Math.random().toString(36).slice(2, 10);

async function enviarPrint(arquivo: Blob) {
  const tipo = arquivo.type || "image/png";
  const extensao = tipo === "image/jpeg" ? "jpg" : tipo.split("/")[1];
  const fd = new FormData();
  fd.append("arquivo", new File([arquivo], `print.${extensao}`, { type: tipo }));
  const r = await fetch("/api/upload", { method: "POST", body: fd });
  const j = await r.json().catch(() => ({ erro: "Falha no envio do print." }));
  if (!r.ok) throw new Error(j.erro ?? "Falha no envio do print.");
  return (j as { chave: string }).chave;
}

const imagensDe = (lista: FileList) => [...lista].filter((a) => a.type.startsWith("image/"));

export function CampoMarkdown({
  rotulo,
  ajuda,
  valor,
  aoMudar,
  placeholder,
  linhas = 5,
}: {
  rotulo: string;
  ajuda?: string;
  valor: string;
  aoMudar: (v: string) => void;
  placeholder?: string;
  linhas?: number;
}) {
  const id = useId();
  const [previa, setPrevia] = useState(false);
  const [blocos, setBlocos] = useState<Bloco[]>(() => dividir(valor, novoId));
  const [aviso, setAviso] = useState<string | null>(null);
  const [marcando, setMarcando] = useState<{ id: string; chave: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const ultimoFoco = useRef<{ id: string; pos: number } | null>(null);

  // Os envios terminam depois que a pessoa pode ter seguido escrevendo: toda mudança parte
  // da versão mais recente dos blocos, não da que existia quando o print foi colado.
  const atuais = useRef(blocos);
  const ultimoValor = useRef(valor);
  useEffect(() => {
    // Valor trocado por fora (ex.: desfazer a remoção de uma etapa): recomeça a partir dele.
    if (valor === ultimoValor.current) return;
    ultimoValor.current = valor;
    atuais.current = dividir(valor, novoId);
    setBlocos(atuais.current);
  }, [valor]);

  function aplicar(mudar: (bs: Bloco[]) => Bloco[]) {
    const novos = normalizar(mudar(atuais.current), novoId);
    atuais.current = novos;
    setBlocos(novos);
    ultimoValor.current = juntar(novos);
    aoMudar(ultimoValor.current);
  }

  function inserirPrints(arquivos: File[], lugar = ultimoFoco.current) {
    const recusados = arquivos.filter((a) => !MIMES_IMAGEM.includes(a.type) || a.size > TAMANHO_MAXIMO_IMAGEM);
    const aceitos = arquivos.filter((a) => !recusados.includes(a));
    setAviso(recusados.length ? "Use imagens PNG, JPG, WebP ou GIF de até 10 MB." : null);
    if (!aceitos.length) return;

    const temporarios = aceitos.map((a) => ({ id: novoId(), tipo: "enviando" as const, previa: URL.createObjectURL(a) }));
    const ultimoTexto = [...atuais.current].reverse().find((b) => b.tipo === "texto");
    const destino = lugar && atuais.current.some((b) => b.id === lugar.id) ? lugar : { id: ultimoTexto?.id ?? "", pos: Infinity };
    aplicar((bs) => inserirEm(bs, destino.id, destino.pos, temporarios, novoId));
    ultimoFoco.current = null;

    temporarios.forEach((t, i) => {
      enviarPrint(aceitos[i])
        .then((chave) => aplicar((bs) => bs.map((b) => (b.id === t.id ? { id: b.id, tipo: "print", chave, legenda: "" } : b))))
        .catch((erro: Error) => {
          aplicar((bs) => bs.filter((b) => b.id !== t.id));
          setAviso(erro.message);
        })
        .finally(() => URL.revokeObjectURL(t.previa));
    });
  }

  async function salvarMarcacoes(idBloco: string, imagem: Blob) {
    const chave = await enviarPrint(imagem);
    aplicar((bs) => bs.map((b) => (b.id === idBloco && b.tipo === "print" ? { ...b, chave } : b)));
    setMarcando(null);
  }

  const primeiroTexto = blocos[0]?.id;

  return (
    <div className="campo">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <label htmlFor={previa ? undefined : `${id}-${primeiroTexto}`} id={`${id}-rotulo`} className="campo-rotulo" style={{ fontSize: 13, fontWeight: 600 }}>
          {rotulo}
        </label>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {!previa && (
            <button type="button" className="btn btn-fantasma btn-sm" style={{ height: 30 }} onClick={() => entrada.current?.click()}>
              <Icone nome="imagem" tamanho={15} /> Inserir print
            </button>
          )}
          <div className="visoes" style={{ padding: 2 }}>
            <button type="button" className="visao" style={{ height: 26, fontSize: 12 }} aria-pressed={!previa} onClick={() => setPrevia(false)}>
              Escrever
            </button>
            <button type="button" className="visao" style={{ height: 26, fontSize: 12 }} aria-pressed={previa} onClick={() => setPrevia(true)}>
              Visualizar
            </button>
          </div>
        </div>
      </div>

      {previa ? (
        <div className="input" role="region" aria-labelledby={`${id}-rotulo`} style={{ minHeight: linhas * 24 + 18, padding: "10px 14px" }}>
          {valor.trim() ? <Markdown texto={valor} /> : <span className="suave">Nada escrito ainda.</span>}
        </div>
      ) : (
        <div className="editor-blocos">
          {blocos.map((b, i) =>
            b.tipo === "texto" ? (
              <TrechoTexto
                key={b.id}
                id={`${id}-${b.id}`}
                texto={b.texto}
                linhas={blocos.length === 1 ? linhas : 2}
                placeholder={i === 0 ? placeholder : "Continue escrevendo aqui…"}
                aoMudar={(texto) => aplicar((bs) => bs.map((x) => (x.id === b.id ? { ...x, texto } : x)))}
                aoPosicionar={(pos) => (ultimoFoco.current = { id: b.id, pos })}
                aoColarImagens={(imagens, pos) => inserirPrints(imagens, { id: b.id, pos })}
              />
            ) : (
              <div key={b.id} className="bloco-print" data-enviando={b.tipo === "enviando" || undefined}>
                <div className="bloco-print-imagem">
                  <img src={b.tipo === "print" ? urlImagem(b.chave) : b.previa} alt={b.tipo === "print" ? b.legenda : "Print sendo enviado"} />
                  {b.tipo === "enviando" && <span className="bloco-print-status">Enviando print…</span>}
                </div>
                {b.tipo === "print" && (
                  <div className="bloco-print-barra">
                    <input
                      className="input"
                      aria-label="Legenda do print"
                      placeholder="Legenda (opcional) — ex.: Botão Salvar, no canto inferior"
                      value={b.legenda}
                      onChange={(e) => aplicar((bs) => bs.map((x) => (x.id === b.id ? { ...x, legenda: limparLegenda(e.target.value) } : x)))}
                    />
                    <button type="button" className="btn btn-secundario btn-sm" onClick={() => setMarcando({ id: b.id, chave: b.chave })}>
                      <Icone nome="editar" tamanho={15} /> Marcar
                    </button>
                    <button type="button" className="btn btn-fantasma btn-sm" onClick={() => aplicar((bs) => bs.filter((x) => x.id !== b.id))}>
                      <Icone nome="lixeira" tamanho={15} /> Remover
                    </button>
                  </div>
                )}
              </div>
            ),
          )}
        </div>
      )}

      <input
        ref={entrada}
        type="file"
        accept={MIMES_IMAGEM.join(",")}
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) inserirPrints([...e.target.files]);
          e.target.value = "";
        }}
      />
      {aviso && (
        <span className="campo-ajuda" role="alert" style={{ color: "var(--vermelho)" }}>
          {aviso}
        </span>
      )}
      {!previa && (
        <span className="campo-ajuda">
          Para mostrar uma tela: tire um print (Win+Shift+S) e cole com Ctrl+V onde ele deve aparecer. Depois use “Marcar” para destacar o
          que deve ser clicado ou preenchido.
        </span>
      )}
      {ajuda && <span className="campo-ajuda">{ajuda}</span>}

      {marcando && (
        <MarcarPrint
          src={urlImagem(marcando.chave)}
          aoSalvar={(imagem) => salvarMarcacoes(marcando.id, imagem)}
          aoFechar={() => setMarcando(null)}
        />
      )}
    </div>
  );
}

function TrechoTexto({
  id,
  texto,
  linhas,
  placeholder,
  aoMudar,
  aoPosicionar,
  aoColarImagens,
}: {
  id: string;
  texto: string;
  linhas: number;
  placeholder?: string;
  aoMudar: (texto: string) => void;
  aoPosicionar: (pos: number) => void;
  aoColarImagens: (imagens: File[], pos: number) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Cresce com o conteúdo, para o texto e os prints formarem uma leitura contínua.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [texto]);

  return (
    <textarea
      ref={ref}
      id={id}
      className="trecho-texto"
      rows={linhas}
      value={texto}
      placeholder={placeholder}
      onChange={(e) => aoMudar(e.target.value)}
      onSelect={(e) => aoPosicionar(e.currentTarget.selectionStart)}
      onPaste={(e: ClipboardEvent<HTMLTextAreaElement>) => {
        // Copiar células do Excel também traz uma imagem junto; com texto no meio, cola o texto.
        const imagens = imagensDe(e.clipboardData.files);
        if (!imagens.length || e.clipboardData.getData("text/plain")) return;
        e.preventDefault();
        aoColarImagens(imagens, e.currentTarget.selectionStart);
      }}
      onDrop={(e: DragEvent<HTMLTextAreaElement>) => {
        const imagens = imagensDe(e.dataTransfer.files);
        if (!imagens.length) return;
        e.preventDefault();
        aoColarImagens(imagens, e.currentTarget.selectionStart);
      }}
    />
  );
}
