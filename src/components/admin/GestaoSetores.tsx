"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { salvarSetor } from "@/lib/acoes/admin";
import { PALETA_SETORES, estiloSetor } from "@/lib/cores";
import { plural } from "@/lib/formatos";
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
  const livre = PALETA_SETORES.find((c) => !usadas.has(c.cor))?.cor;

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

  // Um setor salvo com cor que saiu da paleta mantém essa opção até alguém escolher outra.
  const corSalva = setores.find((s) => s.id === editando?.id)?.cor;
  const opcoesCor: readonly { nome: string; cor: string }[] =
    corSalva && !PALETA_SETORES.some((c) => c.cor === corSalva.toLowerCase())
      ? [{ nome: "Cor atual (fora da paleta)", cor: corSalva }, ...PALETA_SETORES]
      : PALETA_SETORES;
  // Cada setor tem cor própria (o servidor também confere): a cor de outro setor aparece com a sigla
  // dele e não pode ser escolhida.
  const donoDaCor = new Map(setores.filter((s) => s.id !== editando?.id).map((s) => [s.cor.toLowerCase(), s]));

  return (
    <>
      <div className="barra-filtro">
        <button
          type="button"
          className="btn btn-primario"
          onClick={() => {
            setErro(null);
            setEditando({ id: null, form: { nome: "", sigla: "", cor: livre ?? "", descricao: "" } });
          }}
        >
          <Icone nome="mais" tamanho={16} /> Novo setor
        </button>
      </div>
      <div className="grade grade-setores-admin">
        {setores.map((s) => (
          <button
            key={s.id}
            type="button"
            className="setor-cartao"
            style={estiloSetor(s.cor)}
            onClick={() => {
              setErro(null);
              setEditando({ id: s.id, form: { nome: s.nome, sigla: s.sigla, cor: s.cor, descricao: s.descricao } });
            }}
          >
            <span className="setor-sigla">{s.sigla}</span>
            <h3>{s.nome}</h3>
            <span className="suave">
              {plural(s.processos, "processo", "processos")} · {plural(s.pessoas, "pessoa", "pessoas")}
            </span>
            {s.descricao && <span className="suave">{s.descricao}</span>}
            <span className="info-item setor-cartao-editar">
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
          <div className="pilha compacta">
            {erro && (
              <div className="aviso erro">
                <Icone nome="alerta" /> {erro}
              </div>
            )}
            <div className="linha-campos linha-nome-sigla">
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
              <span className="campo-rotulo">Cor do setor</span>
              {!editando.id && !livre && (
                <div className="aviso">
                  <Icone nome="alerta" /> Todas as cores da paleta já são de algum setor. Para criar outro, a paleta precisa de
                  mais cores: fale com a TI.
                </div>
              )}
              <div className="cores-setor" role="group" aria-label="Cor do setor">
                {opcoesCor.map((c) => {
                  const escolhida = f.cor.toLowerCase() === c.cor.toLowerCase();
                  const dono = donoDaCor.get(c.cor.toLowerCase());
                  // A cor repetida de antes da regra continua escolhida até a pessoa trocar.
                  const bloqueada = !!dono && !escolhida;
                  const descricao = dono ? `${c.nome}, já é do setor ${dono.nome}` : c.nome;
                  return (
                    <span key={c.cor} className="cor-item">
                      <button
                        type="button"
                        className="cor-opcao"
                        title={descricao}
                        aria-label={descricao}
                        aria-pressed={escolhida}
                        aria-disabled={bloqueada || undefined}
                        onClick={() => !bloqueada && mudar({ cor: c.cor })}
                        style={estiloSetor(c.cor)}
                      >
                        {escolhida && <Icone nome="check" tamanho={18} />}
                      </button>
                      {dono && (
                        <span className="cor-dono" aria-hidden>
                          {dono.sigla}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
              <div className="caixa caixa-exemplo" style={estiloSetor(f.cor)}>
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
