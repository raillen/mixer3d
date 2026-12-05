import { describe, expect, it } from "vitest";
import { choosePick, type PickRequest } from "../../src/editor/sessions/pick-policy.ts";

const hits = [{ identifier: "near" }, { identifier: "middle" }, { identifier: "far" }];

function pick(partial: Partial<PickRequest>): string | null {
  return choosePick({
    hits,
    activeIdentifier: null,
    repeated: false,
    ...partial,
  });
}

describe("choosePick", () => {
  it("clique no vazio não seleciona", () => {
    expect(pick({ hits: [] })).toBeNull();
  });

  it("primeiro clique escolhe o objeto mais próximo", () => {
    expect(pick({ activeIdentifier: null })).toBe("near");
  });

  it("clique repetido avança para o próximo objeto sobreposto", () => {
    expect(pick({ activeIdentifier: "near", repeated: true })).toBe("middle");
    expect(pick({ activeIdentifier: "middle", repeated: true })).toBe("far");
  });

  it("ciclo fecha no mais próximo depois do mais distante", () => {
    expect(pick({ activeIdentifier: "far", repeated: true })).toBe("near");
  });

  it("clique em outro ponto recomeça no mais próximo", () => {
    expect(pick({ activeIdentifier: "far", repeated: false })).toBe("near");
  });

  it("ativo fora dos hits (outliner) recomeça no mais próximo", () => {
    expect(pick({ activeIdentifier: "outro", repeated: true })).toBe("near");
  });

  it("objeto único permanece selecionado em cliques repetidos", () => {
    expect(
      pick({ hits: [{ identifier: "único" }], activeIdentifier: "único", repeated: true }),
    ).toBe("único");
  });
});
