// Tipos compartilhados entre servidor e componentes de cliente (sempre serializáveis).
import type { Trecho } from "./arvore";

export type Papel = "ADMIN" | "GESTOR" | "MEMBRO";
export type Visibilidade = "SETOR" | "PUBLICO" | "OCULTO";
export type TipoEtapa = "TAREFA" | "SUBPROCESSO" | "DECISAO";
export type TipoAnexo = "SKILL" | "MODELO" | "DOCUMENTO" | "LINK";

export const ROTULO_PAPEL: Record<Papel, string> = {
  ADMIN: "Administrador",
  GESTOR: "Gestor do setor",
  MEMBRO: "Membro",
};

// O que cada papel pode fazer, dito do mesmo jeito no cadastro de pessoas e no texto da página.
export const DESCRICAO_PAPEL: Record<Papel, string> = {
  MEMBRO: "vê e documenta processos do setor.",
  GESTOR: "também edita qualquer processo do setor, cadastra as aplicações que o setor usa ou mantém e controla o acesso.",
  ADMIN: "gerencia tudo.",
};

export const ROTULO_ANEXO: Record<TipoAnexo, string> = {
  SKILL: "Skill do Claude",
  MODELO: "Modelo",
  DOCUMENTO: "Documento",
  LINK: "Link",
};

export type SetorMini = {
  id: string;
  nome: string;
  slug: string;
  sigla: string;
  cor: string;
};

export type UsuarioMini = { id: string; nome: string };

export type ProcessoResumo = {
  id: string;
  codigo: string;
  titulo: string;
  resumo: string;
  tags: string[];
  visibilidade: Visibilidade;
  arquivado: boolean;
  exemplo: boolean;
  setor: SetorMini;
  responsavel: UsuarioMini;
  versao: number;
  atualizadoEm: string;
  compartilhadoCom: string[];
  numeros: NumerosProcesso;
  // Sem acesso: só nome, código, setor e resumo; palavras-chave e responsável vêm vazios.
  restrito: boolean;
};

// Os números de um processo, calculados por numerosDoProcesso (arvore.ts) com a mesma regra no
// cabeçalho, nos cartões, na busca e no editor.
export type NumerosProcesso = {
  etapas: { min: number; max: number }; // etapas visíveis; com bifurcação, o menor e o maior total
  restritos: number; // subprocessos restritos, contados à parte das etapas
  setores: SetorMini[]; // setores por onde o processo passa, em qualquer caminho
  trechos: Trecho[]; // a faixa de percurso pelo primeiro caminho de cada bifurcação
};

export type AnexoView = {
  id: string;
  tipo: TipoAnexo;
  nome: string;
  descricao: string;
  arquivoNome: string | null;
  mime: string | null;
  tamanho: number | null;
  url: string | null;
  temArquivo: boolean;
};

export type NoSub = {
  processoId: string;
  codigo: string;
  titulo: string;
  resumo: string;
  setor: SetorMini;
  versao: number; // versão mostrada (a vigente, ou a da época numa versão antiga do pai)
  versaoVigente: number;
  restrito: boolean;
  // Restrito e oculto: vem sem título, código nem resumo, só com o setor.
  oculto: boolean;
  ciclo: boolean;
  arquivado: boolean;
  etapas: NoEtapa[];
};

// Um caminho de uma bifurcação, com as etapas próprias dele.
export type NoGalho = {
  id: string;
  titulo: string;
  descricao: string;
  etapas: NoEtapa[];
};

export type NoEtapa = {
  id: string;
  ordem: number;
  tipo: TipoEtapa;
  titulo: string;
  descricao: string;
  responsavel: string;
  prazo: string;
  ferramentas: string;
  aplicacoes: AplicacaoNaEtapa[]; // só as que a pessoa sabe que existem
  setor: SetorMini;
  anexos: AnexoView[];
  sub: NoSub | null;
  galhos: NoGalho[]; // só nas bifurcações (DECISAO)
};

// Formato que o editor envia ao salvar uma versão.
export type EtapaEntrada = {
  chave: string;
  tipo: TipoEtapa;
  titulo: string;
  descricao: string;
  responsavel: string;
  prazo: string;
  ferramentas: string;
  aplicacoes: string[]; // ids das aplicações usadas na etapa
  setorId: string | null;
  subprocessoId: string | null;
  galhoChave: string | null; // em qual galho a etapa está (vazio = tronco do processo)
  galhos: GalhoEntrada[]; // só nas bifurcações
};

export type GalhoEntrada = { chave: string; titulo: string; descricao: string };

export type AnexoEntrada = {
  chave: string;
  tipo: TipoAnexo;
  nome: string;
  descricao: string;
  arquivo: string | null;
  arquivoNome: string | null;
  mime: string | null;
  tamanho: number | null;
  url: string | null;
  etapaChave: string | null;
};

export type ProcessoEntrada = {
  processoId: string | null;
  versaoBase: number | null;
  setorId: string | null;
  visibilidade: Visibilidade | null; // só na criação; numa nova versão o acesso não muda
  titulo: string;
  resumo: string;
  tags: string[];
  objetivo: string;
  gatilho: string;
  resultado: string;
  instrucoes: string;
  mudancas: string;
  aplicacoes: string[]; // em que o processo inteiro acontece
  etapas: EtapaEntrada[];
  anexos: AnexoEntrada[];
};

export type Resultado<T extends object = object> = ({ ok: true } & T) | { ok: false; erro: string };

// Aplicação citada numa etapa. Sem acesso, vem sem o link.
export type AplicacaoNaEtapa = { id: string; nome: string; url: string | null };

// O que o editor oferece para vincular a uma etapa ou ao processo: as aplicações que a pessoa sabe
// que existem, com os setores que as usam.
export type AplicacaoParaVincular = { id: string; nome: string; usadaPor: SetorMini[] };

export type AplicacaoCartao = {
  id: string;
  nome: string;
  descricao: string;
  usadaPor: SetorMini[]; // na ordem do menu de setores; pelo menos um
  mantidaPor: SetorMini;
  observacaoManutencao: string; // quem mais cuida, fora o setor (ex.: "Opus")
  visibilidade: Visibilidade;
  // Só para quem vê a aplicação: sem acesso, o link não sai do servidor.
  url: string | null;
  restrita: boolean;
  editavel: boolean;
  compartilhadoCom: string[]; // só para quem edita
  jaPedido: string | null; // aviso do pedido do setor de quem vê, ainda sem resposta
  // Processos vigentes que usam a aplicação (no processo inteiro ou em alguma etapa), entre os que a
  // pessoa sabe que existem.
  usadaEm: { id: string; codigo: string; titulo: string }[];
};

export type AplicacaoEntrada = {
  aplicacaoId: string | null;
  usadaPorIds: string[]; // setores que usam; pelo menos um
  mantidaPorId: string;
  observacaoManutencao: string;
  nome: string;
  descricao: string;
  url: string;
  visibilidade: Visibilidade;
  setoresIds: string[]; // compartilhada também com estes setores, fora o público
};
