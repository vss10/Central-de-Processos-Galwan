// Funções puras de texto, usadas no servidor e no navegador.
//
// Glossário da interface: uma palavra por conceito, porque nome diferente sugere coisa diferente
// para quem não é técnico.
// - etapa (nunca bloco, caixinha nem passo); "Etapa 4 de 15" é só progresso, o identificador é a
//   numeração (1.2, 2A.1);
// - subprocesso, com o verbo "encaixar subprocesso" (nunca processo encaixado);
// - bifurcação e caminho (nunca galho nem gatilho);
// - setor (nunca departamento);
// - ações: "Documentar processo", "Executar processo" / "Continuar execução", "Registrar nova versão";
// - abas: Etapas, Contexto e anexos, Histórico, Onde é usado, Acesso;
// - acesso: "Toda a Galwan" / "Só o setor" (nunca Público).
// A terminologia Galwan (condômino, fração ideal, adesão ao condomínio, taxa de administração,
// coligada) fica como está. Contagens usam plural() de formatos.ts, nunca "(s)".
import { normalizar, plural } from "./formatos";
import type { NumerosProcesso } from "./tipos";

// O print vira "(ver print)" colado ao texto que o anuncia: "indicado abaixo:" + print fica
// "indicado abaixo (ver print)", e a prévia não termina apontando para algo que não aparece.
export function previaTexto(md: string, max = 160) {
  const limpo = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/(?:[:\s]*!\[[^\]]*\]\([^)]*\))+/g, " (ver print)")
    .replace(/\[[ xX]\]\s*/g, "")
    .replace(/[#>*_`~|]/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\n+/g, " · ")
    .replace(/\s+/g, " ")
    .trim();
  return limpo.length > max ? `${limpo.slice(0, max - 1)}…` : limpo;
}

// "Comercial, Jurídico e Financeiro"
export function juntarComE(itens: string[]) {
  return itens.length < 2 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

// Etapas de um setor quando parte delas está num subprocesso restrito: quantas há lá dentro não
// se sabe, então o número fica só para as que a pessoa vê.
export function contagemEtapas(visiveis: number, restritos: number) {
  if (!restritos) return `${visiveis} ${visiveis === 1 ? "etapa" : "etapas"}`;
  if (!visiveis) return "etapas restritas";
  return `${visiveis} ${visiveis === 1 ? "etapa" : "etapas"} e outras restritas`;
}

// As etapas do processo, ditas do mesmo jeito no cabeçalho, nos cartões, na busca e no editor:
// "15 etapas", "6 a 7 etapas", "5 etapas visíveis · 2 subprocessos restritos". Em partes, para
// quem mostra poder manter cada uma inteira numa linha (ContagemProcesso, em basicos.tsx).
export function partesDaContagem(n: Pick<NumerosProcesso, "etapas" | "restritos">): string[] {
  const { min, max } = n.etapas;
  if (!max && n.restritos) return ["etapas restritas"];
  const quantas = min === max ? `${max}` : `${min} a ${max}`;
  const nome = n.restritos ? (max === 1 ? "etapa visível" : "etapas visíveis") : max === 1 ? "etapa" : "etapas";
  if (!n.restritos) return [`${quantas} ${nome}`];
  return [`${quantas} ${nome}`, plural(n.restritos, "subprocesso restrito", "subprocessos restritos")];
}

export function contagemDoProcesso(n: Pick<NumerosProcesso, "etapas" | "restritos">) {
  return partesDaContagem(n).join(" · ");
}

// A mesma orientação no Fluxo, no painel da etapa e na página bloqueada. O pedido de acesso vai
// para quem, pelas regras de acesso, pode compartilhar: o responsável e o gestor do setor dono.
// Sem código é a parte oculta, que não se pede porque a pessoa nem sabe qual processo é.
export function avisoRestrito(setor: string, codigo?: string, oculto = false) {
  if (oculto) return `O setor ${setor} conduz esta parte, que não é aberta a outros setores.`;
  return codigo
    ? `O setor ${setor} conduz esta parte (${codigo}). Para ver as etapas, peça acesso: o pedido vai para o responsável e o gestor do setor ${setor}.`
    : `O setor ${setor} conduz este processo. Para ver as etapas, peça acesso: o pedido vai para o responsável e o gestor do setor ${setor}.`;
}

// "o gestor do setor Financeiro" / "os gestores dos setores Comercial e Administrativo"
export const gestoresDosSetores = (setores: string[]) =>
  setores.length > 1 ? `os gestores dos setores ${juntarComE(setores)}` : `o gestor do setor ${setores[0] ?? ""}`;

// O mesmo aviso no botão e na página bloqueada quando o setor da pessoa já pediu acesso; `quem`
// vazio é a própria pessoa. A aplicação não tem responsável: o pedido fica com os gestores dos
// setores que a usam (`setorDono` é a lista deles).
export function avisoJaPedido(quem: string | null, setor: string, quando: string, setorDono: string | string[], aplicacao = false) {
  const donos = Array.isArray(setorDono) ? setorDono : [setorDono];
  const comQuem = aplicacao ? gestoresDosSetores(donos) : `o responsável e o gestor do setor ${juntarComE(donos)}`;
  return `${quem ? `${quem} já pediu` : "Você já pediu"} acesso para o setor ${setor} em ${quando}. O pedido está com ${comQuem}.`;
}

// O subprocesso oculto aparece no fluxo de quem não o vê só como uma etapa do setor dele.
export const tituloOculto = (setor: string) => `Etapa restrita do setor ${setor}`;

// Itens de lista de tarefas ("- [ ] Documentos pessoais") fora dos blocos de código.
export function contarTarefas(md: string) {
  return md.replace(/```[\s\S]*?```/g, "").match(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\](?=\s|$)/gm)?.length ?? 0;
}

// A frase de um evento (atividade recente do Início e registro de atividades), montada pelo tipo:
// o título do processo entra entre `verbo` e `complemento`, e a nota (o "o que mudou" de uma
// versão) vai numa linha à parte. Um evento que não se reconhece fica com a descrição inteira, e o
// título vai para a linha de baixo. `notaInteira` é para o registro, que guarda o texto todo.
export type FraseEvento = { verbo: string; complemento: string; nota: string; tituloNaFrase: boolean };

export function fraseDoEvento(tipo: string, descricao: string, notaInteira = false): FraseEvento {
  const frase = (verbo: string, complemento = "", nota = "") => ({ verbo, complemento, nota, tituloNaFrase: true });
  if (tipo === "CRIOU") return frase("documentou");
  if (tipo === "ARQUIVOU") return frase("arquivou");
  if (tipo === "REATIVOU") return frase("reativou");
  const versao = /^registrou a versão (\d+)(?::\s*([\s\S]*))?$/.exec(descricao);
  if (tipo === "NOVA_VERSAO" && versao) {
    // No Início, só a primeira frase: a nota tem duas linhas, e o corte não cai no meio de uma
    // frase. O texto inteiro fica no histórico do processo e no registro.
    const texto = (versao[2] ?? "").trim();
    const nota = notaInteira ? texto : texto.split(/(?<=[.!?])\s+/)[0];
    return frase(`registrou a versão ${versao[1]} de`, "", nota);
  }
  if (tipo === "ACESSO") {
    // A primeira forma é a dos eventos gravados antes do glossário.
    if (/^(tornou o processo público|abriu o processo para toda a Galwan)/.test(descricao)) return frase("abriu", " para toda a Galwan");
    const com = /^compartilhou com (.+)$/.exec(descricao);
    if (com) return frase("compartilhou", ` com ${com[1]}`);
    const restrito = /^restringiu o acesso ao setor (.+)$/.exec(descricao);
    if (restrito) return frase("restringiu", ` ao setor ${restrito[1]}`);
    const oculto = /^ocultou o processo dos outros setores(?: e compartilhou com (.+))?$/.exec(descricao);
    if (oculto) return frase("ocultou", " dos outros setores", oculto[1] ? `Compartilhado com ${oculto[1]}.` : "");
    const liberou = /^liberou o acesso ao setor (.+), a pedido de (.+)$/.exec(descricao);
    if (liberou) return frase("liberou", ` para o setor ${liberou[1]}`, `A pedido de ${liberou[2]}.`);
    const recusou = /^recusou o pedido de acesso do setor (.+), feito por (.+)$/.exec(descricao);
    if (recusou) return frase("recusou o pedido de acesso a", ` do setor ${recusou[1]}`, `Feito por ${recusou[2]}.`);
  }
  const pediu = /^pediu acesso para o setor (.+)$/.exec(descricao);
  if (tipo === "PEDIU_ACESSO" && pediu) return frase("pediu acesso a", ` para o setor ${pediu[1]}`);
  const responsavel = /^passou a responsabilidade (?:de (.+) )?para (.+)$/.exec(descricao);
  if (tipo === "RESPONSAVEL" && responsavel) {
    return frase("passou a responsabilidade de", ` para ${responsavel[2]}`, responsavel[1] ? `Antes, com ${responsavel[1]}.` : "");
  }
  if (tipo === "REVISOU") return frase("confirmou que", " continua igual", "Revisão sem nova versão.");
  const prazo = /^passou a pedir revisão (a cada .+)$/.exec(descricao);
  if (tipo === "PRAZO_REVISAO" && prazo) return frase("passou a pedir revisão de", ` ${prazo[1]}`);
  if (tipo === "PRAZO_REVISAO") return frase("deixou de pedir revisão periódica de");
  const ajuste = ajusteDoEvento(tipo, descricao);
  if (ajuste?.campo === "titulo") return frase("renomeou", "", `Antes se chamava “${ajuste.antes}”.`);
  if (ajuste?.campo === "resumo") return frase("alterou o resumo de");
  return { verbo: descricao, complemento: "", nota: "", tituloNaFrase: false };
}

// Título ou resumo mudado sem nova versão (editarTituloResumo), com o valor de antes. `antes` vazio:
// o resumo não existia.
export function ajusteDoEvento(tipo: string, descricao: string): { campo: "titulo" | "resumo"; antes: string } | null {
  const titulo = /^renomeou o processo, que se chamava “([\s\S]*)”$/.exec(descricao);
  if (tipo === "RENOMEOU" && titulo) return { campo: "titulo", antes: titulo[1] };
  const resumo = /^alterou o resumo, que (?:era “([\s\S]*)”|estava vazio)$/.exec(descricao);
  if (tipo === "RESUMO" && resumo) return { campo: "resumo", antes: resumo[1] ?? "" };
  return null;
}

export function listaFerramentas(texto: string) {
  return texto
    .split(/[,;\n]/)
    .map((f) => f.trim())
    .filter(Boolean);
}

// As ferramentas escritas à mão, sem repetir a aplicação vinculada à etapa que tem o mesmo nome.
export function ferramentasAlemDasAplicacoes(texto: string, aplicacoes: { nome: string }[]) {
  const nomes = new Set(aplicacoes.map((a) => normalizar(a.nome).trim()));
  return listaFerramentas(texto).filter((f) => !nomes.has(normalizar(f)));
}

// "TI / Opus": o setor que mantém a aplicação e, se houver, quem mais cuida dela.
export const quemMantem = (setor: string, observacao: string) => (observacao ? `${setor} / ${observacao}` : setor);

// Texto em partes, com `realce` nas que casam com algum termo da busca. Compara sem acento e sem
// caixa, como o filtro da busca, mas devolve o texto original.
export function partesRealce(texto: string, termos: string[]): { texto: string; realce: boolean }[] {
  const sem = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Cada caractere do original, sem acento; a posição no texto comparado aponta para o original.
  let comparado = "";
  const origem: number[] = [];
  for (let i = 0; i < texto.length; i++) {
    for (const c of sem(texto[i])) {
      comparado += c;
      origem.push(i);
    }
  }
  const marcado = new Array<boolean>(texto.length).fill(false);
  for (const termo of termos.map(sem).filter(Boolean)) {
    for (let p = comparado.indexOf(termo); p >= 0; p = comparado.indexOf(termo, p + termo.length)) {
      for (let k = p; k < p + termo.length; k++) marcado[origem[k]] = true;
    }
  }
  const partes: { texto: string; realce: boolean }[] = [];
  for (let i = 0; i < texto.length; i++) {
    const ultima = partes[partes.length - 1];
    if (ultima && ultima.realce === marcado[i]) ultima.texto += texto[i];
    else partes.push({ texto: texto[i], realce: marcado[i] });
  }
  return partes;
}

// Pedaço do texto em volta do primeiro termo encontrado, para mostrar por que o resultado apareceu.
// Sem termo no texto, devolve vazio.
export function trechoEmVolta(texto: string, termos: string[], max = 110) {
  const partes = partesRealce(texto, termos);
  let pos = 0;
  const inicio = partes.findIndex((p) => {
    if (p.realce) return true;
    pos += p.texto.length;
    return false;
  });
  if (inicio < 0) return "";
  if (texto.length <= max) return texto;
  const de = Math.max(0, pos - Math.floor(max / 3));
  const ate = Math.min(texto.length, de + max);
  return `${de > 0 ? "…" : ""}${texto.slice(de, ate).trim()}${ate < texto.length ? "…" : ""}`;
}
