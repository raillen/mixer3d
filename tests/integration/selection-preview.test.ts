import { describe, expect, it } from "vitest";
import {
  createCommandRegistry,
  createFoundationSelectionPreviewRegistry,
  type CommandRegistry,
} from "../../src/application/commands/command-registry.ts";
import { createPrimitive } from "../../src/application/commands/handlers/create-primitive.ts";
import type { MutationHandler } from "../../src/application/commands/handlers/mutation-handler.ts";
import { validateArguments } from "../../src/application/commands/command-validation.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import {
  compileDescriptor,
  descriptors,
  expectValidationSuccess,
} from "../contracts/contract-test-helpers.ts";
import {
  authoringFingerprint,
  createHarness,
  goldenOf,
  HOST_CLIENTS,
  type Harness,
  type HarnessOptions,
} from "./dispatcher-harness.ts";

function movedTransform(horizontal: number): unknown {
  return { translation: [horizontal, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
}

function requireString(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error(`esperava string, recebeu ${JSON.stringify(value)}.`);
  }
  return value;
}

function send(harness: Harness, client: string, request: unknown): CommandResponse {
  return harness.dispatcher.dispatch(client, request);
}

interface Seeded {
  readonly harness: Harness;
  readonly documentIdentifier: string;
  readonly objectIdentifier: string;
}

/** Documento + cube (revision 1) com o registry MIX-006; host confiável do harness. */
function seed(options: HarnessOptions = {}): Seeded {
  const harness = createHarness({
    registry: createFoundationSelectionPreviewRegistry(),
    identifierQueues: {
      document: ["document-001"],
      object: ["object-001"],
      geometry: ["geometry-001"],
    },
    ...options,
  });
  const create = send(harness, "owner", {
    commandIdentifier: "project.create",
    schemaVersion: 1,
    requestIdentifier: "create",
    arguments: { name: "Selection preview", units: "meters" },
  });
  const documentIdentifier = requireString(create.output?.documentIdentifier);
  const cube = send(harness, "owner", {
    commandIdentifier: "object.createPrimitive",
    schemaVersion: 1,
    requestIdentifier: "cube",
    documentIdentifier,
    expectedRevision: 0,
    arguments: { name: "Cube", kind: "cube", dimensions: [1, 1, 1] },
  });
  return {
    harness,
    documentIdentifier,
    objectIdentifier: requireString(cube.output?.objectIdentifier),
  };
}

function selectionRequest(
  objectIdentifiers: readonly unknown[],
  activeObjectIdentifier: unknown,
  requestIdentifier = "select",
  documentIdentifier?: string,
): unknown {
  return {
    commandIdentifier: "selection.set",
    schemaVersion: 1,
    requestIdentifier,
    ...(documentIdentifier !== undefined ? { documentIdentifier } : {}),
    arguments: { objectIdentifiers, activeObjectIdentifier },
  };
}

function beginRequest(
  documentIdentifier: string,
  objectIdentifier: string,
  expectedRevision: number,
  requestIdentifier = "begin",
): unknown {
  return {
    commandIdentifier: "tool.begin",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: { operationIdentifier: "object.transform", objectIdentifier },
  };
}

function updateRequest(
  previewIdentifier: string,
  transform: unknown,
  requestIdentifier = "update",
): unknown {
  return {
    commandIdentifier: "tool.update",
    schemaVersion: 1,
    requestIdentifier,
    arguments: { previewIdentifier, transform },
  };
}

function cancelRequest(previewIdentifier: string, requestIdentifier = "cancel"): unknown {
  return {
    commandIdentifier: "tool.cancel",
    schemaVersion: 1,
    requestIdentifier,
    arguments: { previewIdentifier },
  };
}

function commitRequest(
  documentIdentifier: string,
  previewIdentifier: string,
  expectedRevision: number,
  requestIdentifier = "commit",
): unknown {
  return {
    commandIdentifier: "tool.commit",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: { previewIdentifier },
  };
}

function transformRequest(
  documentIdentifier: string,
  objectIdentifier: string,
  expectedRevision: number,
  requestIdentifier = "transform",
): unknown {
  return {
    commandIdentifier: "object.transform",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: { objectIdentifier, transform: movedTransform(2) },
  };
}

function beginPreview(seedResult: Seeded, requestIdentifier = "begin"): string {
  const response = send(
    seedResult.harness,
    "owner",
    beginRequest(seedResult.documentIdentifier, seedResult.objectIdentifier, 1, requestIdentifier),
  );
  expect(response.status).toBe("applied");
  return requireString(response.output?.previewIdentifier);
}

/** Fixture de teste: cube locked (mesmo padrão do pipeline MIX-005); não é handler fake de produto. */
function registryWithLockedCube(): CommandRegistry {
  const lockedCube: MutationHandler = (context, input) => {
    const real = createPrimitive(context, input);
    if (real.success && real.kind === "authoring" && real.patch.kind === "addObjectWithGeometry") {
      return { ...real, patch: { ...real.patch, object: { ...real.patch.object, locked: true } } };
    }
    return real;
  };
  const base = createFoundationSelectionPreviewRegistry();
  const registry = createCommandRegistry();
  for (const descriptor of descriptors) {
    const entry = base.resolve(descriptor.identifier);
    if (entry === null) {
      throw new Error(`descriptor "${descriptor.identifier}" ausente no registry base.`);
    }
    const binding =
      descriptor.identifier === "object.createPrimitive"
        ? { ...entry.binding, handler: lockedCube }
        : entry.binding;
    const result = registry.register(descriptor, binding);
    if (!result.success) {
      throw new Error(`registro falhou para ${descriptor.identifier}: ${result.reason}.`);
    }
  }
  return registry;
}

describe("selection.set (F-11)", () => {
  it("seleção ordenada sem revision autoral; ChangeSet de sessão separado; selection.get verbatim", () => {
    const harness = createHarness({
      registry: createFoundationSelectionPreviewRegistry(),
      identifierQueues: {
        document: ["document-001"],
        object: ["object-001", "object-002"],
        geometry: ["geometry-001", "geometry-002"],
      },
    });
    const create = send(harness, "owner", {
      commandIdentifier: "project.create",
      schemaVersion: 1,
      requestIdentifier: "create",
      arguments: { name: "Selection", units: "meters" },
    });
    const documentIdentifier = requireString(create.output?.documentIdentifier);
    const identifiers = ["object-001", "object-002"].map((_, index) => {
      const cube = send(harness, "owner", {
        commandIdentifier: "object.createPrimitive",
        schemaVersion: 1,
        requestIdentifier: `cube-${index}`,
        documentIdentifier,
        expectedRevision: index,
        arguments: { name: "Cube", kind: "cube", dimensions: [1, 1, 1] },
      });
      return requireString(cube.output?.objectIdentifier);
    });
    const before = authoringFingerprint(harness);
    const eventsBefore = harness.events.length;
    const select = send(
      harness,
      "owner",
      selectionRequest(
        [identifiers[1], identifiers[0]],
        identifiers[1],
        "select",
        documentIdentifier,
      ),
    );
    expect(select.status).toBe("applied");
    expect(select.documentRevision).toBe(2);
    expect(select.changedIdentifiers).toEqual([]);
    expect(authoringFingerprint(harness)).toBe(before);
    expect(harness.events.length).toBe(eventsBefore + 1);
    const event = harness.events[harness.events.length - 1];
    expect(event?.categories).toEqual(["selectionChanged"]);
    expect(event?.previousRevision).toBe(2);
    expect(event?.documentRevision).toBe(2);
    expect(event?.changedObjectIdentifiers).toEqual([identifiers[1], identifiers[0]]);
    const selection = send(harness, "owner", {
      commandIdentifier: "selection.get",
      schemaVersion: 1,
      requestIdentifier: "selection-get",
      arguments: {},
    });
    expect(selection.output).toEqual({
      objectIdentifiers: [identifiers[1], identifiers[0]],
      activeObjectIdentifier: identifiers[1],
    });
  });

  it("IDs duplicados → INVALID_INPUT (uniqueItems canônico); ordem fornecida é preservada", () => {
    const { harness, objectIdentifier } = seed();
    const duplicate = send(
      harness,
      "owner",
      selectionRequest([objectIdentifier, objectIdentifier], objectIdentifier),
    );
    expect(duplicate.status).toBe("rejected");
    expect(duplicate.diagnostics[0]?.code).toBe("INVALID_INPUT");
  });

  it("active fora da seleção ou null com seleção não vazia → INVALID_INPUT (ratificação MIX-003)", () => {
    const { harness, objectIdentifier } = seed();
    const outside = send(harness, "owner", selectionRequest([objectIdentifier], "object-999"));
    expect(outside.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(outside.diagnostics[0]?.fieldPath).toBe("/arguments/activeObjectIdentifier");
    const nullActive = send(
      harness,
      "owner",
      selectionRequest([objectIdentifier], null, "select-2"),
    );
    expect(nullActive.diagnostics[0]?.code).toBe("INVALID_INPUT");
  });

  it("seleção vazia + active null → applied; ID inexistente → NOT_FOUND", () => {
    const { harness } = seed();
    const empty = send(harness, "owner", selectionRequest([], null));
    expect(empty.status).toBe("applied");
    expect(empty.output).toEqual({ objectIdentifiers: [], activeObjectIdentifier: null });
    const missing = send(
      harness,
      "owner",
      selectionRequest(["object-999"], "object-999", "select-2"),
    );
    expect(missing.diagnostics[0]?.code).toBe("NOT_FOUND");
    expect(missing.diagnostics[0]?.relatedIdentifiers).toEqual(["object-999"]);
    expect(harness.dispatcher.readState().session.orderedSelection).toEqual([]);
  });

  it("session command sem documentIdentifier é válido; target errado → CONFLICT", () => {
    const { harness, objectIdentifier } = seed();
    const withoutTarget = send(
      harness,
      "owner",
      selectionRequest([objectIdentifier], objectIdentifier),
    );
    expect(withoutTarget.status).toBe("applied");
    const wrongTarget = send(
      harness,
      "owner",
      selectionRequest([objectIdentifier], objectIdentifier, "select-2", "document-999"),
    );
    expect(wrongTarget.diagnostics[0]?.code).toBe("CONFLICT");
  });

  it("cliente sem session.control → PERMISSION_DENIED sem divulgar revision", () => {
    const { harness, objectIdentifier } = seed();
    const denied = send(
      harness,
      "readOnly",
      selectionRequest([objectIdentifier], objectIdentifier),
    );
    expect(denied.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(denied.documentRevision).toBeNull();
    expect(denied.output).toBeUndefined();
  });

  it("undo de create remove seleção inválida; redo restaura IDs sem re-selecionar", () => {
    const { harness, documentIdentifier, objectIdentifier } = seed();
    send(harness, "owner", selectionRequest([objectIdentifier], objectIdentifier));
    const undo = send(harness, "owner", {
      commandIdentifier: "history.undo",
      schemaVersion: 1,
      requestIdentifier: "undo",
      documentIdentifier,
      expectedRevision: 1,
      arguments: {},
    });
    expect(undo.status).toBe("applied");
    expect(harness.dispatcher.readState().session.orderedSelection).toEqual([]);
    expect(harness.dispatcher.readState().session.activeElementIdentifier).toBeNull();
    const sanitizeEvent = harness.events[harness.events.length - 1];
    expect(sanitizeEvent?.categories).toEqual(["selectionChanged"]);
    expect(sanitizeEvent?.changedObjectIdentifiers).toEqual([objectIdentifier]);
    const redo = send(harness, "owner", {
      commandIdentifier: "history.redo",
      schemaVersion: 1,
      requestIdentifier: "redo",
      documentIdentifier,
      expectedRevision: 2,
      arguments: {},
    });
    expect(redo.status).toBe("applied");
    expect(harness.dispatcher.readState().document?.document.objects[0]?.identifier).toBe(
      objectIdentifier,
    );
    expect(harness.dispatcher.readState().session.orderedSelection).toEqual([]);
    expect(harness.dispatcher.readState().session.activeElementIdentifier).toBeNull();
  });
});

describe("tool.begin/update/cancel/commit (F-10 e negativos)", () => {
  it("begin fixa fonte/token; update incrementa previewRevision; cancel descarta; documento intacto", () => {
    const seeded = seed();
    const { harness } = seeded;
    const before = authoringFingerprint(seeded.harness);
    const golden = goldenOf(harness);
    const eventsBefore = harness.events.length;
    const token = beginPreview(seeded);
    const begin = harness.dispatcher.readState().previews.get(token);
    expect(begin?.sourceRevision).toBe(1);
    expect(begin?.previewRevision).toBe(0);
    expect(begin?.sourceDocument).toBe(harness.dispatcher.readState().document?.document);
    const update = send(harness, "owner", updateRequest(token, movedTransform(3)));
    expect(update.status).toBe("applied");
    expect(update.output?.previewRevision).toBe(1);
    expect(update.output?.canCommit).toBe(true);
    const identical = send(harness, "owner", updateRequest(token, movedTransform(3), "update-2"));
    expect(identical.status).toBe("noChange");
    expect(identical.output?.previewRevision).toBe(1);
    const cancel = send(harness, "owner", cancelRequest(token));
    expect(cancel.status).toBe("applied");
    expect(cancel.output).toEqual({ previewIdentifier: token, cancelled: true });
    expect(harness.dispatcher.readState().previews.size).toBe(0);
    expect(authoringFingerprint(seeded.harness)).toBe(before);
    expect(goldenOf(harness)).toBe(golden);
    expect(harness.events.length).toBe(eventsBefore);
  });

  it("begin concorrente do mesmo cliente → CONFLICT; após cancel, novo begin é permitido", () => {
    const seeded = seed();
    const token = beginPreview(seeded);
    const conflict = send(
      seeded.harness,
      "owner",
      beginRequest(seeded.documentIdentifier, seeded.objectIdentifier, 1, "begin-2"),
    );
    expect(conflict.diagnostics[0]?.code).toBe("CONFLICT");
    send(seeded.harness, "owner", cancelRequest(token));
    const second = send(
      seeded.harness,
      "owner",
      beginRequest(seeded.documentIdentifier, seeded.objectIdentifier, 1, "begin-3"),
    );
    expect(second.status).toBe("applied");
  });

  it("token de outro cliente → PERMISSION_DENIED sem detalhes; dono diferente pode iniciar preview", () => {
    const seeded = seed({
      clients: { ...HOST_CLIENTS, owner2: HOST_CLIENTS.owner ?? [] },
    });
    const { harness } = seeded;
    const token = beginPreview(seeded);
    const foreign = send(harness, "owner2", updateRequest(token, movedTransform(3)));
    expect(foreign.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(foreign.documentRevision).toBeNull();
    expect(foreign.diagnostics[0]?.relatedIdentifiers).toEqual([]);
    expect(foreign.diagnostics[0]?.message).not.toContain(token);
    const ownBegin = send(
      harness,
      "owner2",
      beginRequest(seeded.documentIdentifier, seeded.objectIdentifier, 1, "begin-owner2"),
    );
    expect(ownBegin.status).toBe("applied");
    const token2 = requireString(ownBegin.output?.previewIdentifier);
    expect(token2).not.toBe(token);
    expect(send(harness, "owner2", cancelRequest(token2)).status).toBe("applied");
  });

  it("update stale após mutação autoral → STALE_REVISION sem mutação", () => {
    const seeded = seed();
    const { harness, documentIdentifier, objectIdentifier } = seeded;
    const token = beginPreview(seeded);
    send(harness, "owner", transformRequest(documentIdentifier, objectIdentifier, 1));
    const golden = goldenOf(harness);
    const stale = send(harness, "owner", updateRequest(token, movedTransform(3)));
    expect(stale.diagnostics[0]?.code).toBe("STALE_REVISION");
    expect(goldenOf(harness)).toBe(golden);
    expect(harness.dispatcher.readState().document?.revision).toBe(2);
  });

  it("commit com source stale (expectedRevision corrente) → STALE_REVISION sem aplicar; token cancelável", () => {
    const seeded = seed();
    const { harness, documentIdentifier, objectIdentifier } = seeded;
    const token = beginPreview(seeded);
    send(harness, "owner", updateRequest(token, movedTransform(3)));
    send(harness, "owner", transformRequest(documentIdentifier, objectIdentifier, 1));
    const stale = send(harness, "owner", commitRequest(documentIdentifier, token, 2));
    expect(stale.diagnostics[0]?.code).toBe("STALE_REVISION");
    expect(harness.dispatcher.readState().document?.revision).toBe(2);
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(2);
    expect(send(harness, "owner", cancelRequest(token)).status).toBe("applied");
  });

  it("commit com expectedRevision obsoleto → STALE_REVISION do pipeline sem aplicar", () => {
    const seeded = seed();
    const { harness, documentIdentifier, objectIdentifier } = seeded;
    const token = beginPreview(seeded);
    send(harness, "owner", transformRequest(documentIdentifier, objectIdentifier, 1));
    const stale = send(harness, "owner", commitRequest(documentIdentifier, token, 1));
    expect(stale.diagnostics[0]?.code).toBe("STALE_REVISION");
    expect(harness.dispatcher.readState().document?.revision).toBe(2);
  });

  it("cancel é válido mesmo com source revision stale", () => {
    const seeded = seed();
    const { harness, documentIdentifier, objectIdentifier } = seeded;
    const token = beginPreview(seeded);
    send(harness, "owner", transformRequest(documentIdentifier, objectIdentifier, 1));
    const cancel = send(harness, "owner", cancelRequest(token));
    expect(cancel.status).toBe("applied");
    expect(harness.dispatcher.readState().previews.size).toBe(0);
    expect(harness.dispatcher.readState().document?.revision).toBe(2);
  });

  it("commit aplica uma vez via dispatcher (+1 revision, 1 Undo, 1 evento) e consome o token", () => {
    const seeded = seed();
    const { harness, documentIdentifier } = seeded;
    const token = beginPreview(seeded);
    send(harness, "owner", updateRequest(token, movedTransform(3)));
    const eventsBefore = harness.events.length;
    const commit = send(harness, "owner", commitRequest(documentIdentifier, token, 1));
    expect(commit.status).toBe("applied");
    expect(commit.documentRevision).toBe(2);
    expect(commit.historyEntryIdentifier).toBeDefined();
    expect(harness.events.length).toBe(eventsBefore + 1);
    expect(harness.events[harness.events.length - 1]?.categories).toEqual([
      "transformChanged",
      "historyChanged",
    ]);
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(2);
    expect(harness.dispatcher.readState().previews.size).toBe(0);
    expect(
      send(harness, "owner", commitRequest(documentIdentifier, token, 2, "commit-2")).diagnostics[0]
        ?.code,
    ).toBe("NOT_FOUND");
    expect(
      send(harness, "owner", updateRequest(token, movedTransform(4), "update-2")).diagnostics[0]
        ?.code,
    ).toBe("NOT_FOUND");
    expect(send(harness, "owner", cancelRequest(token, "cancel-2")).diagnostics[0]?.code).toBe(
      "NOT_FOUND",
    );
  });

  it("no-op commit consome o token e NÃO cria history/evento/revision", () => {
    const seeded = seed();
    const { harness, documentIdentifier } = seeded;
    const token = beginPreview(seeded);
    const eventsBefore = harness.events.length;
    const commit = send(harness, "owner", commitRequest(documentIdentifier, token, 1));
    expect(commit.status).toBe("noChange");
    expect(commit.documentRevision).toBe(1);
    expect(commit.historyEntryIdentifier).toBeUndefined();
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(1);
    expect(harness.events.length).toBe(eventsBefore);
    expect(harness.dispatcher.readState().previews.size).toBe(0);
    expect(
      send(harness, "owner", commitRequest(documentIdentifier, token, 1, "commit-2")).diagnostics[0]
        ?.code,
    ).toBe("NOT_FOUND");
  });

  it("hemisfério q/-q: update equivalente é noChange e commit no-op consome token sem mutar", () => {
    const seeded = seed();
    const { harness, documentIdentifier } = seeded;
    const token = beginPreview(seeded);
    const negated = {
      translation: [0, 0, 0],
      rotation: [0, 0, 0, -1],
      scale: [1, 1, 1],
    };
    const update = send(harness, "owner", updateRequest(token, negated));
    expect(update.status).toBe("noChange");
    expect(update.output?.previewRevision).toBe(0);
    const commit = send(harness, "owner", commitRequest(documentIdentifier, token, 1));
    expect(commit.status).toBe("noChange");
    expect(
      harness.dispatcher.readState().document?.document.objects[0]?.transform.rotation,
    ).toEqual([0, 0, 0, 1]);
    expect(harness.dispatcher.readState().previews.size).toBe(0);
  });

  it("objeto locked rejeita object.transform e tool.begin", () => {
    const seeded = seed({ registry: registryWithLockedCube() });
    const { harness, documentIdentifier, objectIdentifier } = seeded;
    const transform = send(
      harness,
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1),
    );
    expect(transform.diagnostics[0]?.code).toBe("LOCKED");
    const begin = send(harness, "owner", beginRequest(documentIdentifier, objectIdentifier, 1));
    expect(begin.diagnostics[0]?.code).toBe("LOCKED");
    expect(harness.dispatcher.readState().document?.revision).toBe(1);
    expect(harness.dispatcher.readState().previews.size).toBe(0);
  });

  it("lifecycle (project.create) descarta tokens da geração anterior", () => {
    const seeded = seed({ confirmDirtyReplacement: () => true });
    const { harness } = seeded;
    const token = beginPreview(seeded);
    const create = send(harness, "owner", {
      commandIdentifier: "project.create",
      schemaVersion: 1,
      requestIdentifier: "create-2",
      arguments: { name: "Next", units: "meters" },
    });
    expect(create.status).toBe("applied");
    expect(harness.dispatcher.readState().generation).toBe(2);
    expect(harness.dispatcher.readState().previews.size).toBe(0);
    expect(
      send(harness, "owner", updateRequest(token, movedTransform(3))).diagnostics[0]?.code,
    ).toBe("NOT_FOUND");
  });

  it("token desconhecido → NOT_FOUND em update/cancel/commit", () => {
    const seeded = seed();
    const { harness, documentIdentifier } = seeded;
    expect(
      send(harness, "owner", updateRequest("preview-999", movedTransform(3))).diagnostics[0]?.code,
    ).toBe("NOT_FOUND");
    expect(send(harness, "owner", cancelRequest("preview-999")).diagnostics[0]?.code).toBe(
      "NOT_FOUND",
    );
    expect(
      send(harness, "owner", commitRequest(documentIdentifier, "preview-999", 1)).diagnostics[0]
        ?.code,
    ).toBe("NOT_FOUND");
  });

  it("tool.begin exige target/revision; quaternion não unitário → INVALID_INPUT semântico", () => {
    const seeded = seed();
    const { harness, objectIdentifier } = seeded;
    const noTarget = send(harness, "owner", {
      commandIdentifier: "tool.begin",
      schemaVersion: 1,
      requestIdentifier: "begin-no-target",
      arguments: { operationIdentifier: "object.transform", objectIdentifier },
    });
    expect(noTarget.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(noTarget.diagnostics[0]?.fieldPath).toBe("/documentIdentifier");
    const token = beginPreview(seeded);
    const badRotation = send(
      harness,
      "owner",
      updateRequest(
        token,
        { translation: [0, 0, 0], rotation: [0, 0, 0, 0.5], scale: [1, 1, 1] },
        "update-bad",
      ),
    );
    expect(badRotation.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(badRotation.diagnostics[0]?.fieldPath).toBe("/arguments/transform");
  });
});

describe("history.get (read-only)", () => {
  it("contagens/disponibilidade refletem stacks; determinística e sem mutação", () => {
    const seeded = seed();
    const { harness, documentIdentifier, objectIdentifier } = seeded;
    const query = (requestIdentifier: string): CommandResponse =>
      send(harness, "owner", {
        commandIdentifier: "history.get",
        schemaVersion: 1,
        requestIdentifier,
        arguments: {},
      });
    const initial = query("history-1");
    expect(initial.status).toBe("ok");
    expect(initial.output).toEqual({ undoCount: 1, redoCount: 0, canUndo: true, canRedo: false });
    const before = authoringFingerprint(seeded.harness);
    expect(query("history-2").output).toEqual(initial.output);
    expect(authoringFingerprint(seeded.harness)).toBe(before);
    send(harness, "owner", transformRequest(documentIdentifier, objectIdentifier, 1));
    send(harness, "owner", {
      commandIdentifier: "history.undo",
      schemaVersion: 1,
      requestIdentifier: "undo",
      documentIdentifier,
      expectedRevision: 2,
      arguments: {},
    });
    expect(query("history-3").output).toEqual({
      undoCount: 1,
      redoCount: 1,
      canUndo: true,
      canRedo: true,
    });
    const readOnly = send(harness, "readOnly", {
      commandIdentifier: "history.get",
      schemaVersion: 1,
      requestIdentifier: "history-readonly",
      arguments: {},
    });
    expect(readOnly.status).toBe("ok");
  });

  it("sem documento/histórico → zeros, status ok", () => {
    const harness = createHarness({ registry: createFoundationSelectionPreviewRegistry() });
    const response = send(harness, "owner", {
      commandIdentifier: "history.get",
      schemaVersion: 1,
      requestIdentifier: "history-empty",
      arguments: {},
    });
    expect(response.status).toBe("ok");
    expect(response.output).toEqual({ undoCount: 0, redoCount: 0, canUndo: false, canRedo: false });
  });
});

describe("availability real e schemas (MIX-006)", () => {
  it("34 handlers disponíveis (11 queries + 23 commands); save/open planned sem handler", () => {
    const registry = createFoundationSelectionPreviewRegistry();
    const available = registry.listAvailable();
    expect(available.map((entry) => entry.descriptor.identifier)).toEqual([
      "geometry.validate",
      "history.get",
      "history.redo",
      "history.undo",
      "mesh.bevelEdges",
      "mesh.bridge",
      "mesh.deleteElements",
      "mesh.extrudeFaces",
      "mesh.getTopology",
      "mesh.insetFaces",
      "mesh.loopCut",
      "mesh.mergeVertices",
      "mesh.splitFace",
      "object.convertToEditableMesh",
      "object.createPrimitive",
      "object.inspect",
      "object.list",
      "object.measure",
      "object.transform",
      "project.create",
      "project.getSummary",
      "selection.get",
      "selection.set",
      "snap.configure",
      "snap.findCandidate",
      "snap.get",
      "tool.begin",
      "tool.cancel",
      "tool.commit",
      "tool.update",
      "view.frame",
      "view.get",
      "view.set",
      "workplane.set",
    ]);
    for (const entry of available) {
      expect(entry.binding.handler).not.toBeNull();
    }
    for (const identifier of ["project.save", "project.open"]) {
      const entry = registry.resolve(identifier);
      expect(entry?.binding.availability).toBe("planned");
      expect(entry?.binding.handler).toBeNull();
    }
    expect(registry.resolve("tool.commit")?.binding.undoPolicy).toBe("authoring");
    expect(registry.resolve("selection.set")?.binding.undoPolicy).toBe("none");
    expect(registry.resolve("history.get")?.descriptor.kind).toBe("query");
  });

  it("examples canônicos validam contra inputSchema dos novos descriptors", () => {
    for (const identifier of [
      "selection.set",
      "history.get",
      "tool.begin",
      "tool.update",
      "tool.commit",
      "tool.cancel",
    ]) {
      const descriptor = descriptors.find((candidate) => candidate.identifier === identifier);
      expect(descriptor).toBeDefined();
      for (const example of descriptor?.examples ?? []) {
        expectValidationSuccess(validateArguments(compileDescriptor(identifier), example));
      }
    }
  });

  it("input inválido é rejeitado pelo schema antes do handler", () => {
    const seeded = seed();
    const { harness } = seeded;
    const missingActive = send(harness, "owner", {
      commandIdentifier: "selection.set",
      schemaVersion: 1,
      requestIdentifier: "select-missing",
      arguments: { objectIdentifiers: [] },
    });
    expect(missingActive.diagnostics[0]?.code).toBe("INVALID_INPUT");
    const missingOperation = send(harness, "owner", {
      commandIdentifier: "tool.begin",
      schemaVersion: 1,
      requestIdentifier: "begin-missing",
      documentIdentifier: seeded.documentIdentifier,
      expectedRevision: 1,
      arguments: { objectIdentifier: seeded.objectIdentifier },
    });
    expect(missingOperation.diagnostics[0]?.code).toBe("INVALID_INPUT");
  });
});

/** Regressões de ownership da revisão independente (D-M6-1: F01 preview, F03 limite autoral). */
describe("ownership writer-owned (D-M6-1)", () => {
  it("F01 identidade: proposedTransform no registry não aliasa o transform do caller", () => {
    const seeded = seed();
    const token = beginPreview(seeded);
    const callerTransform = { translation: [3, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    const update = send(seeded.harness, "owner", updateRequest(token, callerTransform));
    expect(update.status).toBe("applied");
    const stored = seeded.harness.dispatcher.readState().previews.get(token)?.proposedTransform;
    expect(stored).toEqual(callerTransform);
    expect(stored).not.toBe(callerTransform);
    expect(stored?.translation).not.toBe(callerTransform.translation);
    expect(stored?.rotation).not.toBe(callerTransform.rotation);
    expect(stored?.scale).not.toBe(callerTransform.scale);
  });

  it("F01 scratch-reuse: mesmo objeto mutável com valores diferentes incrementa previewRevision", () => {
    const seeded = seed();
    const token = beginPreview(seeded);
    const scratch = { translation: [3, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    const first = send(seeded.harness, "owner", updateRequest(token, scratch));
    expect(first.status).toBe("applied");
    expect(first.output?.previewRevision).toBe(1);
    scratch.translation[0] = 5;
    const second = send(seeded.harness, "owner", updateRequest(token, scratch, "update-2"));
    expect(second.status).toBe("applied");
    expect(second.output?.previewRevision).toBe(2);
    expect(second.output?.proposedTransform).toEqual({
      translation: [5, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
  });

  it("F01 mutação pós-dispatch: commit aplica o valor PREVIEWED, não o mutado pelo caller", () => {
    const seeded = seed();
    const { harness, documentIdentifier } = seeded;
    const token = beginPreview(seeded);
    const callerTransform = { translation: [3, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    send(harness, "owner", updateRequest(token, callerTransform));
    callerTransform.translation[0] = 999;
    const commit = send(harness, "owner", commitRequest(documentIdentifier, token, 1));
    expect(commit.status).toBe("applied");
    expect(commit.output?.transform).toEqual({
      translation: [3, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    expect(
      harness.dispatcher.readState().document?.document.objects[0]?.transform.translation,
    ).toEqual([3, 0, 0]);
  });

  it("F03 limite autoral: mutação do caller após object.transform não quebra undo/redo", () => {
    const seeded = seed();
    const { harness, documentIdentifier, objectIdentifier } = seeded;
    const callerTransform = { translation: [2, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    const applied = send(harness, "owner", {
      commandIdentifier: "object.transform",
      schemaVersion: 1,
      requestIdentifier: "transform-owned",
      documentIdentifier,
      expectedRevision: 1,
      arguments: { objectIdentifier, transform: callerTransform },
    });
    expect(applied.status).toBe("applied");
    callerTransform.translation[0] = 999;
    const undo = send(harness, "owner", {
      commandIdentifier: "history.undo",
      schemaVersion: 1,
      requestIdentifier: "undo-owned",
      documentIdentifier,
      expectedRevision: 2,
      arguments: {},
    });
    expect(undo.status).toBe("applied");
    expect(
      harness.dispatcher.readState().document?.document.objects[0]?.transform.translation,
    ).toEqual([0, 0, 0]);
    const redo = send(harness, "owner", {
      commandIdentifier: "history.redo",
      schemaVersion: 1,
      requestIdentifier: "redo-owned",
      documentIdentifier,
      expectedRevision: 3,
      arguments: {},
    });
    expect(redo.status).toBe("applied");
    expect(
      harness.dispatcher.readState().document?.document.objects[0]?.transform.translation,
    ).toEqual([2, 0, 0]);
  });

  it("D-M6-2: mutação do caller após createPrimitive não corrompe undo/redo de create", () => {
    const harness = createHarness({
      registry: createFoundationSelectionPreviewRegistry(),
      identifierQueues: {
        document: ["document-001"],
        object: ["object-001"],
        geometry: ["geometry-001"],
      },
    });
    const create = send(harness, "owner", {
      commandIdentifier: "project.create",
      schemaVersion: 1,
      requestIdentifier: "create-owned",
      arguments: { name: "Ownership create", units: "meters" },
    });
    const documentIdentifier = requireString(create.output?.documentIdentifier);
    const callerTransform = { translation: [2, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] };
    const callerDimensions = [1, 1, 1];
    const cube = send(harness, "owner", {
      commandIdentifier: "object.createPrimitive",
      schemaVersion: 1,
      requestIdentifier: "cube-owned",
      documentIdentifier,
      expectedRevision: 0,
      arguments: {
        name: "Cube",
        kind: "cube",
        dimensions: callerDimensions,
        transform: callerTransform,
      },
    });
    expect(cube.status).toBe("applied");
    const objectIdentifier = requireString(cube.output?.objectIdentifier);
    const geometryIdentifier = requireString(cube.output?.geometryIdentifier);
    callerTransform.translation[0] = 999;
    callerDimensions[0] = 999;
    expect(
      harness.dispatcher.readState().document?.document.objects[0]?.transform.translation,
    ).toEqual([2, 0, 0]);
    const undo = send(harness, "owner", {
      commandIdentifier: "history.undo",
      schemaVersion: 1,
      requestIdentifier: "undo-create-owned",
      documentIdentifier,
      expectedRevision: 1,
      arguments: {},
    });
    expect(undo.status).toBe("applied");
    expect(harness.dispatcher.readState().document?.document.objects).toHaveLength(0);
    expect(harness.dispatcher.readState().document?.document.geometries).toHaveLength(0);
    const redo = send(harness, "owner", {
      commandIdentifier: "history.redo",
      schemaVersion: 1,
      requestIdentifier: "redo-create-owned",
      documentIdentifier,
      expectedRevision: 2,
      arguments: {},
    });
    expect(redo.status).toBe("applied");
    const restored = harness.dispatcher.readState().document?.document.objects[0];
    expect(restored?.identifier).toBe(objectIdentifier);
    expect(restored?.transform.translation).toEqual([2, 0, 0]);
    const restoredGeometry = harness.dispatcher.readState().document?.document.geometries[0];
    expect(restoredGeometry).toMatchObject({
      identifier: geometryIdentifier,
      kind: "primitive",
      recipe: { kind: "cube", dimensions: [1, 1, 1] },
    });
  });
});
