"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { arquivarProcesso, atualizarAcesso, transferirResponsavel } from "@/lib/acoes/processos";
import { estiloSetor } from "@/lib/cores";
import type { SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";

type Props = {
  processo: {
    id: string;
    titulo: string;
    visibilidade: "SETOR" | "PUBLICO";
    arquivado: boolean;
    setorId: string;
    setorNome: string;
    responsavelId: string;
    responsavelNome: string;
    compartilhadoCom: string[];
  };
  setores: SetorMini[];
  pessoas: { id: string; nome: string; setor: string }[];
  usadoEm: number;
};

type Secao = "acesso" | "responsavel" | "arquivo";

export function PainelAcesso({ processo, setores, pessoas, usadoEm }: Props) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [visibilidade, setVisibilidade] = useState(processo.visibilidade);
  const [compartilhados, setCompartilhados] = useState(new Set(processo.compartilhadoCom));
  const [responsavel, setResponsavel] = useState(processo.responsavelId);
  // A mensagem aparece na seção da ação, perto do botão que a pessoa acabou de usar.
  const [mensagem, setMensagem] = useState<{ secao: Secao; tipo: "sucesso" | "erro"; texto: string } | null>(null);
  const [confirmarArquivo, setConfirmarArquivo] = useState(false);
  const responsavelNaLista = pessoas.some((x) => x.id === processo.responsavelId);

  const outros = setores.filter((s) => s.id !== processo.setorId);

  function executar(secao: Secao, acao: () => Promise<{ ok: true } | { ok: false; erro: string }>, sucesso: string) {
    setMensagem(null);
    iniciar(async () => {
      const r = await acao().catch(() => ({ ok: false as const, erro: "Não foi possível falar com o servidor. Tente de novo." }));
      setMensagem(r.ok ? { secao, tipo: "sucesso", texto: sucesso } : { secao, tipo: "erro", texto: r.erro });
      if (r.ok) router.refresh();
    });
  }

  const aviso = (secao: Secao) =>
    mensagem?.secao === secao && (
      <div className={`aviso ${mensagem.tipo}`} role={mensagem.tipo === "erro" ? "alert" : "status"}>
        <Icone nome={mensagem.tipo === "sucesso" ? "check" : "alerta"} /> {mensagem.texto}
      </div>
    );

  function alternarSetor(id: string) {
    setCompartilhados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  return (
    <div className="pilha" style={{ maxWidth: 860 }}>

      <section className="cartao cartao-corpo pilha">
        <div>
          <h2 className="titulo-secao">Quem pode ver este processo</h2>
          <p className="apoio" style={{ fontSize: 14 }}>
            Todo o setor {processo.setorNome} sempre vê. Você pode abrir para outros setores ou para toda a Galwan.
          </p>
        </div>
        <div className="grade grade-2">
          {(
            [
              ["SETOR", "cadeado", "Setor e compartilhados", `${processo.setorNome} e os setores marcados abaixo.`],
              ["PUBLICO", "globo", "Público", "Qualquer pessoa da Galwan com acesso à Central."],
            ] as const
          ).map(([valor, icone, titulo, texto]) => (
            <label
              key={valor}
              className="escolha"
              style={{ cursor: "pointer", ...(visibilidade === valor ? { boxShadow: "0 0 0 2px var(--azul)" } : {}) }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <input
                  type="radio"
                  name="visibilidade"
                  checked={visibilidade === valor}
                  onChange={() => setVisibilidade(valor)}
                />
                <Icone nome={icone} /> <strong>{titulo}</strong>
              </span>
              <span className="suave">{texto}</span>
            </label>
          ))}
        </div>
        {visibilidade === "SETOR" && (
          <div>
            <div className="campo-rotulo" style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>
              Compartilhar também com
            </div>
            <div className="filtros" style={{ marginBottom: 0 }}>
              {outros.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="filtro"
                  style={estiloSetor(s.cor)}
                  aria-pressed={compartilhados.has(s.id)}
                  onClick={() => alternarSetor(s.id)}
                >
                  <span className="ponto" /> {s.nome}
                  {compartilhados.has(s.id) && <Icone nome="check" tamanho={14} />}
                </button>
              ))}
            </div>
          </div>
        )}
        <div>
          <button
            type="button"
            className="btn btn-primario"
            disabled={pendente}
            onClick={() =>
              executar(
                "acesso",
                () => atualizarAcesso(processo.id, visibilidade, visibilidade === "SETOR" ? [...compartilhados] : []),
                "Acesso atualizado.",
              )
            }
          >
            Salvar acesso
          </button>
        </div>
        {aviso("acesso")}
      </section>

      <section className="cartao cartao-corpo pilha">
        <div>
          <h2 className="titulo-secao">Responsável pelo processo</h2>
          <p className="apoio" style={{ fontSize: 14 }}>
            Quem responde pelo processo e registra as novas versões. Se a pessoa mudar de função ou sair da empresa,
            passe a responsabilidade para outra — o processo continua documentado e executável.
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "end" }}>
          <div className="campo" style={{ flex: "1 1 280px" }}>
            <label htmlFor="responsavel">Responsável</label>
            <select id="responsavel" className="select" value={responsavel} onChange={(e) => setResponsavel(e.target.value)}>
              {!responsavelNaLista && <option value={processo.responsavelId}>{processo.responsavelNome} · atual</option>}
              {pessoas.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome} · {x.setor}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-secundario"
            disabled={pendente || responsavel === processo.responsavelId}
            onClick={() => executar("responsavel", () => transferirResponsavel(processo.id, responsavel), "Responsável atualizado.")}
          >
            Transferir responsabilidade
          </button>
        </div>
        {aviso("responsavel")}
      </section>

      <section className="cartao cartao-corpo pilha">
        <div>
          <h2 className="titulo-secao">{processo.arquivado ? "Processo arquivado" : "Arquivar processo"}</h2>
          <p className="apoio" style={{ fontSize: 14 }}>
            {processo.arquivado
              ? "O processo continua consultável, mas não aparece nas listas principais."
              : "Use quando o processo deixar de ser executado. Ele sai das listas principais, mas o histórico é preservado."}
            {usadoEm > 0 && !processo.arquivado && ` Atenção: ele é usado como etapa em ${usadoEm} processo(s).`}
          </p>
        </div>
        <div className="grupo-botoes">
          {confirmarArquivo ? (
            <>
              <button
                type="button"
                className="btn btn-perigo"
                disabled={pendente}
                autoFocus
                onClick={() => {
                  setConfirmarArquivo(false);
                  executar("arquivo", () => arquivarProcesso(processo.id, true), "Processo arquivado.");
                }}
              >
                <Icone nome="arquivar" tamanho={16} /> Confirmar arquivamento
              </button>
              <button type="button" className="btn btn-fantasma" onClick={() => setConfirmarArquivo(false)}>
                Manter ativo
              </button>
            </>
          ) : (
            <button
              type="button"
              className={processo.arquivado ? "btn btn-secundario" : "btn btn-perigo"}
              disabled={pendente}
              onClick={() =>
                processo.arquivado
                  ? executar("arquivo", () => arquivarProcesso(processo.id, false), "Processo reativado.")
                  : setConfirmarArquivo(true)
              }
            >
              <Icone nome="arquivar" tamanho={16} /> {processo.arquivado ? "Reativar processo" : "Arquivar processo"}
            </button>
          )}
        </div>
        {aviso("arquivo")}
      </section>
    </div>
  );
}
