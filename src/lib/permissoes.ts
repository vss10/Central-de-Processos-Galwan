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
// Aplicações seguem as mesmas regras de ver e de saber que existe; quem não vê a aplicação não
// recebe o link. Cadastrar, editar, mudar acesso e responder pedidos: administrador e gestor do
// setor dono.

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

export function podeEditarAplicacao(u: QuemAcessa, a: { setorId: string }) {
  return ehAdmin(u) || (u.papel === "GESTOR" && a.setorId === u.setorId);
}

// `filtroConhecidos` para aplicações.
export function filtroAplicacoesConhecidas(u: QuemAcessa): Prisma.AplicacaoWhereInput {
  if (ehAdmin(u)) return {};
  return {
    OR: [
      { visibilidade: { not: "OCULTO" } },
      { setorId: u.setorId },
      { compartilhamentos: { some: { setorId: u.setorId } } },
    ],
  };
}
