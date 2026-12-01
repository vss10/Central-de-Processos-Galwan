import { describe, expect, it } from "vitest";
import { filtroAplicacoesConhecidas, filtroConhecidos, filtroVisiveis, podeEditar, podeEditarAplicacao, podeSaberQueExiste, podeVer } from "@/lib/permissoes";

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
  it("os conhecidos: tudo que não é oculto, mais o que a pessoa vê", () =>
    expect(filtroConhecidos(pessoa("MEMBRO", FIN))).toEqual({
      OR: [{ visibilidade: { not: "OCULTO" } }, filtroVisiveis(pessoa("MEMBRO", FIN))],
    }));
  it("administrador conhece tudo, sem filtro", () => expect(filtroConhecidos(pessoa("ADMIN", JUR))).toEqual({}));
});

describe("quem sabe que um processo existe", () => {
  it("só o setor: os outros setores sabem, mas não veem", () => {
    expect(podeSaberQueExiste(pessoa("MEMBRO", FIN), processo())).toBe(true);
    expect(podeVer(pessoa("MEMBRO", FIN), processo())).toBe(false);
  });
  it("oculto: os outros setores nem sabem", () =>
    expect(podeSaberQueExiste(pessoa("GESTOR", FIN), processo({ visibilidade: "OCULTO" }))).toBe(false));
  it("oculto: o setor dono vê", () => expect(podeVer(pessoa("MEMBRO", JUR), processo({ visibilidade: "OCULTO" }))).toBe(true));
  it("oculto compartilhado: o setor escolhido vê", () =>
    expect(podeVer(pessoa("MEMBRO", FIN), processo({ visibilidade: "OCULTO", compartilhamentos: [{ setorId: FIN }] }))).toBe(true));
  it("oculto: o administrador vê", () => expect(podeVer(pessoa("ADMIN", FIN), processo({ visibilidade: "OCULTO" }))).toBe(true));
});

describe("quem cuida de uma aplicação", () => {
  const aplicacao = { setorId: JUR };
  it("gestor do setor dono cadastra e edita", () => expect(podeEditarAplicacao(pessoa("GESTOR", JUR), aplicacao)).toBe(true));
  it("membro do setor dono não", () => expect(podeEditarAplicacao(pessoa("MEMBRO", JUR), aplicacao)).toBe(false));
  it("gestor de outro setor não", () => expect(podeEditarAplicacao(pessoa("GESTOR", FIN), aplicacao)).toBe(false));
  it("administrador sim", () => expect(podeEditarAplicacao(pessoa("ADMIN", FIN), aplicacao)).toBe(true));
  it("o filtro de aplicações conhecidas deixa de fora só a oculta de outro setor", () => {
    expect(filtroAplicacoesConhecidas(pessoa("ADMIN", FIN))).toEqual({});
    expect(filtroAplicacoesConhecidas(pessoa("MEMBRO", FIN))).toEqual({
      OR: [{ visibilidade: { not: "OCULTO" } }, { setorId: FIN }, { compartilhamentos: { some: { setorId: FIN } } }],
    });
  });
});
