"use client";

import { useActionState } from "react";
import { entrar } from "@/lib/acoes/sessao";
import { Icone } from "@/components/Icone";

export function FormLogin({ para }: { para: string }) {
  const [estado, acao, enviando] = useActionState(entrar, undefined);

  return (
    <form action={acao}>
      <div>
        <h2 className="titulo-pagina">
          <b>Entrar</b>
        </h2>
        <span className="marcador" />
        <p className="apoio" style={{ marginTop: 14 }}>
          Use o e-mail e a senha que o administrador cadastrou para você.
        </p>
      </div>
      <input type="hidden" name="para" value={para} />
      <div className="campo">
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" className="input" autoComplete="username" required autoFocus />
      </div>
      <div className="campo">
        <label htmlFor="senha">Senha</label>
        <input id="senha" name="senha" type="password" className="input" autoComplete="current-password" required />
      </div>
      {estado?.erro && (
        <div className="aviso erro" role="alert">
          <Icone nome="alerta" /> {estado.erro}
        </div>
      )}
      <button className="btn btn-primario" style={{ height: 46 }} disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar"} <Icone nome="seta-direita" />
      </button>
      <p className="suave">Esqueceu a senha? Fale com o administrador da Central para gerar uma nova.</p>
    </form>
  );
}
