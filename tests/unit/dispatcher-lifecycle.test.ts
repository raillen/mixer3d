import { describe, expect, it } from "vitest";
import {
  createCommandRegistry,
  type CommandRegistry,
} from "../../src/application/commands/command-registry.ts";
import { createProject } from "../../src/application/commands/handlers/create-project.ts";
import type {
  MutationHandler,
  MutationOutcome,
} from "../../src/application/commands/handlers/mutation-handler.ts";
import {
  createCommandDispatcher,
  type CommandDispatcher,
} from "../../src/application/transactions/command-dispatcher.ts";
import type { ChangeSet } from "../../src/application/events/change-set.ts";
import { findDescriptor, fixtureSnapshot } from "../contracts/contract-test-helpers.ts";
import { makeIdentifierGenerator } from "../integration/dispatcher-harness.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";

/**
 * Testes unitários da extensão de lifecycle do dispatcher (MIX-007 fase 2): mapeamento
 * outcome→WriterState isolado do I/O real. Handlers stub propõem outcomes lifecycle/
 * checkpoint crafted; o dispatcher é o único escritor. create permanece revision 0/dirty
 * true/sem checkpoint (MIX-005 byte-idêntico); open carrega revision salva/dirty/checkpoint;
 * save registra checkpoint sem substituir documento nem incrementar revision.
 */
const OWNER_CAPABILITIES = [
  "project.create",
  "project.save",
  "project.open",
  "document.read",
  "document.write",
  "filesystem.readGranted",
  "filesystem.writeGranted",
  "session.control",
];

const hash = createNodeSha256();

function stubRegistry(saveOutcome: MutationOutcome, openOutcome: MutationOutcome): CommandRegistry {
  const registry = createCommandRegistry();
  const saveHandler: MutationHandler = () => saveOutcome;
  const openHandler: MutationHandler = () => openOutcome;
  const bindings = [
    ["project.create", createProject],
    ["project.save", saveHandler],
    ["project.open", openHandler],
  ] as const;
  for (const [identifier, handler] of bindings) {
    const result = registry.register(findDescriptor(identifier), {
      availability: "available",
      undoPolicy: "none",
      handler,
    });
    expect(result.success).toBe(true);
  }
  return registry;
}

function makeDispatcher(registry: CommandRegistry): {
  dispatcher: CommandDispatcher;
  events: ChangeSet[];
} {
  const events: ChangeSet[] = [];
  const dispatcher = createCommandDispatcher({
    registry,
    clients: new Map([["owner", OWNER_CAPABILITIES]]),
    createIdentifier: makeIdentifierGenerator({ document: ["document-001"] }),
    reportError: () => undefined,
    subscribers: [(event) => events.push(event)],
    // open substitui documento dirty do create; host confirma explicitamente no teste.
    confirmDirtyReplacement: () => true,
    // P2-F01: dirty content-based exige o hash injetado quando há checkpoint.
    hash,
  });
  return { dispatcher, events };
}

function createRequest(): unknown {
  return {
    commandIdentifier: "project.create",
    schemaVersion: 1,
    requestIdentifier: "create",
    arguments: { name: "Foundation cube", units: "meters" },
  };
}

function saveRequest(expectedRevision: number): unknown {
  return {
    commandIdentifier: "project.save",
    schemaVersion: 1,
    requestIdentifier: "save",
    documentIdentifier: "document-001",
    expectedRevision,
    arguments: { resourceIdentifier: "fixture-file" },
  };
}

function openRequest(): unknown {
  return {
    commandIdentifier: "project.open",
    schemaVersion: 1,
    requestIdentifier: "open",
    documentIdentifier: "document-001",
    expectedRevision: 0,
    arguments: { resourceIdentifier: "fixture-file" },
  };
}

const cubeDocument = fixtureSnapshot("cube", 1).document;
const digestA = "a".repeat(64);
const digestB = "b".repeat(64);
// Digest real do documento vazio criado por createRequest (identifier document-001,
// name "Foundation cube", units meters) — igual ao fixture "empty"; usado para o
// checkpoint confirmed casar com o conteúdo corrente e dirty=false (P2-F01).
const emptyDigest = hash.sha256(
  new TextEncoder().encode(canonicalJson(fixtureSnapshot("empty", 0).document)),
);

function checkpointOutcome(
  savedRevision: number,
  durability: "confirmed" | "downloadInitiated",
  digest: string = digestA,
): MutationOutcome {
  return {
    success: true,
    kind: "checkpoint",
    savedRevision,
    contentDigest: digest,
    durability,
    output: { savedRevision, contentDigest: digest, durability },
    diagnostics: [],
  };
}

function openOutcome(savedRevision: number): MutationOutcome {
  return {
    success: true,
    kind: "lifecycle",
    document: cubeDocument,
    savedRevision,
    dirty: false,
    checkpointDigest: digestB,
    output: {
      documentIdentifier: cubeDocument.identifier,
      name: cubeDocument.name,
      units: cubeDocument.units,
      objectCount: cubeDocument.objects.length,
      geometryCount: cubeDocument.geometries.length,
      dirty: false,
    },
    diagnostics: [],
  };
}

describe("extensão lifecycle: create preservado (MIX-005)", () => {
  it("create → revision 0, dirty true, savedCheckpoint null, evento documentOpened 0/0", () => {
    const { dispatcher, events } = makeDispatcher(
      stubRegistry(checkpointOutcome(0, "confirmed"), openOutcome(5)),
    );
    const response = dispatcher.dispatch("owner", createRequest());
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(0);
    const state = dispatcher.readState();
    expect(state.document?.revision).toBe(0);
    expect(state.documentDirty).toBe(true);
    expect(state.savedCheckpoint).toBeNull();
    expect(state.generation).toBe(1);
    expect(events[0]?.categories).toEqual(["documentOpened"]);
    expect(events[0]?.previousRevision).toBe(0);
    expect(events[0]?.documentRevision).toBe(0);
  });
});

describe("extensão lifecycle: open carrega revision salva/dirty/checkpoint", () => {
  it("open outcome com savedRevision/dirty/checkpointDigest → WriterState mapeado, nova geração/session, history reset", () => {
    const { dispatcher, events } = makeDispatcher(
      stubRegistry(checkpointOutcome(0, "confirmed"), openOutcome(5)),
    );
    dispatcher.dispatch("owner", createRequest());
    const beforeSession = dispatcher.readState().session.sessionIdentifier;
    const response = dispatcher.dispatch("owner", openRequest());
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(5);
    const state = dispatcher.readState();
    expect(state.document?.revision).toBe(5);
    expect(state.document?.document.identifier).toBe("document-001");
    expect(state.documentDirty).toBe(false);
    expect(state.savedCheckpoint).toEqual({
      documentIdentifier: "document-001",
      revision: 5,
      digest: digestB,
    });
    expect(state.generation).toBe(2);
    expect(state.session.sessionIdentifier).not.toBe(beforeSession);
    expect(state.history.undoStack).toHaveLength(0);
    expect(state.previews.size).toBe(0);
    const opened = events.filter((event) => event.categories.includes("documentOpened"));
    expect(opened).toHaveLength(2);
    expect(opened[1]?.previousRevision).toBe(5);
    expect(opened[1]?.documentRevision).toBe(5);
  });
});

describe("extensão checkpoint: save registra sem substituir documento", () => {
  it("checkpoint confirmed → savedCheckpoint registrado, dirty false, revision inalterada, evento saved sem avanço", () => {
    const { dispatcher, events } = makeDispatcher(
      stubRegistry(checkpointOutcome(0, "confirmed", emptyDigest), openOutcome(5)),
    );
    dispatcher.dispatch("owner", createRequest());
    const response = dispatcher.dispatch("owner", saveRequest(0));
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(0);
    const state = dispatcher.readState();
    expect(state.document?.revision).toBe(0);
    expect(state.documentDirty).toBe(false);
    expect(state.savedCheckpoint).toEqual({
      documentIdentifier: "document-001",
      revision: 0,
      digest: emptyDigest,
    });
    expect(state.generation).toBe(1);
    expect(state.history.undoStack).toHaveLength(0);
    const saved = events.filter((event) => event.categories.includes("saved"));
    expect(saved).toHaveLength(1);
    expect(saved[0]?.previousRevision).toBe(saved[0]?.documentRevision);
    expect(saved[0]?.documentRevision).toBe(0);
  });

  it("checkpoint downloadInitiated → sem checkpoint, dirty inalterado (true), sem evento saved", () => {
    const { dispatcher, events } = makeDispatcher(
      stubRegistry(checkpointOutcome(0, "downloadInitiated"), openOutcome(5)),
    );
    dispatcher.dispatch("owner", createRequest());
    const response = dispatcher.dispatch("owner", saveRequest(0));
    expect(response.status).toBe("applied");
    expect(response.output?.durability).toBe("downloadInitiated");
    const state = dispatcher.readState();
    expect(state.documentDirty).toBe(true);
    expect(state.savedCheckpoint).toBeNull();
    expect(events.filter((event) => event.categories.includes("saved"))).toHaveLength(0);
  });

  it("output de checkpoint inválido → INTERNAL_ERROR antes do commit, sem checkpoint/evento", () => {
    const invalid: MutationOutcome = {
      success: true,
      kind: "checkpoint",
      savedRevision: 0,
      contentDigest: digestA,
      durability: "confirmed",
      output: {},
      diagnostics: [],
    };
    const { dispatcher, events } = makeDispatcher(stubRegistry(invalid, openOutcome(5)));
    dispatcher.dispatch("owner", createRequest());
    const response = dispatcher.dispatch("owner", saveRequest(0));
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("INTERNAL_ERROR");
    expect(dispatcher.readState().savedCheckpoint).toBeNull();
    expect(events.filter((event) => event.categories.includes("saved"))).toHaveLength(0);
  });
});
