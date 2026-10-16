"use client";

import Link from "next/link";
import { useActionState } from "react";
import { alterarSenha } from "@/lib/acoes/sessao";
import { Icone } from "@/components/Icone";

export function FormSenha({ primeiroAcesso }: { primeiroAcesso: boolean }) {
  const [estado, acao, enviando] = useActionState(alterarSenha, undefined);

  if (estado?.ok) {
    return (
      <div className="pilha" style={{ gap: 14 }}>
        <div className="aviso sucesso">
          <Icone nome="check" /> {estado.ok}
        </div>
        <div>
          <Link href="/" className="btn btn-primario">
            {primeiroAcesso ? "Começar" : "Ir para o início"} <Icone nome="seta-direita" tamanho={16} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form action={acao} className="pilha" style={{ gap: 14, maxWidth: 420 }}>
      <div className="campo">
        <label htmlFor="atual">{primeiroAcesso ? "Senha provisória" : "Senha atual"}</label>
        <input id="atual" name="atual" type="password" className="input" autoComplete="current-password" required />
      </div>
      <div className="campo">
        <label htmlFor="nova">Nova senha</label>
        <input id="nova" name="nova" type="password" className="input" autoComplete="new-password" minLength={8} required />
        <span className="campo-ajuda">Pelo menos 8 caracteres.</span>
      </div>
      <div className="campo">
        <label htmlFor="confirmacao">Confirme a nova senha</label>
        <input id="confirmacao" name="confirmacao" type="password" className="input" autoComplete="new-password" required />
      </div>
      {estado?.erro && (
        <div className="aviso erro" role="alert">
          <Icone nome="alerta" /> {estado.erro}
        </div>
      )}
      <div>
        <button className="btn btn-primario" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar nova senha"}
        </button>
      </div>
    </form>
  );
}
