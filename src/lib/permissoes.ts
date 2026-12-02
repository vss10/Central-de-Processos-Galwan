// Regras de acesso da Central de Processos.
//
// Ver um processo:   administrador, qualquer pessoa do setor dono, setores com quem ele foi
//                    compartilhado, ou todos quando ele é público.
// Saber que existe:  quem vê e, fora o oculto, toda a Galwan: o nome, o código, o setor e o resumo
//                    aparecem com cadeado para os outros setores, que podem pedir acesso. O oculto não
//                    aparece para quem não o vê, nem pelo nome.
// Editar / registrar nova versão / mudar acesso:
//                    administrador, o responsável pelo processo ou o gestor do setor dono —
//                    e, fora o administrador, só quem também pode ver. O responsável que muda de
//                    setor deixa de editar um processo que não vê mais.
//
// Aplicações seguem as mesmas regras de ver e de saber que existe, com os setores que usam a
// aplicação no lugar do setor dono; quem não vê a aplicação não recebe o link. O setor que mantém a
// aplicação (em geral o TI) sempre a vê. Editar, mudar acesso e responder pedidos: administrador e
// os gestores dos setores que usam e do setor que mantém.

import type { Prisma } from "@prisma/client";

export type QuemAcessa = { id: string; papel: string; setorId: string };

type ProcessoAcesso = {
  setorId: string;
  visibilidade: string;
  compartilhamentos: { setorId: string }[];
};

type ProcessoEdicao = ProcessoAcesso & { responsavelId: string };

export const ehAdmin = (u: QuemAcessa) => u.papel === "ADMIN";

export function podeVer(u: QuemAcessa, p: ProcessoAcesso) {
  return (
    ehAdmin(u) ||
    p.setorId === u.setorId ||
    p.visibilidade === "PUBLICO" ||
    p.compartilhamentos.some((c) => c.setorId === u.setorId)
  );
}

export function podeSaberQueExiste(u: QuemAcessa, p: ProcessoAcesso) {
  return p.visibilidade !== "OCULTO" || podeVer(u, p);
}

export function podeEditar(u: QuemAcessa, p: ProcessoEdicao) {
  if (ehAdmin(u)) return true;
  return podeVer(u, p) && (p.responsavelId === u.id || (u.papel === "GESTOR" && p.setorId === u.setorId));
}

// Filtro equivalente a `podeVer` para consultas no banco.
export function filtroVisiveis(u: QuemAcessa): Prisma.ProcessoWhereInput {
  if (ehAdmin(u)) return {};
  return {
    OR: [
      { setorId: u.setorId },
      { visibilidade: "PUBLICO" },
      { compartilhamentos: { some: { setorId: u.setorId } } },
    ],
  };
}

// Filtro equivalente a `podeSaberQueExiste`.
export function filtroConhecidos(u: QuemAcessa): Prisma.ProcessoWhereInput {
  if (ehAdmin(u)) return {};
  return { OR: [{ visibilidade: { not: "OCULTO" } }, filtroVisiveis(u)] };
}

type QuemCuida = { usadaPor: { setorId: string }[]; mantidaPorId: string };
type AplicacaoAcesso = QuemCuida & { visibilidade: string; compartilhamentos: { setorId: string }[] };

const cuidaDa = (u: QuemAcessa, a: QuemCuida) => a.mantidaPorId === u.setorId || a.usadaPor.some((s) => s.setorId === u.setorId);

export function podeVerAplicacao(u: QuemAcessa, a: AplicacaoAcesso) {
  return (
    ehAdmin(u) || a.visibilidade === "PUBLICO" || cuidaDa(u, a) || a.compartilhamentos.some((c) => c.setorId === u.setorId)
  );
}

export function podeSaberQueAplicacaoExiste(u: QuemAcessa, a: AplicacaoAcesso) {
  return a.visibilidade !== "OCULTO" || podeVerAplicacao(u, a);
}

export function podeEditarAplicacao(u: QuemAcessa, a: QuemCuida) {
  return ehAdmin(u) || (u.papel === "GESTOR" && cuidaDa(u, a));
}

// O gestor cadastra aplicações que o setor dele usa ou mantém; por isso o botão aparece para
// qualquer gestor, e o servidor confere os setores escolhidos.
export function podeCadastrarAplicacao(u: QuemAcessa) {
  return ehAdmin(u) || u.papel === "GESTOR";
}

// `filtroConhecidos` para aplicações.
export function filtroAplicacoesConhecidas(u: QuemAcessa): Prisma.AplicacaoWhereInput {
  if (ehAdmin(u)) return {};
  return {
    OR: [
      { visibilidade: { not: "OCULTO" } },
      { usadaPor: { some: { setorId: u.setorId } } },
      { mantidaPorId: u.setorId },
      { compartilhamentos: { some: { setorId: u.setorId } } },
    ],
  };
}
