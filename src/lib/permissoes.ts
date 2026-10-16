// Regras de acesso da Central de Processos.
//
// Ver um processo:   administrador, qualquer pessoa do setor dono, setores com quem ele foi
//                    compartilhado, ou todos quando ele é público.
// Editar / registrar nova versão / mudar acesso:
//                    administrador, o responsável pelo processo ou o gestor do setor dono.

import type { Prisma } from "@prisma/client";

export type QuemAcessa = { id: string; papel: string; setorId: string };

type ProcessoAcesso = {
  setorId: string;
  visibilidade: string;
  compartilhamentos: { setorId: string }[];
};

type ProcessoEdicao = { setorId: string; responsavelId: string };

export const ehAdmin = (u: QuemAcessa) => u.papel === "ADMIN";

export function podeVer(u: QuemAcessa, p: ProcessoAcesso) {
  return (
    ehAdmin(u) ||
    p.setorId === u.setorId ||
    p.visibilidade === "PUBLICO" ||
    p.compartilhamentos.some((c) => c.setorId === u.setorId)
  );
}

export function podeEditar(u: QuemAcessa, p: ProcessoEdicao) {
  return ehAdmin(u) || p.responsavelId === u.id || (u.papel === "GESTOR" && p.setorId === u.setorId);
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
