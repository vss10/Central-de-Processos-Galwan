"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  MAXIMO_PERGUNTA,
  historicoParaEnviar,
  ligarCodigos,
  type EventoResposta,
  type MensagemConversa,
} from "@/lib/assistente/conversa";
import { Icone } from "../Icone";
import { Markdown } from "../basicos";
import { useCamada } from "../useCamada";

// O assistente do mapa: a caixa Galwan, no centro, abre esta conversa (e, sem o mapa na tela, o
// botão do cabeçalho). A conversa fica aqui, e não na gaveta: fechar e abrir de novo não a perde.

type Estado = "escrevendo" | "pronta" | "interrompida" | "cortada" | "recusada" | "erro";
type Item = MensagemConversa & { id: number; estado?: Estado; erro?: string };
type Processo = { codigo: string; id: string };

const SUGESTOES = [
  "Quais processos passam pelo meu setor?",
  "Quais etapas ainda não têm quem faz?",
  "Que aplicações os processos usam?",
];

const AbrirContexto = createContext<(() => void) | null>(null);

export function Assistente({
  configurado,
  admin,
  processos,
  children,
}: {
  configurado: boolean;
  admin: boolean;
  processos: Processo[];
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<Item[]>([]);
  const controle = useRef<AbortController | null>(null);
  const ultimoId = useRef(0);
  const abrir = useCallback(() => setAberto(true), []);

  // Troca só a resposta deste pedido: com a conversa recomeçada no meio, ela já não está na lista.
  const atualizar = (id: number, mudar: (m: Item) => Item) => setMensagens((lista) => lista.map((m) => (m.id === id ? mudar(m) : m)));

  async function perguntar(texto: string, anteriores: Item[]) {
    const nova: Item = { id: ++ultimoId.current, papel: "pessoa", texto };
    const id = ++ultimoId.current;
    const historico = historicoParaEnviar([...anteriores, nova].map(({ papel, texto: t }) => ({ papel, texto: t })));
    setMensagens([...anteriores, nova, { id, papel: "assistente", texto: "", estado: "escrevendo" }]);
    const ctrl = new AbortController();
    controle.current = ctrl;
    try {
      const r = await fetch("/api/perguntar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensagens: historico }),
        signal: ctrl.signal,
      });
      if (!r.ok || !r.body) {
        const corpo = (await r.json().catch(() => null)) as { erro?: string } | null;
        throw new Error(corpo?.erro ?? "O assistente não respondeu. Tente de novo.");
      }
      const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = "";
      let terminou = false;
      for (;;) {
        const { value, done } = await leitor.read();
        if (done) break;
        const linhas = (resto + value).split("\n");
        resto = linhas.pop() ?? "";
        for (const linha of linhas.filter((l) => l.trim())) {
          const evento = JSON.parse(linha) as EventoResposta;
          if (evento.tipo === "texto") {
            atualizar(id, (m) => ({ ...m, texto: m.texto + evento.texto }));
          } else if (evento.tipo === "fim") {
            terminou = true;
            // A resposta recusada no meio não vale: o que já tinha chegado sai da tela.
            atualizar(id, (m) => (evento.recusada ? { ...m, texto: "", estado: "recusada" } : { ...m, estado: evento.cortada ? "cortada" : "pronta" }));
          } else {
            terminou = true;
            atualizar(id, (m) => ({ ...m, estado: "erro", erro: evento.mensagem }));
          }
        }
      }
      if (!terminou) throw new Error("A conexão caiu antes do fim da resposta. Tente de novo.");
    } catch (erro) {
      if (ctrl.signal.aborted) atualizar(id, (m) => ({ ...m, estado: "interrompida" }));
      else {
        // O fetch sem rede falha com TypeError, numa mensagem em inglês.
        const texto = erro instanceof TypeError ? "Sem conexão com a Central. Confira a internet e tente de novo." : String((erro as Error).message);
        atualizar(id, (m) => ({ ...m, estado: "erro", erro: texto }));
      }
    } finally {
      if (controle.current === ctrl) controle.current = null;
    }
  }

  const recomecar = () => {
    controle.current?.abort();
    setMensagens([]);
  };

  // Pergunta de novo a última pergunta, no lugar da resposta que falhou.
  const tentarDeNovo = () => {
    const i = mensagens.findLastIndex((m) => m.papel === "pessoa");
    if (i >= 0) void perguntar(mensagens[i].texto, mensagens.slice(0, i));
  };

  return (
    <AbrirContexto.Provider value={abrir}>
      {children}
      {aberto &&
        createPortal(
          <Gaveta
            mensagens={mensagens}
            configurado={configurado}
            admin={admin}
            processos={processos}
            aoPerguntar={(texto) => void perguntar(texto, mensagens)}
            aoParar={() => controle.current?.abort()}
            aoRecomecar={recomecar}
            aoTentarDeNovo={tentarDeNovo}
            aoFechar={() => setAberto(false)}
          />,
          document.body,
        )}
    </AbrirContexto.Provider>
  );
}

export function AbrirAssistente({ className, rotulo, children }: { className: string; rotulo?: string; children: ReactNode }) {
  const abrir = useContext(AbrirContexto);
  if (!abrir) throw new Error("AbrirAssistente precisa ficar dentro de Assistente.");
  return (
    <button type="button" className={className} onClick={abrir} aria-haspopup="dialog" aria-label={rotulo}>
      {children}
    </button>
  );
}

function Gaveta({
  mensagens,
  configurado,
  admin,
  processos,
  aoPerguntar,
  aoParar,
  aoRecomecar,
  aoTentarDeNovo,
  aoFechar,
}: {
  mensagens: Item[];
  configurado: boolean;
  admin: boolean;
  processos: Processo[];
  aoPerguntar: (texto: string) => void;
  aoParar: () => void;
  aoRecomecar: () => void;
  aoTentarDeNovo: () => void;
  aoFechar: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const conversa = useRef<HTMLDivElement>(null);
  // Enquanto a resposta chega, a conversa acompanha o fim, a não ser que a pessoa role para cima.
  const seguir = useRef(true);
  const idTitulo = useId();
  const idCampo = useId();
  const [texto, setTexto] = useState("");
  useCamada(ref, aoFechar, { focoInicial: configurado ? "textarea" : "[data-fechar]" });

  const ultima = mensagens[mensagens.length - 1];
  const escrevendo = ultima?.estado === "escrevendo";

  useEffect(() => {
    const el = conversa.current;
    if (el && seguir.current) el.scrollTop = el.scrollHeight;
  }, [mensagens]);

  function enviar(pergunta: string) {
    const limpa = pergunta.trim();
    if (!limpa || escrevendo || !configurado) return;
    seguir.current = true;
    setTexto("");
    aoPerguntar(limpa);
  }

  const aoEnviar = (e: FormEvent) => {
    e.preventDefault();
    enviar(texto);
  };

  return (
    <>
      <div className="gaveta-fundo" onClick={aoFechar} />
      <aside ref={ref} className="gaveta assistente" role="dialog" aria-modal="true" aria-labelledby={idTitulo} tabIndex={-1}>
        <div className="assistente-cabeca">
          <div>
            <h2 id={idTitulo}>Pergunte sobre os processos</h2>
            <p className="suave">Respostas a partir da documentação que você pode ver.</p>
          </div>
          <div className="assistente-acoes">
            {mensagens.length > 0 && (
              <button type="button" className="btn btn-fantasma btn-sm" onClick={aoRecomecar}>
                <Icone nome="reiniciar" tamanho={16} /> Nova conversa
              </button>
            )}
            <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={aoFechar} aria-label="Fechar" data-fechar>
              <Icone nome="fechar" />
            </button>
          </div>
        </div>

        <div
          ref={conversa}
          className="assistente-conversa"
          onScroll={(e) => {
            const el = e.currentTarget;
            seguir.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {!configurado && (
            <div className="aviso">
              <Icone nome="info" />
              <p>
                {admin
                  ? "Falta a chave da API. Cole a chave em ANTHROPIC_API_KEY, no arquivo .env da Central, e reinicie a Central."
                  : "O assistente ainda não está disponível. Avise o TI."}
              </p>
            </div>
          )}

          {configurado && !mensagens.length && (
            <div className="assistente-vazio">
              <p>Pergunte como um processo é feito, quem faz cada etapa, que aplicação usar ou por quais setores ele passa.</p>
              <ul className="assistente-sugestoes" aria-label="Sugestões de pergunta">
                {SUGESTOES.map((s) => (
                  <li key={s}>
                    <button type="button" className="assistente-sugestao" onClick={() => enviar(s)}>
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {mensagens.length > 0 && (
            <ol className="assistente-mensagens">
              {mensagens.map((m, i) =>
                m.papel === "pessoa" ? (
                  <li key={m.id} className="assistente-pergunta">
                    <span className="sr-only">Você perguntou:</span>
                    {m.texto}
                  </li>
                ) : (
                  <li key={m.id} className="assistente-resposta" aria-busy={m.estado === "escrevendo"}>
                    <span className="sr-only">Resposta:</span>
                    {m.texto ? (
                      <Markdown texto={ligarCodigos(m.texto, processos)} />
                    ) : (
                      m.estado === "escrevendo" && <p className="assistente-pensando">Lendo os processos…</p>
                    )}
                    {m.estado === "interrompida" && <p className="suave">Resposta interrompida.</p>}
                    {m.estado === "cortada" && (
                      <p className="suave">A resposta ficou longa e foi cortada. Peça para continuar ou faça uma pergunta mais específica.</p>
                    )}
                    {m.estado === "recusada" && (
                      <div className="aviso">
                        <Icone nome="info" />
                        <p>Não consigo responder a essa pergunta. Tente perguntar de outro jeito.</p>
                      </div>
                    )}
                    {m.estado === "erro" && (
                      <div className="aviso erro">
                        <Icone nome="alerta" />
                        <div className="assistente-erro">
                          <p>{m.erro}</p>
                          {i === mensagens.length - 1 && (
                            <button type="button" className="btn btn-secundario btn-sm" onClick={aoTentarDeNovo}>
                              Tentar de novo
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                ),
              )}
            </ol>
          )}
          <p className="sr-only" aria-live="polite">
            {escrevendo ? "Escrevendo a resposta." : ultima?.estado === "pronta" ? "Resposta pronta." : ""}
          </p>
        </div>

        <form className="assistente-pe" onSubmit={aoEnviar}>
          <div className="assistente-linha">
            <label htmlFor={idCampo} className="sr-only">
              Sua pergunta
            </label>
            <textarea
              id={idCampo}
              className="textarea assistente-campo"
              rows={1}
              value={texto}
              maxLength={MAXIMO_PERGUNTA}
              placeholder={configurado ? "Como é feito…" : "Assistente indisponível"}
              disabled={!configurado}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  enviar(texto);
                }
              }}
            />
            {escrevendo ? (
              <button type="button" className="btn btn-secundario" onClick={aoParar}>
                Parar
              </button>
            ) : (
              <button type="submit" className="btn btn-primario" disabled={!configurado || !texto.trim()}>
                <Icone nome="enviar" tamanho={16} /> Perguntar
              </button>
            )}
          </div>
          <p className="assistente-nota">
            As respostas usam só a documentação que você pode ver. As perguntas ficam registradas, e o administrador da Central pode lê-las.
          </p>
        </form>
      </aside>
    </>
  );
}
