"use client";

// Campo de instruções com prints: o texto aparece em trechos e cada print aparece como imagem,
// com legenda e o botão de marcar. Por baixo o valor continua sendo Markdown (veja lib/blocos.ts).
import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { dividir, inserirEm, juntar, limparLegenda, normalizar, semPrintPendente, type Bloco } from "@/lib/blocos";
import { MIMES_IMAGEM, TAMANHO_MAXIMO_IMAGEM, urlImagem } from "@/lib/imagens";
import { Icone } from "../Icone";
import { Markdown } from "../basicos";
import { DesfazerAqui } from "./DesfazerAqui";
import { MarcarPrint } from "./MarcarPrint";

const novoId = () => Math.random().toString(36).slice(2, 10);

const DICA_PRINT = "Para mostrar uma tela, cole o print com Ctrl+V.";

async function enviarPrint(arquivo: Blob) {
  const tipo = arquivo.type || "image/png";
  const extensao = tipo === "image/jpeg" ? "jpg" : tipo.split("/")[1];
  const fd = new FormData();
  fd.append("arquivo", new File([arquivo], `print.${extensao}`, { type: tipo }));
  const r = await fetch("/api/upload", { method: "POST", body: fd }).catch(() => {
    throw new Error("Confira a conexão e tente de novo.");
  });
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
  // Na primeira renderização os ids saem da posição, não do sorteio: o servidor e o navegador
  // precisam gerar os mesmos, senão a hidratação falha. Blocos criados depois podem sortear.
  const [blocos, setBlocos] = useState<Bloco[]>(() => {
    let n = 0;
    return dividir(valor, () => `inicio-${n++}`);
  });
  const [aviso, setAviso] = useState<string | null>(null);
  const [marcando, setMarcando] = useState<{ id: string; chave: string } | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const ultimoFoco = useRef<{ id: string; pos: number } | null>(null);
  // O arquivo de cada print que ainda não subiu, para "Tentar de novo" mandar o mesmo.
  const arquivos = useRef(new Map<string, Blob>());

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

  // Print pendente que chegou no valor inicial (etapa removida e desfeita): a prévia e o arquivo
  // ficaram com o campo que saiu da tela, e dividir() já o deixou de fora. Ele sai também do texto
  // guardado, senão travaria o salvar sem aparecer aqui. Só na montagem: depois, quem escreve
  // esses marcadores é o próprio campo.
  useEffect(() => {
    if (semPrintPendente(valor) === valor) return;
    ultimoValor.current = juntar(atuais.current);
    aoMudar(ultimoValor.current);
  }, []);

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
    temporarios.forEach((t, i) => enviar(t.id, aceitos[i], t.previa));
  }

  // A prévia local só é liberada depois do envio bem-sucedido ou quando o print sai do texto:
  // se o envio falha, a pessoa continua vendo o print que tirou e pode tentar de novo.
  function enviar(id: string, arquivo: Blob, previa: string) {
    arquivos.current.set(id, arquivo);
    enviarPrint(arquivo)
      .then((chave) => {
        arquivos.current.delete(id);
        URL.revokeObjectURL(previa);
        aplicar((bs) => bs.map((b) => (b.id === id ? { id, tipo: "print", chave, legenda: "" } : b)));
      })
      .catch((erro: Error) => {
        if (!atuais.current.some((b) => b.id === id)) {
          arquivos.current.delete(id);
          URL.revokeObjectURL(previa);
          return;
        }
        aplicar((bs) => bs.map((b) => (b.id === id ? { id, tipo: "falhou", previa, erro: erro.message } : b)));
      });
  }

  function tentarDeNovo(id: string, previa: string) {
    const arquivo = arquivos.current.get(id);
    if (!arquivo) return;
    aplicar((bs) => bs.map((b) => (b.id === id ? { id, tipo: "enviando", previa } : b)));
    enviar(id, arquivo, previa);
  }

  function descartarFalha(id: string, previa: string) {
    arquivos.current.delete(id);
    URL.revokeObjectURL(previa);
    aplicar((bs) => bs.filter((b) => b.id !== id));
  }

  // O print sai do texto na hora, mas fica marcado no lugar até a pessoa desfazer ou dispensar.
  function removerPrint(id: string) {
    aplicar((bs) => bs.map((b) => (b.id === id && b.tipo === "print" ? { ...b, tipo: "removido" } : b)));
  }

  function desfazerRemocao(id: string) {
    aplicar((bs) => bs.map((b) => (b.id === id && b.tipo === "removido" ? { ...b, tipo: "print" } : b)));
    setTimeout(() => document.querySelector<HTMLElement>(`[data-print="${id}"] .input`)?.focus(), 30);
  }

  // O aviso some e o foco vai para o texto logo acima dele (o trecho de antes continua com o mesmo
  // id depois de se juntar com o de depois).
  function dispensarRemocao(idBloco: string, textoAntes?: string) {
    aplicar((bs) => bs.filter((x) => x.id !== idBloco));
    setTimeout(() => textoAntes && document.getElementById(`${id}-${textoAntes}`)?.focus(), 30);
  }

  async function salvarMarcacoes(idBloco: string, imagem: Blob) {
    const chave = await enviarPrint(imagem);
    aplicar((bs) => bs.map((b) => (b.id === idBloco && b.tipo === "print" ? { ...b, chave } : b)));
    setMarcando(null);
  }

  const primeiroTexto = blocos[0]?.id;
  const idAjuda = ajuda ? `${id}-ajuda` : undefined;

  return (
    <div className="campo">
      <div className="campo-cabeca">
        <label htmlFor={previa ? undefined : `${id}-${primeiroTexto}`} id={`${id}-rotulo`} className="campo-rotulo">
          {rotulo}
        </label>
        <div className="campo-ferramentas">
          {!previa && (
            <button type="button" className="btn btn-fantasma btn-sm" onClick={() => entrada.current?.click()}>
              <Icone nome="imagem" tamanho={16} /> Inserir print
            </button>
          )}
          <div className="visoes compacta" role="group" aria-label={`${rotulo}: escrever ou visualizar`}>
            <button type="button" className="visao" aria-pressed={!previa} onClick={() => setPrevia(false)}>
              Escrever
            </button>
            <button type="button" className="visao" aria-pressed={previa} onClick={() => setPrevia(true)}>
              Visualizar
            </button>
          </div>
        </div>
      </div>

      {previa ? (
        <div className="input campo-previa" role="region" aria-labelledby={`${id}-rotulo`} style={{ minHeight: linhas * 24 + 18 }}>
          {valor.trim() ? <Markdown texto={valor} /> : <span className="suave">Nada escrito ainda.</span>}
        </div>
      ) : (
        <div className="editor-blocos">
          {blocos.map((b, i) => {
            if (b.tipo === "texto") {
              return (
                <TrechoTexto
                  key={b.id}
                  id={`${id}-${b.id}`}
                  rotuloId={`${id}-rotulo`}
                  ajudaId={idAjuda}
                  texto={b.texto}
                  linhas={blocos.length === 1 ? linhas : 2}
                  placeholder={i === 0 ? (placeholder ? `${placeholder}\n${DICA_PRINT}` : `Escreva aqui. ${DICA_PRINT}`) : "Continue escrevendo aqui…"}
                  aoMudar={(texto) => aplicar((bs) => bs.map((x) => (x.id === b.id ? { ...x, texto } : x)))}
                  aoPosicionar={(pos) => (ultimoFoco.current = { id: b.id, pos })}
                  aoColarImagens={(imagens, pos) => inserirPrints(imagens, { id: b.id, pos })}
                />
              );
            }
            if (b.tipo === "removido") {
              return (
                <div key={b.id} className="bloco-print-removido">
                  <DesfazerAqui
                    texto={b.legenda ? `Print “${b.legenda}” removido.` : "Print removido."}
                    aoDesfazer={() => desfazerRemocao(b.id)}
                    aoDispensar={() => dispensarRemocao(b.id, blocos[i - 1]?.id)}
                  />
                </div>
              );
            }
            return (
              // Focável enquanto não sobe: "Recolher" a etapa leva o foco até ele (veja BotaoAbrir).
              <div key={b.id} className="bloco-print" data-estado={b.tipo} data-print={b.id} tabIndex={b.tipo === "print" ? undefined : -1}>
                <div className="bloco-print-imagem">
                  <img
                    src={b.tipo === "print" ? urlImagem(b.chave) : b.previa}
                    alt={b.tipo === "print" ? b.legenda || "Print de tela sem descrição" : "Print que ainda não foi enviado"}
                  />
                  {b.tipo === "enviando" && <span className="bloco-print-status">Enviando print…</span>}
                </div>
                {b.tipo === "falhou" && (
                  <div className="bloco-print-barra bloco-print-falha" role="alert">
                    <span>
                      <Icone nome="alerta" tamanho={16} /> Não foi possível enviar este print. {b.erro}
                    </span>
                    <button type="button" className="btn btn-secundario btn-sm" onClick={() => tentarDeNovo(b.id, b.previa)}>
                      <Icone nome="reiniciar" tamanho={16} /> Tentar de novo
                    </button>
                    <button type="button" className="btn btn-fantasma btn-sm" onClick={() => descartarFalha(b.id, b.previa)}>
                      <Icone nome="lixeira" tamanho={16} /> Remover
                    </button>
                  </div>
                )}
                {b.tipo === "print" && (
                  <div className="bloco-print-barra">
                    <input
                      className="input"
                      aria-label="Legenda do print"
                      placeholder="Descreva o que o print mostra"
                      value={b.legenda}
                      onChange={(e) => aplicar((bs) => bs.map((x) => (x.id === b.id ? { ...x, legenda: limparLegenda(e.target.value) } : x)))}
                    />
                    <button type="button" className="btn btn-secundario btn-sm" onClick={() => setMarcando({ id: b.id, chave: b.chave })}>
                      <Icone nome="editar" tamanho={16} /> Marcar
                    </button>
                    <button type="button" className="btn btn-fantasma btn-sm" onClick={() => removerPrint(b.id)}>
                      <Icone nome="lixeira" tamanho={16} /> Remover
                    </button>
                  </div>
                )}
              </div>
            );
          })}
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
        <span className="campo-erro" role="alert">
          <Icone nome="alerta" tamanho={14} />
          {aviso}
        </span>
      )}
      {ajuda && (
        <span className="campo-ajuda" id={idAjuda}>
          {ajuda}
        </span>
      )}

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
  rotuloId,
  ajudaId,
  texto,
  linhas,
  placeholder,
  aoMudar,
  aoPosicionar,
  aoColarImagens,
}: {
  id: string;
  rotuloId: string;
  ajudaId?: string;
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
      aria-labelledby={rotuloId}
      aria-describedby={ajudaId}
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
