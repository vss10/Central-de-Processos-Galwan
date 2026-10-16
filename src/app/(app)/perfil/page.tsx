import { exigirUsuario } from "@/lib/auth";
import { ROTULO_PAPEL, type Papel } from "@/lib/tipos";
import { Avatar, ChipSetor } from "@/components/basicos";
import { FormSenha } from "./FormSenha";

export const metadata = { title: "Meu perfil" };

export default async function PaginaPerfil({ searchParams }: { searchParams: Promise<{ primeiro?: string }> }) {
  const u = await exigirUsuario();
  const { primeiro } = await searchParams;

  return (
    <div style={{ maxWidth: 720 }}>
      <h1 className="titulo-pagina">
        Meu <b>perfil</b>
      </h1>
      <span className="marcador" />

      {(primeiro || u.trocarSenha) && (
        <div className="aviso" style={{ marginTop: 22 }}>
          Bem-vindo à Central de Processos. Antes de continuar, troque a senha provisória por uma senha só sua.
        </div>
      )}

      <section className="cartao cartao-corpo" style={{ marginTop: 22, display: "flex", gap: 16, alignItems: "center" }}>
        <Avatar nome={u.nome} />
        <div>
          <div style={{ fontWeight: 600, fontSize: 17 }}>{u.nome}</div>
          <div className="suave">
            {u.email}
            {u.cargo && ` · ${u.cargo}`} · {ROTULO_PAPEL[u.papel as Papel]}
          </div>
        </div>
        <div style={{ marginLeft: "auto" }}>
          <ChipSetor setor={u.setor} />
        </div>
      </section>

      <section className="cartao cartao-corpo" style={{ marginTop: 18 }}>
        <h2 className="titulo-secao" style={{ marginBottom: 16 }}>
          Alterar senha
        </h2>
        <FormSenha primeiroAcesso={u.trocarSenha} />
      </section>
    </div>
  );
}
