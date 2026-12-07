// Peças visuais simples, usadas tanto no servidor quanto no navegador.
import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Trecho } from "@/lib/arvore";
import { estiloSetor } from "@/lib/cores";
import { iniciais, plural } from "@/lib/formatos";
import { chaveDaUrl } from "@/lib/imagens";
import { contagemEtapas, juntarComE, partesDaContagem } from "@/lib/texto";
import type { NumerosProcesso, ProcessoResumo, SetorMini, Visibilidade } from "@/lib/tipos";
import { Icone } from "./Icone";
import { ImagemPrint } from "./ImagemPrint";

// Com `passa`, o chip marca que o processo passa para este setor ("→ Jurídico").
export function ChipSetor({
  setor,
  link = false,
  passa = false,
}: {
  setor: Pick<SetorMini, "nome" | "cor" | "slug">;
  link?: boolean;
  passa?: boolean;
}) {
  if (passa) {
    return (
      <span className="chip-setor" data-passa style={estiloSetor(setor.cor)}>
        <Icone nome="seta-direita" tamanho={12} />
        <span className="sr-only">passa para </span>
        {setor.nome}
      </span>
    );
  }
  if (link) {
    return (
      <Link href={`/setores/${setor.slug}`} className="chip-setor" style={estiloSetor(setor.cor)}>
        {setor.nome}
      </Link>
    );
  }
  return (
    <span className="chip-setor" style={estiloSetor(setor.cor)}>
      {setor.nome}
    </span>
  );
}

export function PontosSetores({ setores }: { setores: Pick<SetorMini, "id" | "nome" | "cor">[] }) {
  return (
    <span className="pontos-setores" title={`Passa por: ${setores.map((s) => s.nome).join(", ")}`}>
      {setores.map((s) => (
        <i key={s.id} style={estiloSetor(s.cor)} />
      ))}
    </span>
  );
}

export function Avatar({ nome, pequeno = false }: { nome: string; pequeno?: boolean }) {
  return (
    <span className={`avatar${pequeno ? " pequeno" : ""}`} aria-hidden>
      {iniciais(nome)}
    </span>
  );
}

// `nomes`: os setores com quem o processo foi compartilhado, quando a tela já os tem.
export function SeloAcesso({
  visibilidade,
  compartilhado,
  nomes,
}: {
  visibilidade: Visibilidade | string;
  compartilhado: number;
  nomes?: string[];
}) {
  if (visibilidade === "PUBLICO") {
    return (
      <span className="selo acesso">
        <Icone nome="globo" tamanho={13} /> Toda a Galwan
      </span>
    );
  }
  if (visibilidade === "OCULTO") {
    return (
      <span className="selo acesso" title="Os outros setores não veem nem o nome">
        <Icone nome="olho-fechado" tamanho={13} /> Oculto
      </span>
    );
  }
  if (compartilhado > 0) {
    return (
      <span className="selo acesso" title={nomes?.length ? `Compartilhado com ${juntarComE(nomes)}` : "Compartilhado com outros setores"}>
        <Icone nome="compartilhar" tamanho={13} /> Compartilhado
      </span>
    );
  }
  return (
    <span className="selo acesso">
      <Icone nome="cadeado" tamanho={13} /> Só o setor
    </span>
  );
}

// Largura de um trecho: proporcional às etapas visíveis. A parte restrita tem largura fixa, porque
// quantas etapas há lá dentro não se sabe, e o tamanho não pode sugerir um número.
function largura(t: Trecho) {
  return { flexGrow: t.passos - t.restritos, ...(t.restritos > 0 && { flexBasis: "var(--largura-restrito)" }) };
}

const restrito = (t: Trecho) => (t.restritos === 0 ? undefined : t.restritos === t.passos ? "todo" : "parte");

// O mesmo limite da container query que troca o nome pela sigla em cada trecho (processo.css).
const LIMITE_SIGLA = 130;

// Se um trecho fica estreito demais para o nome, a faixa inteira passa para as siglas: nomes e
// siglas misturados pareceriam coisas diferentes. No computador, com até quatro trechos, cada um
// tem largura para o nome (processo.css), e isso só acontece no celular ou com muitos trechos.
// Cada trecho é observado, porque trocar de caminho muda as larguras sem mudar a da faixa.
function medirSiglas(ol: HTMLOListElement | null) {
  if (!ol) return;
  const medir = () => {
    const estreito = [...ol.children].some((li) => li.getBoundingClientRect().width <= LIMITE_SIGLA);
    ol.toggleAttribute("data-siglas", estreito);
  };
  const observador = new ResizeObserver(medir);
  observador.observe(ol);
  for (const li of ol.children) observador.observe(li);
  return () => observador.disconnect();
}

// Faixa de percurso: as faixas diagonais da marca carregando dado. Cada trecho de setor tem
// largura proporcional às etapas, e o corte diagonal aparece só onde o setor muda (troca de mãos).
// "cabecalho" fica na base do cabeçalho do processo, "fina" nos cartões e na busca e "execucao"
// no topo do Executar, com cada trecho se preenchendo conforme as etapas são concluídas.
// Mora aqui, e não em processo/pecas.tsx, porque os cartões são renderizados no servidor. Eles só
// usam a fina; a medição das siglas é das outras duas, que só aparecem em componentes de cliente.
export function FaixaPercurso({
  trechos,
  variante,
  atual,
  feitos,
  depois = [],
  aoEscolherTrecho,
}: {
  trechos: Trecho[];
  variante: "cabecalho" | "fina" | "execucao";
  atual?: number; // índice do passo atual: o trecho dele ganha o fio vermelho
  feitos?: number[]; // execução: passos concluídos em cada trecho
  // Execução parada numa bifurcação: os trechos que vêm depois de qualquer caminho, tracejados.
  depois?: Trecho[];
  aoEscolherTrecho?: (t: Trecho) => void;
}) {
  if (!trechos.length) return null;

  if (variante === "fina") {
    return (
      <div className="faixa faixa-fina" role="img" aria-label={`Passa por ${juntarComE(trechos.map((t) => t.setor.nome))}`}>
        {trechos.map((t, i) => (
          <i key={i} className="faixa-trecho" style={{ ...estiloSetor(t.setor.cor), ...largura(t) }} data-restrito={restrito(t)} />
        ))}
      </div>
    );
  }

  return (
    <ol
      ref={medirSiglas}
      className={`faixa faixa-${variante}`}
      aria-label="Percurso entre setores"
      data-muitos={trechos.length + depois.length > 4 || undefined}
    >
      {trechos.map((t, i) => {
        const ehAtual = atual !== undefined && atual >= t.inicio && atual < t.inicio + t.passos;
        const feitosAqui = feitos?.[i] ?? 0;
        const contagem =
          variante === "execucao" ? `${feitosAqui} de ${t.passos}` : contagemEtapas(t.passos - t.restritos, t.restritos);
        // Sem o substantivo, "0 de 4" não diz ao leitor de tela o que está sendo contado.
        const contagemFalada =
          variante === "execucao"
            ? `${contagem} concluídas${t.restritos ? `, incluindo ${plural(t.restritos, "parte restrita", "partes restritas")}` : ""}`
            : contagem;
        // O cadeado fica junto do nome: na execução, o rótulo tem duas linhas, e a de baixo é a contagem.
        const rotulo = (
          <>
            <span className="faixa-setor">
              <span className="faixa-nome" aria-hidden>
                {t.setor.nome}
              </span>
              <span className="faixa-sigla" aria-hidden>
                {t.setor.sigla}
              </span>
              {t.restritos > 0 && <Icone nome="cadeado" tamanho={14} />}
            </span>
            <span className="faixa-conta" aria-hidden>
              {contagem}
            </span>
            {/* Com a sigla no nome, quem usa comando de voz acha o trecho pelo que está escrito nele. */}
            <span className="sr-only">
              {t.setor.nome}
              {t.setor.sigla && t.setor.sigla !== t.setor.nome && ` (${t.setor.sigla})`}, {contagemFalada}, a partir da etapa{" "}
              {t.primeira}
            </span>
          </>
        );
        return (
          <li
            key={i}
            className="faixa-trecho"
            style={{
              ...estiloSetor(t.setor.cor),
              ...largura(t),
              ...(variante === "execucao" && { ["--feito" as string]: `${(feitosAqui / t.passos) * 100}%` }),
            }}
            aria-current={ehAtual ? "step" : undefined}
            data-restrito={restrito(t)}
            data-completo={(variante === "execucao" && feitosAqui >= t.passos) || undefined}
          >
            {aoEscolherTrecho ? (
              <button
                type="button"
                className="faixa-rotulo"
                onClick={() => aoEscolherTrecho(t)}
                title={t.primeira === t.ultima ? `Ir para a etapa ${t.primeira}` : `Ir para as etapas ${t.primeira} a ${t.ultima}`}
              >
                {rotulo}
              </button>
            ) : (
              <span className="faixa-rotulo">{rotulo}</span>
            )}
          </li>
        );
      })}
      {depois.map((t, i) => (
        <li key={`depois-${i}`} className="faixa-trecho" style={{ ...estiloSetor(t.setor.cor), ...largura(t) }} data-previsto>
          <span className="faixa-rotulo">
            <span className="faixa-setor">
              <span className="faixa-nome" aria-hidden>
                {t.setor.nome}
              </span>
              <span className="faixa-sigla" aria-hidden>
                {t.setor.sigla}
              </span>
            </span>
            <span className="faixa-conta" aria-hidden>
              depois do caminho
            </span>
            <span className="sr-only">
              {t.setor.nome}, {plural(t.passos, "etapa", "etapas")} depois do caminho escolhido
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

// A contagem do processo com cada parte inteira ("5 etapas visíveis", "2 subprocessos restritos",
// "4 setores"): a linha só quebra entre as partes, e o número não fica longe do que ele conta.
// `comSetores` acrescenta os setores quando são mais de um; `passagens`, as passagens entre eles.
export function ContagemProcesso({
  numeros,
  comSetores = false,
  passagens = 0,
}: {
  numeros: NumerosProcesso;
  comSetores?: boolean;
  passagens?: number;
}) {
  const partes = [
    ...partesDaContagem(numeros),
    ...(comSetores && numeros.setores.length > 1 ? [plural(numeros.setores.length, "setor", "setores")] : []),
    ...(passagens > 0 ? [plural(passagens, "passagem", "passagens")] : []),
  ];
  return (
    <span className="contagem-processo">
      {partes.map((parte, i) => (
        <Fragment key={parte}>
          {i > 0 && " · "}
          <span>{parte}</span>
        </Fragment>
      ))}
    </span>
  );
}

// `destaque`: os setores marcados num filtro "Passa por". Com ele, o cartão diz por quais setores o
// processo passa, com os marcados em negrito, para mostrar quem mais entra junto.
export function CartaoProcesso({ p, destaque = [] }: { p: ProcessoResumo; destaque?: string[] }) {
  // Sem acesso, o cartão mostra só o que a pessoa pode saber: setor, nome, código e resumo. Abrir
  // leva à página bloqueada, onde ela pede acesso.
  if (p.restrito) {
    return (
      <Link href={`/processos/${p.id}`} className="cp" data-restrito style={estiloSetor(p.setor.cor)}>
        <div className="cp-topo">
          <ChipSetor setor={p.setor} />
          <span className="selo acesso">
            <Icone nome="cadeado" tamanho={13} /> Sem acesso
          </span>
          {p.arquivado && <span className="selo arquivado">Arquivado</span>}
        </div>
        <h3 className="cp-titulo">{p.titulo}</h3>
        {p.resumo && <p className="cp-resumo">{p.resumo}</p>}
        <p className="cp-conta">Processo do setor {p.setor.nome}. Abra para pedir acesso.</p>
        <div className="cp-rodape">
          <span className="codigo">{p.codigo}</span>
        </div>
      </Link>
    );
  }
  return (
    <Link href={`/processos/${p.id}`} className="cp" style={estiloSetor(p.setor.cor)}>
      <div className="cp-topo">
        <ChipSetor setor={p.setor} />
        <SeloAcesso visibilidade={p.visibilidade} compartilhado={p.compartilhadoCom.length} />
        {p.exemplo && <span className="selo exemplo">Exemplo</span>}
        {p.arquivado && <span className="selo arquivado">Arquivado</span>}
      </div>
      <h3 className="cp-titulo">{p.titulo}</h3>
      {p.resumo && <p className="cp-resumo">{p.resumo}</p>}
      <FaixaPercurso variante="fina" trechos={p.numeros.trechos} />
      <p className="cp-conta">
        <ContagemProcesso numeros={p.numeros} comSetores />
      </p>
      {destaque.length > 0 && p.numeros.setores.length > 1 && (
        <p className="cp-passa">
          Passa por{" "}
          {p.numeros.setores.map((s, i) => (
            <Fragment key={s.id}>
              {i > 0 && (i === p.numeros.setores.length - 1 ? " e " : ", ")}
              <span className="cp-passa-setor" style={estiloSetor(s.cor)} data-marcado={destaque.includes(s.id) || undefined}>
                {s.nome}
              </span>
            </Fragment>
          ))}
        </p>
      )}
      <div className="cp-rodape">
        <span className="codigo">{p.codigo}</span>
        <span className="selo versao">v{p.versao}</span>
        <span className="pessoa">
          <Avatar nome={p.responsavel.nome} pequeno />
        </span>
      </div>
    </Link>
  );
}

// Fora do componente de propósito: o React compara os componentes pela identidade, e uma função
// nova a cada renderização desmontaria o elemento (o print recarregaria, a caixa marcada perderia
// o foco).
const COMPONENTES_BASE: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer noopener" />,
  // Só prints guardados na Central; imagem de outro endereço não é carregada.
  img: ({ src, alt }) => {
    const chave = chaveDaUrl(src);
    return chave ? <ImagemPrint chave={chave} legenda={alt ?? ""} /> : <span className="suave">[imagem externa não exibida]</span>;
  },
};

// `componentes` troca elementos do texto (no Executar, a lista de tarefas que se marca) e precisa
// ter identidade estável, pelo mesmo motivo. Sem ele, as caixas da lista de tarefas ficam desabilitadas.
export function Markdown({ texto, componentes }: { texto: string; componentes?: Components }) {
  if (!texto.trim()) return null;
  return (
    <div className="md">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={componentes ? { ...COMPONENTES_BASE, ...componentes } : COMPONENTES_BASE}>
        {texto}
      </ReactMarkdown>
    </div>
  );
}

// Grafismo de faixas diagonais da marca (Branding Book 3.4.3). 100 de deslocamento em 400 de
// altura põe as faixas a 14° da vertical: o ângulo do G, da lasca e dos cortes da Faixa de percurso.
export function Grafismo({ className = "grafismo" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 600 400" preserveAspectRatio="xMaxYMid slice" aria-hidden>
      <g fill="#002142">
        <polygon points="380,400 460,400 560,0 480,0" opacity="0.85" />
        <polygon points="520,400 600,400 700,0 620,0" opacity="0.85" />
        <polygon points="240,400 290,400 390,0 340,0" opacity="0.45" />
      </g>
      <rect x="0" y="392" width="90" height="8" fill="#a90a12" />
    </svg>
  );
}

// Título de página com o contraste de peso da marca (uma palavra em <b>), o marcador vermelho e o
// texto de apoio. `children` são as ações, à direita do título (embaixo dele, quando não cabem).
export function CabecalhoPagina({
  trilha,
  titulo,
  apoio,
  children,
}: {
  trilha?: ReactNode;
  titulo: ReactNode;
  apoio?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="cabecalho-pagina">
      <div>
        {trilha}
        <h1 className="titulo-pagina">{titulo}</h1>
        <span className="marcador" />
        {apoio && <p className="apoio cabecalho-apoio">{apoio}</p>}
      </div>
      {children}
    </div>
  );
}

export function Vazio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="vazio">
      <h3>{titulo}</h3>
      {children}
    </div>
  );
}
