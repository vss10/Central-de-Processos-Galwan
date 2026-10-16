// Tipos compartilhados entre servidor e componentes de cliente (sempre serializáveis).

export type Papel = "ADMIN" | "GESTOR" | "MEMBRO";
export type Visibilidade = "SETOR" | "PUBLICO";
export type TipoEtapa = "TAREFA" | "SUBPROCESSO";
export type TipoAnexo = "SKILL" | "MODELO" | "DOCUMENTO" | "LINK";

export const ROTULO_PAPEL: Record<Papel, string> = {
  ADMIN: "Administrador",
  GESTOR: "Gestor do setor",
  MEMBRO: "Membro",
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
  totalEtapas: number;
  totalSubprocessos: number;
  setoresEnvolvidos: SetorMini[];
  compartilhadoCom: string[];
  // uma "mini-caixinha" por etapa de primeiro nível, na cor do setor que a executa
  blocos: { cor: string; sub: boolean }[];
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
  versao: number;
  restrito: boolean;
  ciclo: boolean;
  arquivado: boolean;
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
  setor: SetorMini;
  anexos: AnexoView[];
  sub: NoSub | null;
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
  setorId: string | null;
  subprocessoId: string | null;
};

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
  setorId: string | null;
  titulo: string;
  resumo: string;
  tags: string[];
  objetivo: string;
  gatilho: string;
  resultado: string;
  instrucoes: string;
  mudancas: string;
  etapas: EtapaEntrada[];
  anexos: AnexoEntrada[];
};

export type Resultado<T extends object = object> = ({ ok: true } & T) | { ok: false; erro: string };
