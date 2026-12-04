import { DEFAULT_VIEW } from "../../src/editor/sessions/editor-session.ts";
import { describe, expect, it } from "vitest";
import { getHistory } from "../../src/application/queries/get-history.ts";
import type { QueryContext } from "../../src/application/queries/query-handler.ts";
import {
  createEmptyHistory,
  createHistoryEntry,
  pushEntry,
} from "../../src/application/history/document-history.ts";
import type { MutationContext } from "../../src/application/commands/handlers/mutation-handler.ts";
import { setSelection } from "../../src/application/commands/handlers/set-selection.ts";
import {
  beginTransformPreview,
  cancelTransformPreview,
  commitTransformPreview,
  updateTransformPreview,
} from "../../src/application/commands/handlers/tool-preview.ts";
import {
  emptyPreviewRegistry,
  withPreview,
  withoutPreview,
  type TransformPreviewSession,
} from "../../src/editor/sessions/transform-preview.ts";
import type { ObjectTransform } from "../../src/engine/mathematics/transform.ts";
import { fixtureSnapshot } from "../contracts/contract-test-helpers.ts";

const IDENTITY: ObjectTransform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};
const MOVED: ObjectTransform = {
  translation: [3, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

function makeContext(overrides: Partial<MutationContext> = {}): MutationContext {
  return {
    document: fixtureSnapshot("cube", 1),
    session: {
      sessionIdentifier: "session-001",
      activeDocumentIdentifier: "document-001",
      orderedSelection: [],
      activeElementIdentifier: null,
      view: DEFAULT_VIEW,
    },
    history: createEmptyHistory(),
    createIdentifier: (category) => `${category}-unit`,
    clientIdentifier: "owner",
    generation: 1,
    previews: emptyPreviewRegistry(),
    ...overrides,
  };
}

function makePreview(overrides: Partial<TransformPreviewSession> = {}): TransformPreviewSession {
  return {
    previewIdentifier: "preview-unit",
    clientIdentifier: "owner",
    generation: 1,
    sourceRevision: 1,
    sourceDocument: fixtureSnapshot("cube", 1).document,
    objectIdentifier: "object-001",
    proposedTransform: IDENTITY,
    previewRevision: 0,
    ...overrides,
  };
}

function expectFailure(
  outcome: ReturnType<typeof setSelection>,
  code: string,
  fieldPath?: string,
): void {
  expect(outcome.success).toBe(false);
  if (!outcome.success) {
    expect(outcome.code).toBe(code);
    expect(outcome.diagnostics[0]?.severity).toBe("error");
    if (fieldPath !== undefined) {
      expect(outcome.diagnostics[0]?.fieldPath).toBe(fieldPath);
    }
  }
}

describe("setSelection — guards de chamada direta", () => {
  it("input não objeto / array inválido / elemento não string → INVALID_INPUT", () => {
    const context = makeContext();
    expectFailure(setSelection(context, null), "INVALID_INPUT");
    expectFailure(
      setSelection(context, { objectIdentifiers: "x", activeObjectIdentifier: null }),
      "INVALID_INPUT",
    );
    expectFailure(
      setSelection(context, { objectIdentifiers: [42], activeObjectIdentifier: null }),
      "INVALID_INPUT",
      "/arguments/objectIdentifiers",
    );
  });

  it("duplicatas e active inválido → INVALID_INPUT; ID inexistente → NOT_FOUND", () => {
    const context = makeContext();
    expectFailure(
      setSelection(context, {
        objectIdentifiers: ["object-001", "object-001"],
        activeObjectIdentifier: "object-001",
      }),
      "INVALID_INPUT",
    );
    expectFailure(
      setSelection(context, { objectIdentifiers: ["object-001"], activeObjectIdentifier: null }),
      "INVALID_INPUT",
      "/arguments/activeObjectIdentifier",
    );
    expectFailure(
      setSelection(context, { objectIdentifiers: [], activeObjectIdentifier: "object-001" }),
      "INVALID_INPUT",
    );
    expectFailure(
      setSelection(context, {
        objectIdentifiers: ["object-999"],
        activeObjectIdentifier: "object-999",
      }),
      "NOT_FOUND",
    );
  });

  it("seleção válida preserva ordem, congela sessão e não toca autoria", () => {
    const context = makeContext();
    const outcome = setSelection(context, {
      objectIdentifiers: ["object-001"],
      activeObjectIdentifier: "object-001",
    });
    expect(outcome.success).toBe(true);
    if (outcome.success && outcome.kind === "session") {
      expect(outcome.session.orderedSelection).toEqual(["object-001"]);
      expect(outcome.session.activeElementIdentifier).toBe("object-001");
      expect(Object.isFrozen(outcome.session)).toBe(true);
      expect(outcome.output).toEqual({
        objectIdentifiers: ["object-001"],
        activeObjectIdentifier: "object-001",
      });
    } else {
      throw new Error("esperava outcome selection.");
    }
    expect(context.session.orderedSelection).toEqual([]);
  });

  it("sem documento: seleção vazia é válida; não vazia → NOT_FOUND", () => {
    const context = makeContext({ document: null });
    const empty = setSelection(context, { objectIdentifiers: [], activeObjectIdentifier: null });
    expect(empty.success).toBe(true);
    expectFailure(
      setSelection(context, {
        objectIdentifiers: ["object-001"],
        activeObjectIdentifier: "object-001",
      }),
      "NOT_FOUND",
    );
  });
});

describe("tool preview — guards de chamada direta e revalidação", () => {
  it("begin: sem documento → NOT_AVAILABLE; objeto inexistente → NOT_FOUND; operação inválida → INVALID_INPUT", () => {
    expectFailure(beginTransformPreview(makeContext({ document: null }), {}), "NOT_AVAILABLE");
    expectFailure(
      beginTransformPreview(makeContext(), {
        operationIdentifier: "object.transform",
        objectIdentifier: "object-999",
      }),
      "NOT_FOUND",
    );
    expectFailure(
      beginTransformPreview(makeContext(), {
        operationIdentifier: "object.rotate",
        objectIdentifier: "object-001",
      }),
      "INVALID_INPUT",
    );
  });

  it("begin: fixa snapshot fonte, previewRevision 0 e token do cliente; concorrente → CONFLICT", () => {
    const context = makeContext();
    const outcome = beginTransformPreview(context, {
      operationIdentifier: "object.transform",
      objectIdentifier: "object-001",
    });
    expect(outcome.success).toBe(true);
    if (outcome.success && outcome.kind === "preview") {
      const preview = outcome.previews.get("preview-unit");
      expect(preview?.sourceRevision).toBe(1);
      expect(preview?.previewRevision).toBe(0);
      expect(preview?.sourceDocument).toBe(context.document?.document);
      expect(preview?.clientIdentifier).toBe("owner");
      expect(preview?.proposedTransform).toEqual(IDENTITY);
    } else {
      throw new Error("esperava outcome preview.");
    }
    const concurrent = makeContext({
      previews: withPreview(emptyPreviewRegistry(), makePreview()),
    });
    expectFailure(
      beginTransformPreview(concurrent, {
        operationIdentifier: "object.transform",
        objectIdentifier: "object-001",
      }),
      "CONFLICT",
    );
  });

  it("update: token alheio → PERMISSION_DENIED; stale → STALE_REVISION; idêntico → noChange", () => {
    const foreign = makeContext({
      previews: withPreview(emptyPreviewRegistry(), makePreview({ clientIdentifier: "other" })),
    });
    expectFailure(
      updateTransformPreview(foreign, { previewIdentifier: "preview-unit", transform: MOVED }),
      "PERMISSION_DENIED",
    );
    const stale = makeContext({
      document: fixtureSnapshot("cube", 2),
      previews: withPreview(emptyPreviewRegistry(), makePreview()),
    });
    expectFailure(
      updateTransformPreview(stale, { previewIdentifier: "preview-unit", transform: MOVED }),
      "STALE_REVISION",
    );
    const identical = makeContext({ previews: withPreview(emptyPreviewRegistry(), makePreview()) });
    const noChange = updateTransformPreview(identical, {
      previewIdentifier: "preview-unit",
      transform: IDENTITY,
    });
    expect(noChange.success).toBe(true);
    if (noChange.success) {
      expect(noChange.kind).toBe("noChange");
    }
    expectFailure(
      updateTransformPreview(identical, {
        previewIdentifier: "preview-unit",
        transform: { translation: [0, 0, 0], rotation: [0, 0, 0, 0.5], scale: [1, 1, 1] },
      }),
      "INVALID_INPUT",
    );
  });

  it("update: parâmetros absolutos mudam proposedTransform e incrementam previewRevision", () => {
    const context = makeContext({ previews: withPreview(emptyPreviewRegistry(), makePreview()) });
    const outcome = updateTransformPreview(context, {
      previewIdentifier: "preview-unit",
      transform: MOVED,
    });
    expect(outcome.success).toBe(true);
    if (outcome.success && outcome.kind === "preview") {
      const preview = outcome.previews.get("preview-unit");
      expect(preview?.previewRevision).toBe(1);
      expect(preview?.proposedTransform).toEqual(MOVED);
      expect(preview?.sourceRevision).toBe(1);
    } else {
      throw new Error("esperava outcome preview.");
    }
  });

  it("cancel: descarta token mesmo com source stale; token desconhecido → NOT_FOUND", () => {
    const stale = makeContext({
      document: fixtureSnapshot("cube", 2),
      previews: withPreview(emptyPreviewRegistry(), makePreview()),
    });
    const outcome = cancelTransformPreview(stale, { previewIdentifier: "preview-unit" });
    expect(outcome.success).toBe(true);
    if (outcome.success && outcome.kind === "preview") {
      expect(outcome.previews.size).toBe(0);
      expect(outcome.output).toEqual({ previewIdentifier: "preview-unit", cancelled: true });
    } else {
      throw new Error("esperava outcome preview.");
    }
    expectFailure(
      cancelTransformPreview(makeContext(), { previewIdentifier: "preview-999" }),
      "NOT_FOUND",
    );
  });

  it("commit: revalida source/locks; patch before/after uma vez; no-op consome token sem history", () => {
    const previews = withPreview(emptyPreviewRegistry(), makePreview({ proposedTransform: MOVED }));
    const outcome = commitTransformPreview(makeContext({ previews }), {
      previewIdentifier: "preview-unit",
    });
    expect(outcome.success).toBe(true);
    if (outcome.success && outcome.kind === "authoring") {
      expect(outcome.consumePreviewIdentifier).toBe("preview-unit");
      expect(outcome.patch).toEqual({
        kind: "replaceObjectTransform",
        objectIdentifier: "object-001",
        before: IDENTITY,
        after: MOVED,
      });
    } else {
      throw new Error("esperava outcome authoring.");
    }
    const noOp = commitTransformPreview(
      makeContext({ previews: withPreview(emptyPreviewRegistry(), makePreview()) }),
      { previewIdentifier: "preview-unit" },
    );
    expect(noOp.success).toBe(true);
    if (noOp.success && noOp.kind === "noChange") {
      expect(noOp.consumePreviewIdentifier).toBe("preview-unit");
    } else {
      throw new Error("esperava outcome noChange.");
    }
    const stale = makeContext({
      document: fixtureSnapshot("cube", 2),
      previews: withPreview(emptyPreviewRegistry(), makePreview()),
    });
    expectFailure(
      commitTransformPreview(stale, { previewIdentifier: "preview-unit" }),
      "STALE_REVISION",
    );
  });

  it("commit: objeto locked no estado corrente → LOCKED (lock recheck)", () => {
    const base = fixtureSnapshot("cube", 1).document;
    const lockedDocument = {
      ...base,
      objects: base.objects.map((object) => ({ ...object, locked: true })),
    };
    const context = makeContext({
      document: { document: lockedDocument, revision: 1 },
      previews: withPreview(emptyPreviewRegistry(), makePreview({ proposedTransform: MOVED })),
    });
    expectFailure(commitTransformPreview(context, { previewIdentifier: "preview-unit" }), "LOCKED");
  });

  it("commit: hemisfério q/-q é no-op (comparação, não mutação)", () => {
    const negated: ObjectTransform = { ...IDENTITY, rotation: [0, 0, 0, -1] };
    const context = makeContext({
      previews: withPreview(emptyPreviewRegistry(), makePreview({ proposedTransform: negated })),
    });
    const outcome = commitTransformPreview(context, { previewIdentifier: "preview-unit" });
    expect(outcome.success).toBe(true);
    if (outcome.success) {
      expect(outcome.kind).toBe("noChange");
    }
  });
});

describe("transform-preview registry — pureza", () => {
  it("withPreview/withoutPreview não mutam o registry recebido", () => {
    const original = emptyPreviewRegistry();
    const preview = makePreview();
    const added = withPreview(original, preview);
    expect(original.size).toBe(0);
    expect(added.size).toBe(1);
    expect(added.get("preview-unit")).toBe(preview);
    const removed = withoutPreview(added, "preview-unit");
    expect(added.size).toBe(1);
    expect(removed.size).toBe(0);
  });
});

describe("getHistory — projeção read-only", () => {
  const emptySession = {
    sessionIdentifier: "session-001",
    activeDocumentIdentifier: null,
    orderedSelection: [],
    activeElementIdentifier: null,
    view: DEFAULT_VIEW,
  } as const;

  it("com histórico: contagens e disponibilidade; sem histórico injetado: zeros", () => {
    const entry = createHistoryEntry("historyEntry-unit", {
      kind: "replaceObjectTransform",
      objectIdentifier: "object-001",
      before: IDENTITY,
      after: MOVED,
    });
    const pushed = pushEntry(createEmptyHistory(), entry);
    expect(pushed.ok).toBe(true);
    if (!pushed.ok) {
      return;
    }
    const context: QueryContext = {
      document: fixtureSnapshot("cube", 1),
      documentDirty: true,
      session: emptySession,
      history: pushed.history,
    };
    const outcome = getHistory(context, {});
    expect(outcome.success).toBe(true);
    if (outcome.success) {
      expect(outcome.output).toEqual({ undoCount: 1, redoCount: 0, canUndo: true, canRedo: false });
      expect(getHistory(context, {})).toEqual(outcome);
    }
    const withoutHistory: QueryContext = {
      document: null,
      documentDirty: false,
      session: emptySession,
    };
    const empty = getHistory(withoutHistory, {});
    expect(empty.success).toBe(true);
    if (empty.success) {
      expect(empty.output).toEqual({ undoCount: 0, redoCount: 0, canUndo: false, canRedo: false });
    }
  });
});
