"use client";

import { startTransition, useState, useTransition } from "react";
import { removerAplicacao, salvarAplicacao } from "@/lib/acoes/aplicacoes";
import { estiloSetor } from "@/lib/cores";
import { quemMantem } from "@/lib/texto";
import type { AplicacaoCartao, SetorMini, Visibilidade } from "@/lib/tipos";
import { Icone } from "../Icone";
import { Modal } from "../Modal";
import { EscolhaVisibilidade } from "../processo/PainelAcesso";

// Quem preenche: o gestor só cadastra aplicações que o setor dele usa ou mantém.
export type QuemCadastra = { setorId: string; admin: boolean };

type Props = {
  aplicacao: AplicacaoCartao | null; // null: cadastro novo
  setores: SetorMini[];
  quem: QuemCadastra;
  setorInicial?: string; // setor que usa, sugerido pela página de onde veio
  aoFechar: () => void;
};

// Liga ou desliga um setor num conjunto (setores que usam, setores liberados).
const alternado = (atual: Set<string>, id: string) => {
  const novo = new Set(atual);
  if (novo.has(id)) novo.delete(id);
  else novo.add(id);
  return novo;
};

export function FormAplicacao({ aplicacao, setores, quem, setorInicial, aoFechar }: Props) {
  const [nome, setNome] = useState(aplicacao?.nome ?? "");
  const [descricao, setDescricao] = useState(aplicacao?.descricao ?? "");
  const [url, setUrl] = useState(aplicacao?.url ?? "https://");
  const [usadaPorIds, setUsadaPorIds] = useState(new Set(aplicacao?.usadaPor.map((s) => s.id) ?? [setorInicial ?? quem.setorId]));
  // Quem cadastra costuma ser quem desenvolve (o TI): o setor dele vem como o que mantém.
  const [mantidaPorId, setMantidaPorId] = useState(aplicacao?.mantidaPor.id ?? quem.setorId);
  const [observacaoManutencao, setObservacaoManutencao] = useState(aplicacao?.observacaoManutencao ?? "");
  const [visibilidade, setVisibilidade] = useState<Visibilidade>(aplicacao?.visibilidade ?? "SETOR");
  const [compartilhados, setCompartilhados] = useState(new Set(aplicacao?.compartilhadoCom ?? []));
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  const usadaPor = setores.filter((s) => usadaPorIds.has(s.id));
  const mantenedor = setores.find((s) => s.id === mantidaPorId);
  const outros = setores.filter((s) => !usadaPorIds.has(s.id) && s.id !== mantidaPorId);
  const semSetor = usadaPor.length === 0;
  const foraDoSetor = !semSetor && !quem.admin && !usadaPorIds.has(quem.setorId) && mantidaPorId !== quem.setorId;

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
        usadaPorIds: usadaPor.map((s) => s.id),
        mantidaPorId,
        observacaoManutencao,
        nome,
        descricao,
        url,
        visibilidade,
        setoresIds: visibilidade === "PUBLICO" ? [] : outros.filter((s) => compartilhados.has(s.id)).map((s) => s.id),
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
            <span className="form-aplicacao-confirmar">
              Remover a aplicação {aplicacao?.nome}? O link some para todos, e ela sai das etapas dos processos que a usam.
            </span>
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
            <button type="button" className="btn btn-primario" onClick={salvar} disabled={pendente || foraDoSetor || semSetor}>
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
        <div className="campo" role="group" aria-labelledby="ap-usada" aria-describedby="ap-usada-ajuda">
          <span id="ap-usada" className="campo-rotulo">
            Usada por
          </span>
          <div className="filtros sem-margem">
            {setores.map((s) => (
              <button
                key={s.id}
                type="button"
                className="filtro"
                style={estiloSetor(s.cor)}
                aria-pressed={usadaPorIds.has(s.id)}
                onClick={() => setUsadaPorIds((atual) => alternado(atual, s.id))}
              >
                <span className="ponto" /> {s.nome}
                {usadaPorIds.has(s.id) && <Icone nome="check" tamanho={14} />}
              </button>
            ))}
          </div>
          <span id="ap-usada-ajuda" className="campo-ajuda">
            Um ou mais setores. A aplicação aparece na página de cada um.
          </span>
          {semSetor && (
            <span className="campo-erro" role="alert">
              <Icone nome="alerta" tamanho={14} /> Escolha pelo menos um setor que usa a aplicação.
            </span>
          )}
        </div>
        <div className="linha-campos">
          <div className="campo">
            <label htmlFor="ap-mantida">Mantida por</label>
            <select
              id="ap-mantida"
              className="select"
              value={mantidaPorId}
              onChange={(e) => setMantidaPorId(e.target.value)}
              aria-describedby="ap-mantida-ajuda"
              aria-invalid={foraDoSetor || undefined}
            >
              {setores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nome}
                </option>
              ))}
            </select>
            <span id="ap-mantida-ajuda" className="campo-ajuda">
              Quem desenvolve e dá suporte. Sempre abre a aplicação.
            </span>
          </div>
          <div className="campo">
            <label htmlFor="ap-observacao-manutencao">Observação sobre quem mantém</label>
            <input
              id="ap-observacao-manutencao"
              className="input"
              value={observacaoManutencao}
              maxLength={80}
              onChange={(e) => setObservacaoManutencao(e.target.value)}
              placeholder="Ex.: Opus (empresa externa)"
              aria-describedby="ap-observacao-manutencao-ajuda"
            />
            <span id="ap-observacao-manutencao-ajuda" className="campo-ajuda">
              {observacaoManutencao.trim()
                ? `Aparece assim: ${quemMantem(mantenedor?.nome ?? "", observacaoManutencao.trim())}.`
                : "Opcional. Use quando uma empresa externa também cuida da aplicação."}
            </span>
          </div>
        </div>
        {foraDoSetor && (
          <span className="campo-erro" role="alert">
            <Icone nome="alerta" tamanho={14} /> O seu setor precisa estar entre os que usam ou ser o que mantém a aplicação.
          </span>
        )}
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
          <EscolhaVisibilidade
            setorNome={usadaPor[0]?.nome ?? "setor"}
            tituloSetor={usadaPor.length > 1 ? "Só os setores que usam e os escolhidos" : undefined}
            valor={visibilidade}
            aoMudar={setVisibilidade}
            oQue="aplicacao"
          />
          {visibilidade !== "PUBLICO" && mantenedor && !usadaPorIds.has(mantidaPorId) && (
            <p className="campo-ajuda">O setor {mantenedor.nome}, que mantém a aplicação, sempre abre.</p>
          )}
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
                  onClick={() => setCompartilhados((atual) => alternado(atual, s.id))}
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
  quem,
  setorInicial,
}: {
  setores: SetorMini[];
  quem: QuemCadastra;
  setorInicial?: string;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-secundario" onClick={() => setAberto(true)}>
        <Icone nome="mais" tamanho={16} /> Cadastrar aplicação
      </button>
      {aberto && (
        <FormAplicacao aplicacao={null} setores={setores} quem={quem} setorInicial={setorInicial} aoFechar={() => setAberto(false)} />
      )}
    </>
  );
}
