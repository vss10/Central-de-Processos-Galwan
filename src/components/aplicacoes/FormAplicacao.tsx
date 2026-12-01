"use client";

import { startTransition, useState, useTransition } from "react";
import { removerAplicacao, salvarAplicacao } from "@/lib/acoes/aplicacoes";
import { estiloSetor } from "@/lib/cores";
import type { AplicacaoCartao, SetorMini, Visibilidade } from "@/lib/tipos";
import { Icone } from "../Icone";
import { Modal } from "../Modal";
import { EscolhaVisibilidade } from "../processo/PainelAcesso";

type Props = {
  aplicacao: AplicacaoCartao | null; // null: cadastro novo
  setores: SetorMini[]; // todos, para compartilhar
  setoresDono: SetorMini[]; // onde a pessoa pode cadastrar
  setorInicial?: string;
  aoFechar: () => void;
};

export function FormAplicacao({ aplicacao, setores, setoresDono, setorInicial, aoFechar }: Props) {
  const [nome, setNome] = useState(aplicacao?.nome ?? "");
  const [descricao, setDescricao] = useState(aplicacao?.descricao ?? "");
  const [url, setUrl] = useState(aplicacao?.url ?? "https://");
  const [setorId, setSetorId] = useState(aplicacao?.setor.id ?? setorInicial ?? setoresDono[0]?.id ?? "");
  const [visibilidade, setVisibilidade] = useState<Visibilidade>(aplicacao?.visibilidade ?? "SETOR");
  const [compartilhados, setCompartilhados] = useState(new Set(aplicacao?.compartilhadoCom ?? []));
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const dono = setores.find((s) => s.id === setorId);
  const outros = setores.filter((s) => s.id !== setorId);

  function alternarSetor(id: string) {
    setCompartilhados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  // A página atualizada volta com a resposta da ação (revalidatePath) e entra numa transição do
  // roteador. Depois do await, só fica na mesma transição o que vier dentro de startTransition:
  // fechando o modal fora dela, o React às vezes não aplicava a página nova até recarregar.
  function executar(acao: () => Promise<{ ok: true } | { ok: false; erro: string }>) {
    setErro(null);
    iniciar(async () => {
      const r = await acao().catch(() => ({ ok: false as const, erro: "Não foi possível falar com o servidor. Tente de novo." }));
      startTransition(() => {
        if (r.ok) aoFechar();
        else setErro(r.erro);
      });
    });
  }

  const salvar = () =>
    executar(() =>
      salvarAplicacao({
        aplicacaoId: aplicacao?.id ?? null,
        setorId,
        nome,
        descricao,
        url,
        visibilidade,
        setoresIds: visibilidade === "PUBLICO" ? [] : [...compartilhados],
      }),
    );

  return (
    <Modal
      titulo={aplicacao ? `Editar ${aplicacao.nome}` : "Cadastrar aplicação"}
      aoFechar={aoFechar}
      largo
      rodape={
        confirmarRemocao ? (
          <>
            <span className="form-aplicacao-confirmar">Remover a aplicação {aplicacao?.nome}? O link some para todos.</span>
            <button type="button" className="btn btn-fantasma" onClick={() => setConfirmarRemocao(false)}>
              Manter
            </button>
            <button type="button" className="btn btn-perigo" disabled={pendente} onClick={() => executar(() => removerAplicacao(aplicacao!.id))}>
              <Icone nome="lixeira" tamanho={16} /> Remover
            </button>
          </>
        ) : (
          <>
            {aplicacao && (
              <button type="button" className="btn btn-fantasma form-aplicacao-remover" onClick={() => setConfirmarRemocao(true)}>
                <Icone nome="lixeira" tamanho={16} /> Remover
              </button>
            )}
            <button type="button" className="btn btn-fantasma" onClick={aoFechar}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primario" onClick={salvar} disabled={pendente}>
              {pendente ? "Salvando…" : aplicacao ? "Salvar" : "Cadastrar"}
            </button>
          </>
        )
      }
    >
      <div className="pilha compacta">
        {erro && (
          <div className="aviso erro" role="alert">
            <Icone nome="alerta" /> {erro}
          </div>
        )}
        <div className="linha-campos">
          <div className="campo">
            <label htmlFor="ap-nome">Nome</label>
            <input
              id="ap-nome"
              className="input"
              value={nome}
              maxLength={80}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Central de Pagamentos"
            />
          </div>
          <div className="campo">
            <label htmlFor="ap-setor">Setor dono</label>
            {!aplicacao && setoresDono.length > 1 ? (
              <select id="ap-setor" className="select" value={setorId} onChange={(e) => setSetorId(e.target.value)}>
                {setoresDono.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            ) : (
              <input id="ap-setor" className="input" value={dono?.nome ?? ""} readOnly />
            )}
          </div>
        </div>
        <div className="campo">
          <label htmlFor="ap-descricao">Para que serve e quem usa</label>
          <textarea
            id="ap-descricao"
            className="textarea"
            rows={2}
            maxLength={400}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Uma ou duas frases. Todos os setores leem, mesmo os que não abrem a aplicação."
          />
        </div>
        <div className="campo">
          <label htmlFor="ap-url">Link</label>
          <input
            id="ap-url"
            className="input"
            type="url"
            inputMode="url"
            value={url}
            maxLength={2000}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://"
          />
          <p className="campo-ajuda">Aparece só para quem tem acesso. O login dentro da aplicação continua sendo dado nela.</p>
        </div>
        <div className="campo" role="radiogroup" aria-labelledby="ap-acesso">
          <span id="ap-acesso" className="campo-rotulo">
            Quem pode abrir
          </span>
          <EscolhaVisibilidade setorNome={dono?.nome ?? "setor"} valor={visibilidade} aoMudar={setVisibilidade} oQue="aplicacao" />
        </div>
        {visibilidade !== "PUBLICO" && outros.length > 0 && (
          <div className="campo">
            <span className="campo-rotulo">Liberar também para</span>
            <div className="filtros sem-margem">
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
      </div>
    </Modal>
  );
}

export function BotaoCadastrarAplicacao({
  setores,
  setoresDono,
  setorInicial,
}: {
  setores: SetorMini[];
  setoresDono: SetorMini[];
  setorInicial?: string;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secundario" onClick={() => setAberto(true)}>
        <Icone nome="mais" tamanho={16} /> Cadastrar aplicação
      </button>
      {aberto && (
        <FormAplicacao aplicacao={null} setores={setores} setoresDono={setoresDono} setorInicial={setorInicial} aoFechar={() => setAberto(false)} />
      )}
    </>
  );
}
