"use client";

// Execuções em andamento neste navegador, para retomar do Início. O progresso só existe no
// navegador, então a lista aparece depois de montar: no servidor e na primeira renderização ela
// fica vazia, e as duas não divergem.
import Link from "next/link";
import { useEffect, useState } from "react";
import { chaveExecucao, lerProgresso } from "@/lib/progresso";
import { Icone } from "./Icone";

type ProcessoBasico = { id: string; codigo: string; titulo: string; versao: number };
type EmAndamento = ProcessoBasico & { etapa?: string; em: number };

const LIMITE = 3;

export function ContinuarExecucao({ processos }: { processos: ProcessoBasico[] }) {
  const [lista, setLista] = useState<EmAndamento[]>([]);

  useEffect(() => {
    const andamento: EmAndamento[] = [];
    for (const p of processos) {
      const salvo = lerProgresso(chaveExecucao(p.id, p.versao));
      if (!salvo || salvo.concluida || (!salvo.feitos.length && salvo.atual === 0)) continue;
      andamento.push({ ...p, etapa: salvo.etapa, em: salvo.em ?? 0 });
    }
    setLista(andamento.sort((a, b) => b.em - a.em).slice(0, LIMITE));
  }, [processos]);

  if (!lista.length) return null;
  return (
    <section className="continuar" aria-labelledby="continuar-titulo">
      <h2 id="continuar-titulo" className="titulo-secao">
        Continuar execução
      </h2>
      <ul className="continuar-lista">
        {lista.map((p) => (
          <li key={p.id}>
            <Link href={`/executar/${p.id}`} className="continuar-linha">
              <span className="codigo">{p.codigo}</span>
              <span className="continuar-titulo">{p.titulo}</span>
              <span className="suave continuar-onde">{p.etapa ? `parou na etapa ${p.etapa}` : "execução em andamento"}</span>
              <span className="continuar-acao">
                Continuar <Icone nome="seta-direita" tamanho={16} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
