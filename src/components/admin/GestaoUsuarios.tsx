"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { atualizarUsuario, criarUsuario, desativarUsuario, reativarUsuario, redefinirSenha } from "@/lib/acoes/admin";
import { relativo, normalizar } from "@/lib/formatos";
import { DESCRICAO_PAPEL, ROTULO_PAPEL, type Papel, type SetorMini } from "@/lib/tipos";
import { Icone } from "../Icone";
import { Avatar, ChipSetor } from "../basicos";
import { Modal } from "../Modal";

type Pessoa = {
  id: string;
  nome: string;
  email: string;
  cargo: string;
  papel: Papel;
  ativo: boolean;
  setor: Pick<SetorMini, "id" | "nome" | "cor" | "slug">;
  processos: number;
  ultimoAcesso: string | null;
};

type Formulario = { nome: string; email: string; setorId: string; papel: Papel; cargo: string };

export function GestaoUsuarios({ usuarios, setores, adminId }: { usuarios: Pessoa[]; setores: SetorMini[]; adminId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [editando, setEditando] = useState<{ id: string | null; form: Formulario } | null>(null);
  const [desligando, setDesligando] = useState<Pessoa | null>(null);
  const [redefinindo, setRedefinindo] = useState<Pessoa | null>(null);
  const [novoResponsavel, setNovoResponsavel] = useState("");
  const [senha, setSenha] = useState<{ nome: string; email: string; senha: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [termo, setTermo] = useState("");

  const lista = useMemo(() => {
    const t = normalizar(termo);
    return usuarios.filter((u) => normalizar(`${u.nome} ${u.email} ${u.setor.nome} ${u.cargo}`).includes(t));
  }, [usuarios, termo]);

  function abrirNovo() {
    setErro(null);
    setEditando({ id: null, form: { nome: "", email: "", setorId: setores[0]?.id ?? "", papel: "MEMBRO", cargo: "" } });
  }

  function abrirEdicao(u: Pessoa) {
    setErro(null);
    setEditando({ id: u.id, form: { nome: u.nome, email: u.email, setorId: u.setor.id, papel: u.papel, cargo: u.cargo } });
  }

  function salvar() {
    if (!editando) return;
    setErro(null);
    iniciar(async () => {
      if (editando.id) {
        const r = await atualizarUsuario(editando.id, editando.form);
        if (!r.ok) return setErro(r.erro);
      } else {
        const r = await criarUsuario(editando.form);
        if (!r.ok) return setErro(r.erro);
        setSenha({ nome: editando.form.nome, email: editando.form.email, senha: r.senha });
      }
      setEditando(null);
      router.refresh();
    });
  }

  function resetar(u: Pessoa) {
    setErro(null);
    setRedefinindo(u);
  }

  function confirmarRedefinicao() {
    if (!redefinindo) return;
    const u = redefinindo;
    setErro(null);
    iniciar(async () => {
      const r = await redefinirSenha(u.id);
      if (!r.ok) return setErro(r.erro);
      setRedefinindo(null);
      setSenha({ nome: u.nome, email: u.email, senha: r.senha });
    });
  }

  function confirmarDesligamento() {
    if (!desligando) return;
    setErro(null);
    iniciar(async () => {
      const r = await desativarUsuario(desligando.id, novoResponsavel || null);
      if (!r.ok) return setErro(r.erro);
      setDesligando(null);
      router.refresh();
    });
  }

  function reativar(u: Pessoa) {
    iniciar(async () => {
      await reativarUsuario(u.id);
      router.refresh();
    });
  }

  const f = editando?.form;
  const mudar = (parcial: Partial<Formulario>) => setEditando((e) => (e ? { ...e, form: { ...e.form, ...parcial } } : e));
  const candidatos = desligando ? usuarios.filter((u) => u.ativo && u.id !== desligando.id) : [];

  return (
    <>
      <div className="barra-filtro">
        <input
          className="input"
          placeholder="Buscar por nome, e-mail, setor ou cargo…"
          aria-label="Buscar pessoas"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
        />
        <button type="button" className="btn btn-primario" onClick={abrirNovo}>
          <Icone nome="mais" tamanho={16} /> Nova pessoa
        </button>
      </div>

      <div className="cartao rolagem-x">
        <table className="tabela">
          <thead>
            <tr>
              <th>Pessoa</th>
              <th>Setor</th>
              <th>Papel</th>
              <th>Processos</th>
              <th>Último acesso</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.id} className={u.ativo ? undefined : "inativo"}>
                <td>
                  <div className="pessoa">
                    <Avatar nome={u.nome} />
                    <div className="pessoa-texto">
                      <div className="pessoa-titulo">
                        {u.nome} {!u.ativo && <span className="selo arquivado">Inativo</span>}
                      </div>
                      <div className="suave">
                        {u.email}
                        {u.cargo && ` · ${u.cargo}`}
                      </div>
                    </div>
                  </div>
                </td>
                <td>
                  <ChipSetor setor={u.setor} />
                </td>
                <td>{ROTULO_PAPEL[u.papel]}</td>
                <td>{u.processos}</td>
                <td className="suave">{u.ultimoAcesso ? relativo(u.ultimoAcesso) : "nunca"}</td>
                <td>
                  <div className="grupo-botoes acoes-linha">
                    <button type="button" className="btn btn-fantasma btn-sm" onClick={() => abrirEdicao(u)}>
                      <Icone nome="editar" tamanho={15} /> Editar
                    </button>
                    {u.ativo && (
                      <button type="button" className="btn btn-fantasma btn-sm" onClick={() => resetar(u)} disabled={pendente}>
                        Gerar senha provisória
                      </button>
                    )}
                    {u.ativo && u.id !== adminId && (
                      <button
                        type="button"
                        className="btn btn-fantasma btn-perigo-discreto btn-sm"
                        onClick={() => {
                          setErro(null);
                          setNovoResponsavel("");
                          setDesligando(u);
                        }}
                      >
                        Desativar acesso
                      </button>
                    )}
                    {!u.ativo && (
                      <button type="button" className="btn btn-secundario btn-sm" onClick={() => reativar(u)} disabled={pendente}>
                        Reativar
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && f && (
        <Modal
          titulo={editando.id ? "Editar pessoa" : "Nova pessoa"}
          aoFechar={() => setEditando(null)}
          rodape={
            <>
              <button type="button" className="btn btn-fantasma" onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-primario" onClick={salvar} disabled={pendente}>
                {editando.id ? "Salvar" : "Criar e gerar senha"}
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
            <div className="campo">
              <label htmlFor="u-nome">Nome completo</label>
              <input id="u-nome" className="input" value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} />
            </div>
            <div className="campo">
              <label htmlFor="u-email">E-mail (login)</label>
              <input id="u-email" type="email" className="input" value={f.email} onChange={(e) => mudar({ email: e.target.value })} />
            </div>
            <div className="linha-campos">
              <div className="campo">
                <label htmlFor="u-setor">Setor</label>
                <select id="u-setor" className="select" value={f.setorId} onChange={(e) => mudar({ setorId: e.target.value })}>
                  {setores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor="u-papel">Papel</label>
                <select id="u-papel" className="select" value={f.papel} onChange={(e) => mudar({ papel: e.target.value as Papel })}>
                  {(Object.keys(ROTULO_PAPEL) as Papel[]).map((p) => (
                    <option key={p} value={p}>
                      {ROTULO_PAPEL[p]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="campo">
              <label htmlFor="u-cargo">Cargo</label>
              <input id="u-cargo" className="input" value={f.cargo} onChange={(e) => mudar({ cargo: e.target.value })} placeholder="Opcional" />
            </div>
            <p className="suave">
              <DescricaoPapeis />
            </p>
          </div>
        </Modal>
      )}

      {desligando && (
        <Modal
          titulo={`Desativar ${desligando.nome}`}
          aoFechar={() => setDesligando(null)}
          rodape={
            <>
              <button type="button" className="btn btn-fantasma" onClick={() => setDesligando(null)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-perigo" onClick={confirmarDesligamento} disabled={pendente}>
                Desativar acesso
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
            <p>
              A pessoa perde o acesso imediatamente. Os processos que ela documentou continuam na Central, com todo o
              histórico.
            </p>
            {desligando.processos > 0 && (
              <div className="campo">
                <label htmlFor="novo-resp">
                  {desligando.processos === 1
                    ? "Quem assume o processo sob responsabilidade dela?"
                    : `Quem assume os ${desligando.processos} processos sob responsabilidade dela?`}
                </label>
                <select id="novo-resp" className="select" value={novoResponsavel} onChange={(e) => setNovoResponsavel(e.target.value)}>
                  <option value="">Escolha uma pessoa…</option>
                  {candidatos
                    .sort((a, b) => Number(b.setor.id === desligando.setor.id) - Number(a.setor.id === desligando.setor.id))
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome} · {c.setor.nome}
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>
        </Modal>
      )}

      {redefinindo && (
        <Modal
          titulo="Gerar senha provisória"
          aoFechar={() => setRedefinindo(null)}
          rodape={
            <>
              {/* data-fechar: o foco ao abrir pula o Cancelar e vai para a confirmação, como na caixa de confirmação do navegador. */}
              <button type="button" className="btn btn-fantasma" onClick={() => setRedefinindo(null)} data-fechar>
                Cancelar
              </button>
              {/* O foco abre neste botão; a descrição faz o leitor de tela ler a pergunta junto, como na caixa de confirmação do navegador. */}
              <button
                type="button"
                className="btn btn-primario"
                onClick={confirmarRedefinicao}
                disabled={pendente}
                aria-describedby="redefinir-senha-texto"
              >
                Gerar senha provisória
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
            <p id="redefinir-senha-texto">Gerar uma nova senha provisória para {redefinindo.nome}? A senha atual deixa de funcionar.</p>
          </div>
        </Modal>
      )}

      {senha && (
        <Modal
          titulo="Senha provisória"
          aoFechar={() => setSenha(null)}
          rodape={
            <button type="button" className="btn btn-primario" onClick={() => setSenha(null)}>
              Pronto
            </button>
          }
        >
          <div className="pilha compacta">
            <p>
              Envie estes dados para <b>{senha.nome}</b> por um canal seguro. No primeiro acesso a pessoa define a própria
              senha. Esta senha não será mostrada de novo.
            </p>
            <div className="cartao cartao-corpo senha-provisoria">
              <div>
                <span className="rotulo">Login</span> <b>{senha.email}</b>
              </div>
              <div>
                <span className="rotulo">Senha</span> <code>{senha.senha}</code>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-secundario"
              onClick={() => navigator.clipboard?.writeText(`Login: ${senha.email}\nSenha provisória: ${senha.senha}`)}
            >
              <Icone nome="copiar" tamanho={16} /> Copiar
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

// Uma frase por papel, com o nome em negrito, na ordem do seletor. A mesma na página e no cadastro.
export function DescricaoPapeis() {
  return (
    <>
      {(["MEMBRO", "GESTOR", "ADMIN"] as Papel[]).map((p, i) => (
        <span key={p}>
          {i > 0 && " "}
          <b>{ROTULO_PAPEL[p]}</b> {DESCRICAO_PAPEL[p]}
        </span>
      ))}
    </>
  );
}
