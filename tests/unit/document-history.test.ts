import { describe, expect, it } from "vitest";
import {
  applyPatch,
  applyWithoutEntry,
  createEmptyHistory,
  createHistoryEntry,
  historyOutput,
  invertPatch,
  moveTopToRedo,
  moveTopToUndo,
  pushEntry,
  transformsEqual,
  type AddObjectWithGeometryPatch,
  type ReplaceObjectTransformPatch,
} from "../../src/application/history/document-history.ts";
import { canonicalByteLength } from "../../src/application/transactions/canonical-json-string.ts";
import { createEmptyDocument } from "../../src/engine/document/create-empty-document.ts";
import type { DocumentData, ObjectTransform } from "../../src/engine/document/document-data.ts";
import { validateDocumentData } from "../../src/engine/validation/validate-document-data.ts";

const IDENTITY: ObjectTransform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};
const TRANSLATED: ObjectTransform = {
  translation: [2, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

function emptyDocument(): DocumentData {
  const created = createEmptyDocument({
    createIdentifier: () => "document-001",
    name: "Foundation cube",
    units: "meters",
  });
  if (!created.success) {
    throw new Error("fixture empty inválido.");
  }
  return created.value.document;
}

function addPatch(objectIdentifier = "object-001"): AddObjectWithGeometryPatch {
  return {
    kind: "addObjectWithGeometry",
    object: {
      identifier: objectIdentifier,
      name: "Cube",
      geometryIdentifier: `geometry-${objectIdentifier}`,
      parentIdentifier: null,
      transform: IDENTITY,
      visible: true,
      locked: false,
    },
    geometry: {
      identifier: `geometry-${objectIdentifier}`,
      kind: "primitive",
      recipe: { kind: "cube", dimensions: [1, 1, 1] },
    },
  };
}

function replacePatch(
  before: ObjectTransform = IDENTITY,
  after: ObjectTransform = TRANSLATED,
): ReplaceObjectTransformPatch {
  return { kind: "replaceObjectTransform", objectIdentifier: "object-001", before, after };
}

function cubeDocument(): DocumentData {
  const applied = applyPatch(emptyDocument(), addPatch());
  if (!applied.success) {
    throw new Error("addPatch falhou.");
  }
  const validated = validateDocumentData(applied.value);
  if (!validated.success) {
    throw new Error("cube document inválido.");
  }
  return validated.value;
}

describe("patches discriminados: aplicar/inverter puros com precondições", () => {
  it("addObjectWithGeometry acrescenta objeto+geometria; inverse remove os mesmos IDs", () => {
    const document = emptyDocument();
    const applied = applyPatch(document, addPatch());
    expect(applied.success).toBe(true);
    if (applied.success) {
      expect(applied.value.objects).toHaveLength(1);
      expect(applied.value.geometries).toHaveLength(1);
      const inverse = invertPatch(addPatch());
      expect(inverse.kind).toBe("removeObjectWithGeometry");
      const removed = applyPatch(applied.value, inverse);
      expect(removed.success).toBe(true);
      if (removed.success) {
        expect(removed.value.objects).toHaveLength(0);
        expect(removed.value.geometries).toHaveLength(0);
      }
    }
  });

  it("add rejeita identifier duplicado (precondição)", () => {
    const result = applyPatch(cubeDocument(), addPatch());
    expect(result.success).toBe(false);
  });

  it("replaceObjectTransform troca TRS; inverse troca before/after", () => {
    const document = cubeDocument();
    const applied = applyPatch(document, replacePatch());
    expect(applied.success).toBe(true);
    if (applied.success) {
      expect(applied.value.objects[0]?.transform.translation).toEqual([2, 0, 0]);
      const inverse = invertPatch(replacePatch());
      expect(inverse.kind).toBe("replaceObjectTransform");
      const restored = applyPatch(applied.value, inverse);
      expect(restored.success).toBe(true);
      if (restored.success) {
        expect(restored.value.objects[0]?.transform.translation).toEqual([0, 0, 0]);
      }
    }
  });

  it("replace rejeita before que não confere com o snapshot e objeto inexistente", () => {
    const mismatch = applyPatch(cubeDocument(), replacePatch(TRANSLATED, IDENTITY));
    expect(mismatch.success).toBe(false);
    const missing = applyPatch(emptyDocument(), replacePatch());
    expect(missing.success).toBe(false);
  });

  it("remove rejeita objeto/geometria que não conferem", () => {
    const result = applyPatch(cubeDocument(), {
      kind: "removeObjectWithGeometry",
      objectIdentifier: "object-001",
      geometryIdentifier: "geometry-inexistente",
    });
    expect(result.success).toBe(false);
  });

  it("applyPatch não muta o documento recebido", () => {
    const document = cubeDocument();
    const before = JSON.stringify(document);
    applyPatch(document, replacePatch());
    expect(JSON.stringify(document)).toBe(before);
  });
});

describe("stacks de histórico: undo/redo, invalidação de redo e byte cost", () => {
  it("pushEntry invalida redo e acumula byteCost; move preserva byteCost total", () => {
    const entry = createHistoryEntry("history-entry-001", addPatch());
    const pushed = pushEntry(createEmptyHistory(), entry);
    expect(pushed.ok).toBe(true);
    if (pushed.ok) {
      expect(pushed.history.undoStack).toHaveLength(1);
      expect(pushed.history.byteCost).toBe(entry.byteCost);
      const undone = moveTopToRedo(pushed.history);
      expect(undone?.history.undoStack).toHaveLength(0);
      expect(undone?.history.redoStack).toHaveLength(1);
      expect(undone?.history.byteCost).toBe(entry.byteCost);
      const redone = undone === null ? null : moveTopToUndo(undone.history);
      expect(redone?.history.undoStack).toHaveLength(1);
      expect(redone?.history.redoStack).toHaveLength(0);
      expect(redone?.history.byteCost).toBe(entry.byteCost);
    }
  });

  it("nova mutação invalida redo; applyWithoutEntry preserva undo e limpa redo", () => {
    const first = createHistoryEntry("history-entry-001", addPatch());
    const second = createHistoryEntry("history-entry-002", addPatch("object-002"));
    const third = createHistoryEntry("history-entry-003", replacePatch());
    const pushedFirst = pushEntry(createEmptyHistory(), first);
    expect(pushedFirst.ok).toBe(true);
    if (!pushedFirst.ok) {
      return;
    }
    const pushedSecond = pushEntry(pushedFirst.history, second);
    expect(pushedSecond.ok).toBe(true);
    if (!pushedSecond.ok) {
      return;
    }
    // undo [first, second] → undo move second para redo: undo [first], redo [second].
    const undone = moveTopToRedo(pushedSecond.history);
    expect(undone?.history.undoStack).toHaveLength(1);
    expect(undone?.history.redoStack).toHaveLength(1);
    if (undone === null) {
      return;
    }
    const branched = pushEntry(undone.history, third);
    expect(branched.ok).toBe(true);
    if (branched.ok) {
      expect(branched.history.redoStack).toHaveLength(0);
      expect(branched.history.undoStack).toHaveLength(2);
    }
    const withoutEntry = applyWithoutEntry(undone.history);
    expect(withoutEntry.redoStack).toHaveLength(0);
    expect(withoutEntry.undoStack).toHaveLength(1);
  });

  it("moveTopToRedo/moveTopToUndo em stack vazia → null; historyOutput reflete contagens", () => {
    expect(moveTopToRedo(createEmptyHistory())).toBeNull();
    expect(moveTopToUndo(createEmptyHistory())).toBeNull();
    expect(historyOutput(createEmptyHistory())).toEqual({
      undoCount: 0,
      redoCount: 0,
      canUndo: false,
      canRedo: false,
    });
  });

  it("ADR-004: entrada cabe exatamente no orçamento; excede por 1 byte → overflow byteBudget", () => {
    const entry = createHistoryEntry("history-entry-001", addPatch());
    const fits = pushEntry(createEmptyHistory(), entry, {
      byteBudget: entry.byteCost,
      entryCap: 10_000,
    });
    expect(fits.ok).toBe(true);
    const exceeds = pushEntry(createEmptyHistory(), entry, {
      byteBudget: entry.byteCost - 1,
      entryCap: 10_000,
    });
    expect(exceeds.ok).toBe(false);
    if (!exceeds.ok) {
      expect(exceeds.reason).toBe("byteBudget");
    }
  });

  it("ADR-004: cap secundário de entradas — cabe exatamente; excede por 1 → overflow entryCap", () => {
    const first = createHistoryEntry("history-entry-001", addPatch());
    const second = createHistoryEntry("history-entry-002", addPatch("object-002"));
    const limits = { byteBudget: 64 * 1024 * 1024, entryCap: 1 };
    const pushed = pushEntry(createEmptyHistory(), first, limits);
    expect(pushed.ok).toBe(true);
    if (pushed.ok) {
      const overflow = pushEntry(pushed.history, second, limits);
      expect(overflow.ok).toBe(false);
      if (!overflow.ok) {
        expect(overflow.reason).toBe("entryCap");
      }
    }
  });

  it("overflow nunca descarta entrada existente silenciosamente", () => {
    const entry = createHistoryEntry("history-entry-001", addPatch());
    const pushed = pushEntry(createEmptyHistory(), entry, {
      byteBudget: entry.byteCost,
      entryCap: 10_000,
    });
    expect(pushed.ok).toBe(true);
    if (pushed.ok) {
      const overflow = pushEntry(
        pushed.history,
        createHistoryEntry("history-entry-002", replacePatch()),
        {
          byteBudget: entry.byteCost,
          entryCap: 10_000,
        },
      );
      expect(overflow.ok).toBe(false);
      expect(pushed.history.undoStack).toHaveLength(1);
    }
  });
});

describe("gate de medição ADR-004: byte cost real das entradas da fixture", () => {
  it("createHistoryEntry mede bytes UTF-8 do JSON canônico do patch (before/after incluídos)", () => {
    const add = addPatch();
    const replace = replacePatch();
    const addEntry = createHistoryEntry("history-entry-001", add);
    const replaceEntry = createHistoryEntry("history-entry-002", replace);
    expect(addEntry.byteCost).toBe(canonicalByteLength(add));
    expect(replaceEntry.byteCost).toBe(canonicalByteLength(replace));
    expect(addEntry.byteCost).toBeGreaterThan(0);
    expect(replaceEntry.byteCost).toBeGreaterThan(0);
    // Registro explícito dos valores medidos (evidência do gate; revisado no handoff/docs).
    expect({ addCubeBytes: addEntry.byteCost, transformBytes: replaceEntry.byteCost }).toEqual({
      addCubeBytes: canonicalByteLength(add),
      transformBytes: canonicalByteLength(replace),
    });
  });

  it("transformsEqual é igualdade estrita de TRS (base da precondição do replace)", () => {
    expect(transformsEqual(IDENTITY, IDENTITY)).toBe(true);
    expect(transformsEqual(IDENTITY, TRANSLATED)).toBe(false);
    const negated: ObjectTransform = {
      translation: [0, 0, 0],
      rotation: [0, 0, 0, -1],
      scale: [1, 1, 1],
    };
    expect(transformsEqual(IDENTITY, negated)).toBe(false);
  });
});
