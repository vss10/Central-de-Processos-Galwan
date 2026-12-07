import { describe, expect, it } from "vitest";
import { enderecoDosSetores, passaPor, passaPorTodos, setoresDoEndereco } from "@/lib/filtro-setores";
import { numerosRestrito } from "@/lib/arvore";
import type { NumerosProcesso, SetorMini } from "@/lib/tipos";

const setor = (sigla: string): SetorMini => ({ id: sigla, nome: sigla, slug: sigla.toLowerCase(), sigla, cor: "#000000" });
const [COM, FIN, OBR, SUP] = ["COM", "FIN", "OBR", "SUP"].map(setor);
const SETORES = [COM, FIN, OBR, SUP];

const numeros = (setores: SetorMini[]): NumerosProcesso => ({ etapas: { min: 1, max: 1 }, restritos: 0, setores, trechos: [] });
const processo = (dono: SetorMini, setores: SetorMini[]) => ({ setor: dono, numeros: numeros(setores) });

describe("passaPor", () => {
  it("vale para o setor dono e para os setores das etapas", () => {
    const p = processo(COM, [COM, FIN, OBR]);
    expect(passaPor(p, "COM")).toBe(true);
    expect(passaPor(p, "FIN")).toBe(true);
    expect(passaPor(p, "SUP")).toBe(false);
  });

  it("vale para o dono mesmo quando nenhuma etapa é dele", () => {
    expect(passaPor(processo(FIN, [OBR]), "FIN")).toBe(true);
  });

  it("no processo com cadeado, só o dono conta", () => {
    const p = { setor: COM, numeros: numerosRestrito(COM) };
    expect(passaPor(p, "COM")).toBe(true);
    expect(passaPor(p, "FIN")).toBe(false);
  });
});

describe("passaPorTodos", () => {
  const p = processo(FIN, [FIN, OBR]);

  it("com vários setores, exige todos", () => {
    expect(passaPorTodos(p, ["FIN", "OBR"])).toBe(true);
    expect(passaPorTodos(p, ["FIN", "SUP"])).toBe(false);
  });

  it("sem setor marcado, não filtra", () => {
    expect(passaPorTodos(p, [])).toBe(true);
  });
});

describe("endereço", () => {
  it("lê os slugs, ignora os desconhecidos e segue a ordem do menu", () => {
    expect(setoresDoEndereco("sup, fin,xyz", SETORES)).toEqual(["FIN", "SUP"]);
  });

  it("sem parâmetro, nenhum setor", () => {
    expect(setoresDoEndereco(undefined, SETORES)).toEqual([]);
    expect(setoresDoEndereco("", SETORES)).toEqual([]);
  });

  it("escreve os slugs na ordem do menu", () => {
    expect(enderecoDosSetores(["OBR", "COM"], SETORES)).toBe("com,obr");
    expect(enderecoDosSetores([], SETORES)).toBe("");
  });
});
