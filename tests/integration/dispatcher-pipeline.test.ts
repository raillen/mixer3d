import { describe, expect, it } from "vitest";
import {
  createCommandRegistry,
  createFoundationWriterRegistry,
  type CommandRegistry,
  type HandlerBinding,
} from "../../src/application/commands/command-registry.ts";
import { createProject } from "../../src/application/commands/handlers/create-project.ts";
import { createPrimitive } from "../../src/application/commands/handlers/create-primitive.ts";
import { transformObject } from "../../src/application/commands/handlers/transform-object.ts";
import {
  redoHistory,
  undoHistory,
} from "../../src/application/commands/handlers/history-undo-redo.ts";
import type { MutationHandler } from "../../src/application/commands/handlers/mutation-handler.ts";
import type { QueryHandler } from "../../src/application/queries/query-handler.ts";
import { createCommandDispatcher } from "../../src/application/transactions/command-dispatcher.ts";
import type { CommandDiagnostic } from "../../src/application/commands/command-validation.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { canonicalByteLength } from "../../src/application/transactions/canonical-json-string.ts";
import type { ChangeSet } from "../../src/application/events/change-set.ts";
import { findDescriptor } from "../contracts/contract-test-helpers.ts";
import {
  createHarness,
  HOST_CLIENTS,
  makeIdentifierGenerator,
  replayFixture,
  type HarnessOptions,
} from "./dispatcher-harness.ts";

function requireString(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error(`esperava string, recebeu ${JSON.stringify(value)}.`);
  }
  return value;
}

function createRequest(requestIdentifier = "create", name = "Foundation cube"): unknown {
  return {
    commandIdentifier: "project.create",
    schemaVersion: 1,
    requestIdentifier,
    arguments: { name, units: "meters" },
  };
}

function cubeRequest(
  documentIdentifier: string,
  expectedRevision = 0,
  requestIdentifier = "cube",
): unknown {
  return {
    commandIdentifier: "object.createPrimitive",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: { name: "Cube", kind: "cube", dimensions: [1, 1, 1] },
  };
}

function transformRequest(
  documentIdentifier: string,
  objectIdentifier: string,
  expectedRevision: number,
  translation: readonly number[],
  requestIdentifier = "transform",
  rotation: readonly number[] = [0, 0, 0, 1],
): unknown {
  return {
    commandIdentifier: "object.transform",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: { objectIdentifier, transform: { translation, rotation, scale: [1, 1, 1] } },
  };
}

function historyRequest(
  commandIdentifier: "history.undo" | "history.redo",
  documentIdentifier: string,
  expectedRevision: number,
  requestIdentifier: string,
): unknown {
  return {
    commandIdentifier,
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: {},
  };
}

interface Seeded {
  readonly harness: ReturnType<typeof createHarness>;
  readonly documentIdentifier: string;
  readonly objectIdentifier: string;
  readonly geometryIdentifier: string;
}

function seedCube(options: HarnessOptions = {}): Seeded {
  const harness = createHarness({
    identifierQueues: replayFixture.host.identifierQueues,
    ...options,
  });
  const createResponse = harness.dispatcher.dispatch("owner", createRequest());
  const documentIdentifier = requireString(createResponse.output?.documentIdentifier);
  const cubeResponse = harness.dispatcher.dispatch("owner", cubeRequest(documentIdentifier));
  return {
    harness,
    documentIdentifier,
    objectIdentifier: requireString(cubeResponse.output?.objectIdentifier),
    geometryIdentifier: requireString(cubeResponse.output?.geometryIdentifier),
  };
}

function registryWith(overrides: Readonly<Record<string, HandlerBinding>>): CommandRegistry {
  const base: Readonly<Record<string, HandlerBinding>> = {
    "project.create": { availability: "available", undoPolicy: "none", handler: createProject },
    "object.createPrimitive": {
      availability: "available",
      undoPolicy: "authoring",
      handler: createPrimitive,
    },
    "object.transform": {
      availability: "available",
      undoPolicy: "authoring",
      handler: transformObject,
    },
    "history.undo": { availability: "available", undoPolicy: "none", handler: undoHistory },
    "history.redo": { availability: "available", undoPolicy: "none", handler: redoHistory },
  };
  const registry = createCommandRegistry();
  for (const [identifier, binding] of Object.entries({ ...base, ...overrides })) {
    const result = registry.register(findDescriptor(identifier), binding);
    if (!result.success) {
      throw new Error(`registro falhou para ${identifier}: ${result.reason}.`);
    }
  }
  return registry;
}

describe("pipeline: limites de transporte e discriminação de erros", () => {
  it("request acima de 256 KiB rejeitado RESOURCE_LIMIT antes de parse/execução", () => {
    const harness = createHarness();
    const oversized = createRequest("create", "x".repeat(300 * 1024));
    const response = harness.dispatcher.dispatch("owner", oversized);
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("RESOURCE_LIMIT");
    expect(harness.dispatcher.readState().document).toBeNull();
    expect(harness.events).toEqual([]);
  });

  it("cap exato: request com bytes == cap passa; cap-1 rejeita antes da execução", () => {
    const raw = JSON.stringify(createRequest());
    const bytes = new TextEncoder().encode(raw).length;
    const fits = createHarness({ requestByteCap: bytes });
    expect(fits.dispatcher.dispatch("owner", raw).status).toBe("applied");
    const exceeds = createHarness({ requestByteCap: bytes - 1 });
    const response = exceeds.dispatcher.dispatch("owner", raw);
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("RESOURCE_LIMIT");
    expect(exceeds.dispatcher.readState().document).toBeNull();
  });

  it("JSON malformado → INVALID_INPUT com requestIdentifier null no transporte", () => {
    const harness = createHarness();
    const response = harness.dispatcher.dispatch("owner", "{invalid json");
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(response.requestIdentifier).toBeNull();
  });

  it("UNKNOWN_COMMAND antes da validação de input; versão futura → UNSUPPORTED_SCHEMA_VERSION", () => {
    const harness = createHarness();
    const unknown = harness.dispatcher.dispatch("owner", {
      commandIdentifier: "object.missing",
      schemaVersion: 1,
      requestIdentifier: "u",
      arguments: { lixo: true },
    });
    expect(unknown.diagnostics[0]?.code).toBe("UNKNOWN_COMMAND");
    const future = harness.dispatcher.dispatch("owner", {
      commandIdentifier: "project.create",
      schemaVersion: 2,
      requestIdentifier: "f",
      arguments: { name: "x", units: "meters" },
    });
    expect(future.diagnostics[0]?.code).toBe("UNSUPPORTED_SCHEMA_VERSION");
  });

  it("ADR-004 §7: inteiro não seguro em campo sem maximum → INVALID_INPUT (chamada direta)", () => {
    const harness = createHarness();
    const response = harness.dispatcher.dispatch("owner", {
      commandIdentifier: "object.list",
      schemaVersion: 1,
      requestIdentifier: "unsafe",
      arguments: { offset: 9007199254740992 },
    });
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(response.diagnostics[0]?.fieldPath).toBe("/arguments/offset");
  });

  it("output inválido do handler antes do commit → INTERNAL_ERROR + rollback, sem ChangeSet", () => {
    const badOutput: MutationHandler = (context, input) => {
      const real = transformObject(context, input);
      return real.success && real.kind === "authoring" ? { ...real, output: {} } : real;
    };
    const { harness, documentIdentifier, objectIdentifier } = seedCube({
      registry: registryWith({
        "object.transform": {
          availability: "available",
          undoPolicy: "authoring",
          handler: badOutput,
        },
      }),
    });
    const before = harness.dispatcher.readState().document?.revision;
    const eventCount = harness.events.length;
    const response = harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0]),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("INTERNAL_ERROR");
    expect(harness.dispatcher.readState().document?.revision).toBe(before);
    expect(harness.events).toHaveLength(eventCount);
  });

  it("objeto locked → LOCKED sem mutação", () => {
    const lockedCube: MutationHandler = (context, input) => {
      const real = createPrimitive(context, input);
      if (
        real.success &&
        real.kind === "authoring" &&
        real.patch.kind === "addObjectWithGeometry"
      ) {
        return {
          ...real,
          patch: { ...real.patch, object: { ...real.patch.object, locked: true } },
        };
      }
      return real;
    };
    const { harness, documentIdentifier, objectIdentifier } = seedCube({
      registry: registryWith({
        "object.createPrimitive": {
          availability: "available",
          undoPolicy: "authoring",
          handler: lockedCube,
        },
      }),
    });
    const response = harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0]),
    );
    expect(response.diagnostics[0]?.code).toBe("LOCKED");
    expect(harness.dispatcher.readState().document?.revision).toBe(1);
  });
});

describe("pipeline: autorização antes de divulgar estado e antes do cache", () => {
  it("cliente readOnly sem document.write → PERMISSION_DENIED com documentRevision null", () => {
    const { harness, documentIdentifier, objectIdentifier } = seedCube();
    const response = harness.dispatcher.dispatch(
      "readOnly",
      transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0], "denied"),
    );
    expect(response.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(response.documentRevision).toBeNull();
  });

  it("auth revogada ANTES de devolver cache: retry negado sem divulgar output anterior", () => {
    const clients = new Map<string, readonly string[]>([
      ["owner", [...(HOST_CLIENTS.owner ?? [])]],
    ]);
    const errors: CommandDiagnostic[] = [];
    const events: ChangeSet[] = [];
    const dispatcher = createCommandDispatcher({
      registry: createFoundationWriterRegistry(),
      clients,
      createIdentifier: makeIdentifierGenerator(replayFixture.host.identifierQueues),
      reportError: (diagnostic) => errors.push(diagnostic),
      subscribers: [(event) => events.push(event)],
    });
    const createResponse = dispatcher.dispatch("owner", createRequest());
    const documentIdentifier = requireString(createResponse.output?.documentIdentifier);
    dispatcher.dispatch("owner", cubeRequest(documentIdentifier));
    const request = transformRequest(documentIdentifier, "object-001", 1, [2, 0, 0]);
    const applied = dispatcher.dispatch("owner", request);
    expect(applied.status).toBe("applied");
    // Revoga document.write do owner; retry exato deve ser negado antes do cache.
    clients.set(
      "owner",
      (HOST_CLIENTS.owner ?? []).filter((capability) => capability !== "document.write"),
    );
    const retry = dispatcher.dispatch("owner", request);
    expect(retry.status).toBe("rejected");
    expect(retry.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(retry.documentRevision).toBeNull();
    expect(retry.output).toBeUndefined();
  });
});

describe("pipeline: no-op, hemisfério q/-q e preservação de redo", () => {
  it("transform com rotação -q equivalente é noChange (comparação, não mutação)", () => {
    const { harness, documentIdentifier, objectIdentifier } = seedCube();
    const response = harness.dispatcher.dispatch(
      "owner",
      transformRequest(
        documentIdentifier,
        objectIdentifier,
        1,
        [0, 0, 0],
        "no-op-hemisphere",
        [0, 0, 0, -1],
      ),
    );
    expect(response.status).toBe("noChange");
    expect(harness.dispatcher.readState().document?.revision).toBe(1);
    const stored = harness.dispatcher.readState().document?.document.objects[0]?.transform.rotation;
    expect(stored).toEqual([0, 0, 0, 1]);
  });

  it("no-op não elimina redo disponível", () => {
    const { harness, documentIdentifier, objectIdentifier } = seedCube();
    harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0]),
    );
    harness.dispatcher.dispatch(
      "owner",
      historyRequest("history.undo", documentIdentifier, 2, "undo"),
    );
    expect(harness.dispatcher.readState().history.redoStack).toHaveLength(1);
    const noOp = harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 3, [0, 0, 0], "no-op"),
    );
    expect(noOp.status).toBe("noChange");
    expect(harness.dispatcher.readState().history.redoStack).toHaveLength(1);
  });
});

describe("pipeline: histórico, lifecycle e geração", () => {
  it("history vazia: undo/redo → NOT_AVAILABLE", () => {
    const harness = createHarness({ identifierQueues: replayFixture.host.identifierQueues });
    const createResponse = harness.dispatcher.dispatch("owner", createRequest());
    const documentIdentifier = requireString(createResponse.output?.documentIdentifier);
    const undo = harness.dispatcher.dispatch(
      "owner",
      historyRequest("history.undo", documentIdentifier, 0, "undo"),
    );
    const redo = harness.dispatcher.dispatch(
      "owner",
      historyRequest("history.redo", documentIdentifier, 0, "redo"),
    );
    expect(undo.diagnostics[0]?.code).toBe("NOT_AVAILABLE");
    expect(redo.diagnostics[0]?.code).toBe("NOT_AVAILABLE");
  });

  it("undo create remove IDs e redo restaura os MESMOS IDs, sem re-selecionar", () => {
    const { harness, documentIdentifier, objectIdentifier, geometryIdentifier } = seedCube();
    harness.dispatcher.dispatch(
      "owner",
      historyRequest("history.undo", documentIdentifier, 1, "undo"),
    );
    expect(harness.dispatcher.readState().document?.document.objects).toHaveLength(0);
    harness.dispatcher.dispatch(
      "owner",
      historyRequest("history.redo", documentIdentifier, 2, "redo"),
    );
    const state = harness.dispatcher.readState();
    expect(state.document?.document.objects[0]?.identifier).toBe(objectIdentifier);
    expect(state.document?.document.geometries[0]?.identifier).toBe(geometryIdentifier);
    expect(state.session.orderedSelection).toEqual([]);
  });

  it("branch após undo invalida redo", () => {
    const { harness, documentIdentifier, objectIdentifier } = seedCube();
    harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0]),
    );
    harness.dispatcher.dispatch(
      "owner",
      historyRequest("history.undo", documentIdentifier, 2, "undo"),
    );
    expect(harness.dispatcher.readState().history.redoStack).toHaveLength(1);
    const branch = harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 3, [5, 0, 0], "branch"),
    );
    expect(branch.status).toBe("applied");
    expect(harness.dispatcher.readState().history.redoStack).toHaveLength(0);
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(2);
  });

  it("substituição dirty exige confirmação do host; sem confirmar → CANCELLED, com confirmar → nova geração", () => {
    const decline = createHarness({
      identifierQueues: { document: ["document-001", "document-002"] },
    });
    decline.dispatcher.dispatch("owner", createRequest());
    const blocked = decline.dispatcher.dispatch("owner", createRequest("create2"));
    expect(blocked.diagnostics[0]?.code).toBe("CANCELLED");
    expect(decline.dispatcher.readState().generation).toBe(1);

    const accept = createHarness({
      identifierQueues: { document: ["document-001", "document-002"] },
      confirmDirtyReplacement: () => true,
    });
    accept.dispatcher.dispatch("owner", createRequest());
    const replaced = accept.dispatcher.dispatch("owner", createRequest("create2"));
    expect(replaced.status).toBe("applied");
    expect(accept.dispatcher.readState().generation).toBe(2);
    expect(accept.dispatcher.readState().history.undoStack).toHaveLength(0);
  });

  it("invalidação por geração: retry de request da geração anterior → STALE_REVISION sem reexecutar", () => {
    const harness = createHarness({
      identifierQueues: {
        document: ["document-001", "document-002"],
        object: ["object-001"],
        geometry: ["geometry-001"],
      },
      confirmDirtyReplacement: () => true,
    });
    const createResponse = harness.dispatcher.dispatch("owner", createRequest());
    const documentIdentifier = requireString(createResponse.output?.documentIdentifier);
    harness.dispatcher.dispatch("owner", cubeRequest(documentIdentifier));
    const request = transformRequest(documentIdentifier, "object-001", 1, [2, 0, 0]);
    expect(harness.dispatcher.dispatch("owner", request).status).toBe("applied");
    harness.dispatcher.dispatch("owner", createRequest("create2"));
    const retry = harness.dispatcher.dispatch("owner", request);
    expect(retry.diagnostics[0]?.code).toBe("STALE_REVISION");
    expect(harness.dispatcher.readState().document?.revision).toBe(0);
  });

  it("pós-eviction: retry idêntico reexecuta (não presume idempotência)", () => {
    const { harness, documentIdentifier, objectIdentifier } = seedCube({
      dedupLimits: { entryCap: 1, byteBudget: 64 * 1024 * 1024 },
    });
    const first = transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0]);
    expect(harness.dispatcher.dispatch("owner", first).status).toBe("applied");
    harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 2, [3, 0, 0], "transform2"),
    );
    const retry = harness.dispatcher.dispatch("owner", first);
    expect(retry.status).toBe("rejected");
    expect(retry.diagnostics[0]?.code).toBe("STALE_REVISION");
  });
});

describe("pipeline: overflow de histórico com decisão do host (ADR-004)", () => {
  it("overflow + cancel → CANCELLED sem efeito autoral", () => {
    const harness = createHarness({
      identifierQueues: replayFixture.host.identifierQueues,
      historyLimits: { byteBudget: 1, entryCap: 10_000 },
      confirmHistoryOverflow: () => "cancel",
    });
    const createResponse = harness.dispatcher.dispatch("owner", createRequest());
    const documentIdentifier = requireString(createResponse.output?.documentIdentifier);
    const cube = harness.dispatcher.dispatch("owner", cubeRequest(documentIdentifier));
    expect(cube.diagnostics[0]?.code).toBe("CANCELLED");
    expect(harness.dispatcher.readState().document?.revision).toBe(0);
    expect(harness.dispatcher.readState().document?.document.objects).toHaveLength(0);
  });

  it("overflow + applyWithoutUndo → applied sem entrada de Undo, com diagnóstico RESOURCE_LIMIT", () => {
    const harness = createHarness({
      identifierQueues: replayFixture.host.identifierQueues,
      historyLimits: { byteBudget: 1, entryCap: 10_000 },
      confirmHistoryOverflow: () => "applyWithoutUndo",
    });
    const createResponse = harness.dispatcher.dispatch("owner", createRequest());
    const documentIdentifier = requireString(createResponse.output?.documentIdentifier);
    const cube = harness.dispatcher.dispatch("owner", cubeRequest(documentIdentifier));
    expect(cube.status).toBe("applied");
    expect(cube.documentRevision).toBe(1);
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(0);
    expect(cube.diagnostics.some((diagnostic) => diagnostic.code === "RESOURCE_LIMIT")).toBe(true);
    expect(cube.historyEntryIdentifier).toBeUndefined();
  });
});

describe("pipeline: falha de subscriber não desfaz commit", () => {
  it("subscriber que lança não impede commit nem os demais subscribers", () => {
    const delivered: ChangeSet[] = [];
    const harness = createHarness({
      identifierQueues: replayFixture.host.identifierQueues,
      subscribers: [
        () => {
          throw new Error("falha");
        },
        (event) => delivered.push(event),
      ],
    });
    const createResponse = harness.dispatcher.dispatch("owner", createRequest());
    const documentIdentifier = requireString(createResponse.output?.documentIdentifier);
    const cube = harness.dispatcher.dispatch("owner", cubeRequest(documentIdentifier));
    expect(cube.status).toBe("applied");
    expect(harness.dispatcher.readState().document?.revision).toBe(1);
    expect(delivered.map((event) => event.requestIdentifier)).toEqual(["create", "cube"]);
    expect(harness.errors.some((diagnostic) => diagnostic.code === "INTERNAL_ERROR")).toBe(true);
  });
});

describe("gate de medição ADR-004: byte cost real das entradas produzidas pelo pipeline", () => {
  it("entradas de create cube e transform carregam byteCost canônico positivo e conferem com o patch", () => {
    const { harness, documentIdentifier, objectIdentifier } = seedCube();
    harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0]),
    );
    const undoStack = harness.dispatcher.readState().history.undoStack;
    expect(undoStack).toHaveLength(2);
    const addEntry = undoStack[0];
    const replaceEntry = undoStack[1];
    expect(addEntry?.patch.kind).toBe("addObjectWithGeometry");
    expect(replaceEntry?.patch.kind).toBe("replaceObjectTransform");
    expect(addEntry?.byteCost).toBe(canonicalByteLength(addEntry?.patch));
    expect(replaceEntry?.byteCost).toBe(canonicalByteLength(replaceEntry?.patch));
    expect(addEntry?.byteCost).toBeGreaterThan(0);
    expect(replaceEntry?.byteCost).toBeGreaterThan(0);
  });
});

describe("regressões do review independente (MIX-005-F01 / F02)", () => {
  it("F01: query handler que lança → INTERNAL_ERROR (não propaga exceção), sem mutação", () => {
    const throwingQuery: QueryHandler = () => {
      throw new Error("query handler falhou");
    };
    const { harness } = seedCube({
      registry: registryWith({
        "object.inspect": { availability: "available", undoPolicy: "none", handler: throwingQuery },
      }),
    });
    const revisionBefore = harness.dispatcher.readState().document?.revision;
    let response: CommandResponse | undefined;
    expect(() => {
      response = harness.dispatcher.dispatch("owner", {
        commandIdentifier: "object.inspect",
        schemaVersion: 1,
        requestIdentifier: "throwing-query",
        arguments: { objectIdentifier: "object-001" },
      });
    }).not.toThrow();
    expect(response?.status).toBe("rejected");
    expect(response?.diagnostics[0]?.code).toBe("INTERNAL_ERROR");
    expect(harness.dispatcher.readState().document?.revision).toBe(revisionBefore);
    expect(harness.errors.some((diagnostic) => diagnostic.code === "INTERNAL_ERROR")).toBe(true);
  });

  it("F02: dedup end-to-end — mesmo requestId com chave __proto__ extra → INVALID_INPUT, não o cache applied", () => {
    const { harness, documentIdentifier, objectIdentifier } = seedCube();
    const first = transformRequest(documentIdentifier, objectIdentifier, 1, [2, 0, 0], "dup");
    expect(harness.dispatcher.dispatch("owner", first).status).toBe("applied");
    // Clona o request e injeta chave própria "__proto__" nos arguments (payload divergente).
    const divergent = JSON.parse(JSON.stringify(first)) as { arguments: Record<string, unknown> };
    Object.defineProperty(divergent.arguments, "__proto__", {
      value: { injected: true },
      enumerable: true,
      configurable: true,
      writable: true,
    });
    const retry = harness.dispatcher.dispatch("owner", divergent);
    expect(retry.status).toBe("rejected");
    expect(retry.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(retry.output).toBeUndefined();
    // Estado autoral inalterado pelo payload divergente.
    expect(harness.dispatcher.readState().document?.revision).toBe(2);
  });
});
