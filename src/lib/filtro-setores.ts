// Filtro "Passa por" da lista de processos. Um processo passa por um setor quando é dele ou quando
// alguma etapa, em qualquer caminho, é feita por ele. Com vários setores marcados, o processo precisa
// passar por todos: a pergunta é "o que liga o Financeiro à Obra", a mesma da linha do mapa.
// Do processo com cadeado só se sabe o setor dono (numerosRestrito), então ele entra só por ele.
import type { ProcessoResumo, SetorMini } from "./tipos";

type ComSetores = Pick<ProcessoResumo, "setor" | "numeros">;
type SetorDoEndereco = Pick<SetorMini, "id" | "slug">;

export const passaPor = (p: ComSetores, setorId: string) =>
  p.setor.id === setorId || p.numeros.setores.some((s) => s.id === setorId);

export const passaPorTodos = (p: ComSetores, setorIds: string[]) => setorIds.every((id) => passaPor(p, id));

// No endereço, os setores vão pelo slug (?setores=financeiro,obra), para o link poder ser enviado.
// Slug desconhecido é ignorado; a ordem é sempre a do menu de setores.
export function setoresDoEndereco(valor: string | undefined, setores: SetorDoEndereco[]): string[] {
  const slugs = new Set((valor ?? "").split(",").map((s) => s.trim()));
  return setores.filter((s) => slugs.has(s.slug)).map((s) => s.id);
}

export function enderecoDosSetores(setorIds: string[], setores: SetorDoEndereco[]): string {
  return setores
    .filter((s) => setorIds.includes(s.id))
    .map((s) => s.slug)
    .join(",");
}
