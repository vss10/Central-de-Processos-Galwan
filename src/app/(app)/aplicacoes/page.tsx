import { exigirUsuario } from "@/lib/auth";
import { listarAplicacoes, setoresDeCadastro } from "@/lib/aplicacoes";
import { plural } from "@/lib/formatos";
import { listarSetores } from "@/lib/processos";
import { CabecalhoPagina, ChipSetor, Vazio } from "@/components/basicos";
import { BotaoCadastrarAplicacao } from "@/components/aplicacoes/FormAplicacao";
import { CartaoAplicacao } from "@/components/aplicacoes/CartaoAplicacao";

export const metadata = { title: "Aplicações" };

export default async function PaginaAplicacoes() {
  const u = await exigirUsuario();
  const [aplicacoes, setores] = await Promise.all([listarAplicacoes(u), listarSetores()]);
  const deCadastro = setoresDeCadastro(u, setores);
  const grupos = setores
    .map((s) => ({ setor: s, aplicacoes: aplicacoes.filter((a) => a.setor.id === s.id) }))
    .filter((g) => g.aplicacoes.length > 0);

  return (
    <>
      <CabecalhoPagina
        titulo={<b>Aplicações</b>}
        apoio="Sistemas, painéis e automações de cada setor. Você vê o que existe e para que serve; o link aparece para quem tem acesso."
      >
        {deCadastro.length > 0 && (
          <BotaoCadastrarAplicacao setores={setores} setoresDono={deCadastro} setorInicial={deCadastro.some((s) => s.id === u.setorId) ? u.setorId : undefined} />
        )}
      </CabecalhoPagina>

      {grupos.length ? (
        grupos.map((g) => (
          <section key={g.setor.id} className="grupo-aplicacoes" aria-labelledby={`aplicacoes-${g.setor.slug}`}>
            <h2 id={`aplicacoes-${g.setor.slug}`} className="grupo-aplicacoes-titulo">
              <ChipSetor setor={g.setor} link />
              <span className="suave">{plural(g.aplicacoes.length, "aplicação", "aplicações")}</span>
            </h2>
            <div className="grade grade-cartoes">
              {g.aplicacoes.map((a) => (
                <CartaoAplicacao key={a.id} a={a} setores={setores} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <Vazio titulo="Nenhuma aplicação cadastrada ainda">
          <p>
            {deCadastro.length
              ? "Cadastre os sistemas, painéis e automações do seu setor para que os outros saibam que existem e para que servem."
              : "Os gestores de cada setor cadastram aqui os sistemas, painéis e automações que o setor usa."}
          </p>
        </Vazio>
      )}
    </>
  );
}
