"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { salvarSetor } from "@/lib/acoes/admin";
import { PALETA_SETORES, estiloSetor } from "@/lib/cores";
import { Icone } from "../Icone";
import { Modal } from "../Modal";

type Setor = { id: string; nome: string; sigla: string; cor: string; descricao: string; processos: number; pessoas: number };
type Form = { nome: string; sigla: string; cor: string; descricao: string };

export function GestaoSetores({ setores }: { setores: Setor[] }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [editando, setEditando] = useState<{ id: string | null; form: Form } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const usadas = new Set(setores.map((s) => s.cor.toLowerCase()));
  const livre = PALETA_SETORES.find((c) => !usadas.has(c.cor))?.cor ?? PALETA_SETORES[0].cor;

  function salvar() {
    if (!editando) return;
    setErro(null);
    iniciar(async () => {
      const r = await salvarSetor(editando.id, editando.form);
      if (!r.ok) return setErro(r.erro);
      setEditando(null);
      router.refresh();
    });
  }

  const f = editando?.form;
  const mudar = (p: Partial<Form>) => setEditando((e) => (e ? { ...e, form: { ...e.form, ...p } } : e));

  return (
    <>
      <div style={{ marginBottom: 16 }}>
        <button
          type="button"
          className="btn btn-primario"
          onClick={() => {
            setErro(null);
            setEditando({ id: null, form: { nome: "", sigla: "", cor: livre, descricao: "" } });
          }}
        >
          <Icone nome="mais" tamanho={16} /> Novo setor
        </button>
      </div>
      <div className="grade" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
        {setores.map((s) => (
          <button
            key={s.id}
            type="button"
            className="setor-cartao"
            style={{ ...estiloSetor(s.cor), textAlign: "left" }}
            onClick={() => {
              setErro(null);
              setEditando({ id: s.id, form: { nome: s.nome, sigla: s.sigla, cor: s.cor, descricao: s.descricao } });
            }}
          >
            <span className="setor-sigla">{s.sigla}</span>
            <h3>{s.nome}</h3>
            <span className="suave">
              {s.processos} processos · {s.pessoas} pessoas
            </span>
            {s.descricao && <span className="suave">{s.descricao}</span>}
            <span className="info-item" style={{ marginTop: 6 }}>
              <Icone nome="editar" tamanho={14} /> Editar
            </span>
          </button>
        ))}
      </div>

      {editando && f && (
        <Modal
          titulo={editando.id ? `Editar ${f.nome}` : "Novo setor"}
          aoFechar={() => setEditando(null)}
          rodape={
            <>
              <button type="button" className="btn btn-fantasma" onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-primario" onClick={salvar} disabled={pendente}>
                Salvar
              </button>
            </>
          }
        >
          <div className="pilha" style={{ gap: 14 }}>
            {erro && (
              <div className="aviso erro">
                <Icone nome="alerta" /> {erro}
              </div>
            )}
            <div className="linha-campos" style={{ gridTemplateColumns: "1fr 120px" }}>
              <div className="campo">
                <label htmlFor="s-nome">Nome</label>
                <input id="s-nome" className="input" value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} />
              </div>
              <div className="campo">
                <label htmlFor="s-sigla">Sigla</label>
                <input
                  id="s-sigla"
                  className="input"
                  value={f.sigla}
                  maxLength={5}
                  disabled={!!editando.id}
                  onChange={(e) => mudar({ sigla: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                />
              </div>
            </div>
            <div className="campo">
              <span className="campo-rotulo" style={{ fontWeight: 600, fontSize: 13 }}>
                Cor das caixinhas
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {PALETA_SETORES.map((c) => (
                  <button
                    key={c.cor}
                    type="button"
                    title={c.nome}
                    aria-label={c.nome}
                    aria-pressed={f.cor === c.cor}
                    onClick={() => mudar({ cor: c.cor })}
                    style={{
                      width: 34,
                      height: 34,
                      background: c.cor,
                      border: "none",
                      outline: f.cor === c.cor ? "3px solid var(--azul-claro)" : "none",
                      outlineOffset: 2,
                    }}
                  />
                ))}
              </div>
              <div className="caixa" style={{ ...estiloSetor(f.cor), marginTop: 8, pointerEvents: "none" }}>
                <span className="caixa-titulo">Exemplo de etapa de {f.nome || "setor"}</span>
              </div>
            </div>
            <div className="campo">
              <label htmlFor="s-desc">Descrição</label>
              <textarea id="s-desc" className="textarea" rows={3} value={f.descricao} onChange={(e) => mudar({ descricao: e.target.value })} />
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
