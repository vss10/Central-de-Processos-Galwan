import { exigirUsuario } from "@/lib/auth";
import { ROTULO_PAPEL, type Papel } from "@/lib/tipos";
import { Avatar, ChipSetor } from "@/components/basicos";
import { Icone } from "@/components/Icone";
import { FormSenha } from "./FormSenha";

export const metadata = { title: "Meu perfil" };

export default async function PaginaPerfil({ searchParams }: { searchParams: Promise<{ primeiro?: string }> }) {
  const u = await exigirUsuario({ senhaProvisoria: true });
  const { primeiro } = await searchParams;

  return (
    <div className="perfil">
      <h1 className="titulo-pagina">
        Meu <b>perfil</b>
      </h1>
      <span className="marcador" />

      {(primeiro || u.trocarSenha) && (
        <div className="aviso">
          <Icone nome="info" /> Bem-vindo à Central de Processos. Antes de continuar, troque a senha provisória por uma
          senha só sua.
        </div>
      )}

      <section className="cartao cartao-corpo perfil-pessoa">
        <Avatar nome={u.nome} />
        <div className="perfil-dados">
          <div className="perfil-nome">{u.nome}</div>
          <div className="suave">
            {u.email}
            {u.cargo && ` · ${u.cargo}`} · {ROTULO_PAPEL[u.papel as Papel]}
          </div>
        </div>
        <div className="perfil-setor">
          <ChipSetor setor={u.setor} />
        </div>
      </section>

      <section className="cartao cartao-corpo perfil-senha">
        <h2 className="titulo-secao">Alterar senha</h2>
        <FormSenha primeiroAcesso={u.trocarSenha} />
      </section>
    </div>
  );
}
