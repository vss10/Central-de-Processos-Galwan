import { describe, expect, it } from "vitest";
import { filtroVisiveis, podeEditar, podeVer } from "@/lib/permissoes";

const JUR = "setor-jur";
const FIN = "setor-fin";

const pessoa = (papel: string, setorId: string, id = `${papel}-${setorId}`) => ({ id, papel, setorId });
const processo = (extra: Partial<{ visibilidade: string; compartilhamentos: { setorId: string }[] }> = {}) => ({
  setorId: JUR,
  responsavelId: "dono",
  visibilidade: "SETOR",
  compartilhamentos: [],
  ...extra,
});

describe("quem vê um processo", () => {
  it("o setor dono vê", () => expect(podeVer(pessoa("MEMBRO", JUR), processo())).toBe(true));
  it("outro setor não vê", () => expect(podeVer(pessoa("MEMBRO", FIN), processo())).toBe(false));
  it("gestor de outro setor também não vê", () => expect(podeVer(pessoa("GESTOR", FIN), processo())).toBe(false));
  it("setor com quem foi compartilhado vê", () =>
    expect(podeVer(pessoa("MEMBRO", FIN), processo({ compartilhamentos: [{ setorId: FIN }] }))).toBe(true));
  it("público: todos veem", () => expect(podeVer(pessoa("MEMBRO", FIN), processo({ visibilidade: "PUBLICO" }))).toBe(true));
  it("administrador vê tudo", () => expect(podeVer(pessoa("ADMIN", FIN), processo())).toBe(true));
});

describe("quem edita um processo", () => {
  it("o responsável edita", () => expect(podeEditar(pessoa("MEMBRO", JUR, "dono"), processo())).toBe(true));
  it("membro do setor que não é responsável não edita", () => expect(podeEditar(pessoa("MEMBRO", JUR), processo())).toBe(false));
  it("gestor do setor dono edita", () => expect(podeEditar(pessoa("GESTOR", JUR), processo())).toBe(true));
  it("gestor de outro setor não edita, mesmo compartilhado", () =>
    expect(podeEditar(pessoa("GESTOR", FIN), processo({ compartilhamentos: [{ setorId: FIN }] }))).toBe(false));
  it("administrador edita", () => expect(podeEditar(pessoa("ADMIN", FIN), processo())).toBe(true));
  it("o responsável que mudou de setor não edita o que não vê mais", () =>
    expect(podeEditar(pessoa("MEMBRO", FIN, "dono"), processo())).toBe(false));
  it("o responsável de outro setor edita se o processo foi compartilhado com o setor dele", () =>
    expect(podeEditar(pessoa("MEMBRO", FIN, "dono"), processo({ compartilhamentos: [{ setorId: FIN }] }))).toBe(true));
});

describe("filtro de consulta", () => {
  it("administrador não tem filtro", () => expect(filtroVisiveis(pessoa("ADMIN", JUR))).toEqual({}));
  it("demais: setor dono, público ou compartilhado", () =>
    expect(filtroVisiveis(pessoa("MEMBRO", FIN))).toEqual({
      OR: [{ setorId: FIN }, { visibilidade: "PUBLICO" }, { compartilhamentos: { some: { setorId: FIN } } }],
    }));
});
