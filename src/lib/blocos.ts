// O texto das instruções visto pelo editor: trechos de texto intercalados com prints.
// No banco continua sendo Markdown — cada print é uma linha ![legenda](/api/imagens/<chave>) —,
// então o que já foi salvo, a leitura e a comparação de versões não mudam.
import { MARCADOR_ENVIO, MARCADOR_FALHA, urlImagem } from "./imagens";

// "falhou" guarda a prévia do print que não subiu, para tentar de novo sem perder a marcação.
// "removido" guarda o print tirado do texto enquanto a pessoa ainda pode desfazer, no mesmo lugar.
export type Bloco =
  | { id: string; tipo: "texto"; texto: string }
  | { id: string; tipo: "print"; chave: string; legenda: string }
  | { id: string; tipo: "enviando"; previa: string }
  | { id: string; tipo: "falhou"; previa: string; erro: string }
  | { id: string; tipo: "removido"; chave: string; legenda: string };

const LINHA_PRINT = /^!\[([^\]]*)\]\(\/api\/imagens\/([a-f0-9]{32})\)$/;

// Linha que o editor escreve no lugar de um print que está subindo ou que falhou (veja juntar).
function ehPrintPendente(linha: string) {
  const l = linha.trim();
  return l.startsWith(MARCADOR_ENVIO) || l.startsWith(MARCADOR_FALHA);
}

// O texto sem os prints que estavam subindo ou que falharam. Quando o campo sai da tela (etapa
// duplicada, ou removida e desfeita), a prévia e o arquivo desses prints se perdem com ele: sem nada
// para mostrar nem para reenviar, a linha só travaria o salvar.
export function semPrintPendente(markdown: string) {
  return markdown
    .split("\n")
    .filter((l) => !ehPrintPendente(l))
    .join("\n");
}

// Colchete ou quebra de linha na legenda quebrariam a sintaxe do Markdown.
export const limparLegenda = (legenda: string) => legenda.replace(/[[\]\r\n]/g, " ");

// Garante a forma que o editor desenha: começa e termina em texto, e texto e print se alternam
// (dois prints seguidos ganham um texto vazio entre eles; dois textos seguidos viram um só).
export function normalizar(blocos: Bloco[], novoId: () => string): Bloco[] {
  const saida: Bloco[] = [];
  for (const b of blocos) {
    const anterior = saida[saida.length - 1];
    if (b.tipo === "texto") {
      if (anterior?.tipo === "texto") {
        saida[saida.length - 1] = { ...anterior, texto: [anterior.texto, b.texto].filter(Boolean).join("\n") };
      } else saida.push(b);
    } else {
      if (!anterior || anterior.tipo !== "texto") saida.push({ id: novoId(), tipo: "texto", texto: "" });
      saida.push(b);
    }
  }
  if (saida[saida.length - 1]?.tipo !== "texto") saida.push({ id: novoId(), tipo: "texto", texto: "" });
  return saida;
}

export function dividir(markdown: string, novoId: () => string): Bloco[] {
  const blocos: Bloco[] = [];
  let linhas: string[] = [];
  const fecharTexto = () => {
    blocos.push({ id: novoId(), tipo: "texto", texto: linhas.join("\n") });
    linhas = [];
  };
  for (const linha of semPrintPendente(markdown).split("\n")) {
    const m = LINHA_PRINT.exec(linha.trim());
    if (!m) {
      linhas.push(linha);
      continue;
    }
    fecharTexto();
    blocos.push({ id: novoId(), tipo: "print", legenda: m[1], chave: m[2] });
  }
  fecharTexto();
  return normalizar(blocos, novoId);
}

export function juntar(blocos: Bloco[]): string {
  return blocos
    .flatMap((b) => {
      if (b.tipo === "texto") return b.texto ? [b.texto] : [];
      if (b.tipo === "print") return [`![${limparLegenda(b.legenda)}](${urlImagem(b.chave)})`];
      if (b.tipo === "removido") return [];
      if (b.tipo === "falhou") return [`${MARCADOR_FALHA}${b.id})`];
      return [`${MARCADOR_ENVIO}${b.id}…)`];
    })
    .join("\n");
}

// Coloca `novos` no ponto `pos` do bloco de texto `idTexto`, dividindo o texto em dois.
export function inserirEm(blocos: Bloco[], idTexto: string, pos: number, novos: Bloco[], novoId: () => string): Bloco[] {
  const i = blocos.findIndex((b) => b.id === idTexto && b.tipo === "texto");
  if (i < 0) return normalizar([...blocos, ...novos], novoId);
  const alvo = blocos[i] as Extract<Bloco, { tipo: "texto" }>;
  const antes = alvo.texto.slice(0, pos).replace(/\n$/, "");
  const depois = alvo.texto.slice(pos).replace(/^\n/, "");
  const meio = novos.flatMap((b, j) => (j === 0 ? [b] : [{ id: novoId(), tipo: "texto" as const, texto: "" }, b]));
  return normalizar(
    [
      ...blocos.slice(0, i),
      { ...alvo, texto: antes },
      ...meio,
      { id: novoId(), tipo: "texto", texto: depois },
      ...blocos.slice(i + 1),
    ],
    novoId,
  );
}
