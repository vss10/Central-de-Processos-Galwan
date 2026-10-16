import { redirect } from "next/navigation";
import { getUsuarioAtual } from "@/lib/auth";
import { Grafismo } from "@/components/basicos";
import { FormLogin } from "./FormLogin";

export const metadata = { title: "Entrar" };

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ para?: string }> }) {
  if (await getUsuarioAtual()) redirect("/");
  const { para } = await searchParams;

  return (
    <main className="login">
      <section className="login-marca">
        <Grafismo />
        <img src="/marca/logo-galwan-branco.png" alt="Galwan" />
        <div>
          <div className="rotulo" style={{ color: "rgba(255,255,255,.7)" }}>
            Central de Processos
          </div>
          <h1 className="login-manchete" style={{ marginTop: 14 }}>
            Como a Galwan <b>trabalha.</b>
          </h1>
          <p className="login-apoio">
            Cada processo, passo a passo, com o histórico de como evoluiu e tudo o que é preciso para executá-lo.
          </p>
        </div>
      </section>
      <section className="login-form">
        <FormLogin para={para ?? ""} />
      </section>
    </main>
  );
}
