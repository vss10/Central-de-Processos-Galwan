import Link from "next/link";
import type { AplicacaoNaEtapa } from "@/lib/tipos";
import { Icone } from "../Icone";

// Aplicação cadastrada citada numa etapa. Com acesso, abre a aplicação em outra aba; sem acesso,
// leva ao cartão dela, onde dá para pedir.
export function EtiquetaAplicacao({ a }: { a: AplicacaoNaEtapa }) {
  if (a.url) {
    return (
      <a href={a.url} target="_blank" rel="noopener noreferrer" className="ferramenta ferramenta-aplicacao">
        <Icone nome="aplicacao" tamanho={13} /> {a.nome} <Icone nome="externo" tamanho={12} />
        <span className="sr-only"> (abre em outra aba)</span>
      </a>
    );
  }
  return (
    <Link href={`/aplicacoes#aplicacao-${a.id}`} className="ferramenta ferramenta-aplicacao" data-restrita>
      <Icone nome="cadeado" tamanho={13} /> {a.nome}
      <span className="sr-only">: sem acesso, abra para pedir</span>
    </Link>
  );
}
