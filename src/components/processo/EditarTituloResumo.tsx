"use client";

import { startTransition, useState, useTransition } from "react";
import { editarTituloResumo } from "@/lib/acoes/processos";
import { Icone } from "../Icone";
import { Modal } from "../Modal";

// Lápis ao lado do título: muda título e resumo sem registrar versão. Só aparece para quem edita o
// processo, na versão vigente de um processo ativo.
export function EditarTituloResumo({ processoId, titulo, resumo }: { processoId: string; titulo: string; resumo: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-fantasma btn-icone btn-sm proc-editar-titulo"
        aria-label="Editar título e resumo"
        title="Editar título e resumo"
        onClick={() => setAberto(true)}
      >
        <Icone nome="editar" tamanho={16} />
      </button>
      {aberto && <JanelaTituloResumo processoId={processoId} titulo={titulo} resumo={resumo} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function JanelaTituloResumo({
  processoId,
  titulo: tituloAtual,
  resumo: resumoAtual,
  aoFechar,
}: {
  processoId: string;
  titulo: string;
  resumo: string;
  aoFechar: () => void;
}) {
  const [titulo, setTitulo] = useState(tituloAtual);
  const [resumo, setResumo] = useState(resumoAtual);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  // Como no formulário de aplicações: fechar dentro de startTransition, para a página atualizada
  // pela ação entrar junto.
  function salvar() {
    setErro(null);
    iniciar(async () => {
      const r = await editarTituloResumo(processoId, { titulo, resumo }).catch(() => ({
        ok: false as const,
        erro: "Não foi possível falar com o servidor. Tente de novo.",
      }));
      startTransition(() => {
        if (r.ok) aoFechar();
        else setErro(r.erro);
      });
    });
  }

  return (
    <Modal
      titulo="Editar título e resumo"
      aoFechar={aoFechar}
      rodape={
        <>
          <button type="button" className="btn btn-fantasma" onClick={aoFechar}>
            Cancelar
          </button>
          <button type="button" className="btn btn-primario" onClick={salvar} disabled={pendente}>
            {pendente ? "Salvando…" : "Salvar"}
          </button>
        </>
      }
    >
      <div className="pilha compacta">
        {erro && (
          <div className="aviso erro" role="alert">
            <Icone nome="alerta" /> {erro}
          </div>
        )}
        <div className="campo">
          <label htmlFor="tr-titulo">Título do processo</label>
          <input id="tr-titulo" className="input" value={titulo} maxLength={140} onChange={(e) => setTitulo(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="tr-resumo">Resumo</label>
          <textarea id="tr-resumo" className="textarea" rows={3} maxLength={600} value={resumo} onChange={(e) => setResumo(e.target.value)} />
        </div>
        <p className="campo-ajuda">
          Muda na versão vigente, sem registrar nova versão. O histórico guarda quem mudou, quando e como era antes.
        </p>
      </div>
    </Modal>
  );
}
