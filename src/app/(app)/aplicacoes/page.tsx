import { exigirUsuario } from "@/lib/auth";
import { listarAplicacoes } from "@/lib/aplicacoes";
import { plural } from "@/lib/formatos";
import { ehAdmin, podeCadastrarAplicacao } from "@/lib/permissoes";
import { listarSetores } from "@/lib/processos";
import { CabecalhoPagina, ChipSetor, Vazio } from "@/components/basicos";
import { BotaoCadastrarAplicacao } from "@/components/aplicacoes/FormAplicacao";
import { CartaoAplicacao } from "@/components/aplicacoes/CartaoAplicacao";

export const metadata = { title: "Aplicações" };

export default async function PaginaAplicacoes() {
  const u = await exigirUsuario();
  const [aplicacoes, setores] = await Promise.all([listarAplicacoes(u), listarSetores()]);
  const quem = { setorId: u.setorId, admin: ehAdmin(u) };
  const cadastra = podeCadastrarAplicacao(u);
  // Agrupadas pelos setores que usam: é onde cada uma aparece também na página do setor. A de vários
  // setores aparece em cada grupo; os links (/aplicacoes#aplicacao-…) levam ao primeiro.
  const grupos = setores
    .map((s) => ({ setor: s, aplicacoes: aplicacoes.filter((a) => a.usadaPor.some((x) => x.id === s.id)) }))
    .filter((g) => g.aplicacoes.length > 0);
  const grupoDaAncora = new Map<string, string>();
  for (const g of grupos) for (const a of g.aplicacoes) if (!grupoDaAncora.has(a.id)) grupoDaAncora.set(a.id, g.setor.id);

  return (
    <>
      <CabecalhoPagina
        titulo={<b>Aplicações</b>}
        apoio="Sistemas, painéis e automações, nos setores que usam cada um. Você vê o que existe e para que serve; o link aparece para quem tem acesso."
      >
        {cadastra && <BotaoCadastrarAplicacao setores={setores} quem={quem} />}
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
                <CartaoAplicacao key={a.id} a={a} setores={setores} quem={quem} ancora={grupoDaAncora.get(a.id) === g.setor.id} />
              ))}
            </div>
          </section>
        ))
      ) : (
        <Vazio titulo="Nenhuma aplicação cadastrada ainda">
          <p>
            {cadastra
              ? "Cadastre os sistemas, painéis e automações que o seu setor usa ou mantém, para que os outros saibam que existem e para que servem."
              : "Os gestores cadastram aqui os sistemas, painéis e automações que cada setor usa."}
          </p>
        </Vazio>
      )}
    </>
  );
}
