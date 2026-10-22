"use client";

// Cartão de boas-vindas do Início, com três caminhos reais para conhecer a Central. Some quando a
// pessoa dispensa, e a escolha fica guardada neste navegador. Só aparece depois de montar: o
// servidor não sabe o que está no localStorage, e desenhar antes trocaria o conteúdo na hidratação.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icone } from "./Icone";

const CHAVE = "galwan:primeiros-passos-dispensado";

// `exemplo`: de preferência um processo de exemplo, que se pode executar sem cuidado.
// `focoDepois`: id do que recebe o foco quando o cartão some (o X sai da tela com ele).
export function PrimeirosPassos({
  exemplo,
  focoDepois,
}: {
  exemplo?: { id: string; codigo: string; titulo: string; ehExemplo: boolean };
  focoDepois: string;
}) {
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    try {
      setVisivel(localStorage.getItem(CHAVE) !== "1");
    } catch {
      setVisivel(true);
    }
  }, []);

  function dispensar() {
    setVisivel(false);
    (document.getElementById(focoDepois) ?? document.getElementById("conteudo"))?.focus();
    try {
      localStorage.setItem(CHAVE, "1");
    } catch {
      // Sem acesso ao armazenamento (janela privada): só não fica lembrado.
    }
  }

  if (!visivel) return null;
  return (
    <section className="cartao primeiros-passos" aria-labelledby="primeiros-passos-titulo">
      <div className="cartao-titulo">
        <h2 id="primeiros-passos-titulo" className="titulo-secao">
          Primeiros passos
        </h2>
        <button type="button" className="btn btn-fantasma btn-icone btn-sm" onClick={dispensar} aria-label="Dispensar primeiros passos">
          <Icone nome="fechar" tamanho={16} />
        </button>
      </div>
      <ol className="primeiros-passos-lista">
        {exemplo && (
          <>
            <li>
              <Link href={`/processos/${exemplo.id}`}>Veja um processo que passa por mais de um setor</Link>
              <span className="suave">
                {exemplo.codigo} · {exemplo.titulo}
              </span>
            </li>
            <li>
              <Link href={`/executar/${exemplo.id}`}>Execute o mesmo processo, etapa por etapa</Link>
              <span className="suave">
                {exemplo.ehExemplo ? "É um exemplo: pode marcar à vontade. " : ""}O progresso fica só neste navegador.
              </span>
            </li>
          </>
        )}
        <li>
          <Link href="/processos/novo">Documentar processo</Link>
          <span className="suave">Descreva como um processo do seu setor é feito hoje.</span>
        </li>
      </ol>
    </section>
  );
}
