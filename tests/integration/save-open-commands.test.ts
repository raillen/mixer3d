import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { crc32 } from "node:zlib";
import { zipSync } from "fflate/browser";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeProjectStorage } from "../../src/infrastructure/storage/node-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import { decodeMixer3d, encodeMixer3d } from "../../src/infrastructure/storage/mixer3d-codec.ts";
import { writeManifest } from "../../src/infrastructure/storage/mixer3d-manifest.ts";
import type { ProjectStorage } from "../../src/infrastructure/storage/project-storage.ts";
import { storageFailure } from "../../src/infrastructure/storage/storage-result.ts";
import { fixtureSnapshot } from "../contracts/contract-test-helpers.ts";
import { createStorageHarness, type StorageHarness } from "./storage-replay-harness.ts";
import {
  createFoundationStorageRegistry,
  createFoundationSelectionPreviewRegistry,
} from "../../src/application/commands/command-registry.ts";

/**
 * Suíte coesa de save/open como COMANDO (MIX-007 fase 2): positivos, negativos de
 * target/revision, dirty confirmation, stale during I/O, downloadInitiated ≠ confirmed,
 * IO failure preservando arquivo+documento, open do mesmo documento, arquivo hostil (F-15)
 * e permissões. Concentrada num arquivo porque compartilha os builders de request/arquivo
 * hostil e o seeding; separar duplicaria o crafting. F-13/F-14/F-15 em nível de comando.
 */
const hash = createNodeSha256();
const encoder = new TextEncoder();

function requireString(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error(`esperava string, recebeu ${JSON.stringify(value)}.`);
  }
  return value;
}

function createRequest(requestIdentifier = "create"): unknown {
  return {
    commandIdentifier: "project.create",
    schemaVersion: 1,
    requestIdentifier,
    arguments: { name: "Foundation cube", units: "meters" },
  };
}

function cubeRequest(documentIdentifier: string, requestIdentifier = "cube"): unknown {
  return {
    commandIdentifier: "object.createPrimitive",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision: 0,
    arguments: { name: "Cube", kind: "cube", dimensions: [1, 1, 1] },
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
    arguments: {
      objectIdentifier,
      transform: { translation: [2, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    },
  };
}

function saveRequest(
  documentIdentifier: string,
  expectedRevision: number,
  resourceIdentifier = "fixture-file",
  requestIdentifier = "save",
): unknown {
  return {
    commandIdentifier: "project.save",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: { resourceIdentifier },
  };
}

function openRequest(
  documentIdentifier: string | undefined,
  expectedRevision: number | undefined,
  resourceIdentifier = "fixture-file",
  requestIdentifier = "open",
): unknown {
  return {
    commandIdentifier: "project.open",
    schemaVersion: 1,
    requestIdentifier,
    ...(documentIdentifier !== undefined ? { documentIdentifier } : {}),
    ...(expectedRevision !== undefined ? { expectedRevision } : {}),
    arguments: { resourceIdentifier },
  };
}

interface Seeded {
  readonly documentIdentifier: string;
  readonly objectIdentifier: string;
}

function seedCube(harness: StorageHarness): Seeded {
  const create = harness.dispatcher.dispatch("owner", createRequest());
  const documentIdentifier = requireString(create.output?.documentIdentifier);
  const cube = harness.dispatcher.dispatch("owner", cubeRequest(documentIdentifier));
  return { documentIdentifier, objectIdentifier: requireString(cube.output?.objectIdentifier) };
}

/** Storage com hooks síncronos executados durante o I/O (simula corrida sem lock). */
function hookedStorage(base: ProjectStorage): {
  storage: ProjectStorage;
  hooks: { onRead: () => void; onWrite: () => void };
} {
  const hooks = { onRead: (): void => undefined, onWrite: (): void => undefined };
  const storage: ProjectStorage = {
    read: (resourceIdentifier) => {
      hooks.onRead();
      return base.read(resourceIdentifier);
    },
    write: (resourceIdentifier, bytes) => {
      hooks.onWrite();
      return base.write(resourceIdentifier, bytes);
    },
  };
  return { storage, hooks };
}

function cubeArchive(revision = 1): Uint8Array {
  const encoded = encodeMixer3d(fixtureSnapshot("cube", revision).document, revision, hash);
  if (!encoded.success) {
    throw new Error(`encode falhou: ${encoded.code}`);
  }
  return encoded.value.bytes;
}

function documentBytes(): Uint8Array {
  return encoder.encode(canonicalJson(fixtureSnapshot("cube", 1).document));
}

function manifestBytes(overrides: { sha256?: string; schemaVersion?: number } = {}): Uint8Array {
  const bytes = documentBytes();
  if (overrides.schemaVersion !== undefined && overrides.schemaVersion !== 1) {
    // Versão futura: checkManifestVersion rejeita antes da forma canônica.
    return encoder.encode(
      JSON.stringify({
        format: "mixer3d",
        schemaVersion: overrides.schemaVersion,
        documentIdentifier: "document-001",
        documentRevision: 1,
        entries: [{ path: "document.json", byteLength: bytes.length, sha256: hash.sha256(bytes) }],
      }),
    );
  }
  return encoder.encode(
    writeManifest({
      format: "mixer3d",
      schemaVersion: 1,
      documentIdentifier: "document-001",
      documentRevision: 1,
      entries: [
        {
          path: "document.json",
          byteLength: bytes.length,
          sha256: overrides.sha256 ?? hash.sha256(bytes),
        },
      ],
    }),
  );
}

/** Entrada ZIP local stored (sem central directory) para crafting de duplicata hostil. */
function rawStoredEntry(name: string, data: Uint8Array): Uint8Array {
  const nameBytes = encoder.encode(name);
  const header = new Uint8Array(30 + nameBytes.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint16(10, 0, true);
  view.setUint16(12, 0, true);
  view.setUint32(14, crc32(data), true);
  view.setUint32(18, data.length, true);
  view.setUint32(22, data.length, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);
  header.set(nameBytes, 30);
  const entry = new Uint8Array(header.length + data.length);
  entry.set(header, 0);
  entry.set(data, header.length);
  return entry;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

describe("project.save como comando: checkpoint sem mudar revision autoral", () => {
  it("save confirmado registra checkpoint/digest, dirty false, revision inalterada, evento saved sem avanço", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier } = seedCube(harness);
    const before = harness.dispatcher.readState();
    expect(before.documentDirty).toBe(true);
    expect(before.savedCheckpoint).toBeNull();
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(1);
    expect(response.output?.savedRevision).toBe(1);
    expect(response.output?.durability).toBe("confirmed");
    expect(typeof response.output?.contentDigest).toBe("string");
    const state = harness.dispatcher.readState();
    expect(state.document?.revision).toBe(1);
    expect(state.documentDirty).toBe(false);
    expect(state.savedCheckpoint?.revision).toBe(1);
    expect(state.savedCheckpoint?.digest).toBe(response.output?.contentDigest);
    expect(state.history.undoStack).toHaveLength(1);
    const savedEvents = harness.events.filter((event) => event.categories.includes("saved"));
    expect(savedEvents).toHaveLength(1);
    expect(savedEvents[0]?.previousRevision).toBe(savedEvents[0]?.documentRevision);
    expect(harness.errors).toEqual([]);
    // bytes realmente armazenados no adapter (memory confirma).
    const stored = await harness.storage.read("fixture-file");
    expect(stored.success).toBe(true);
  });

  it("save não cria entrada de history nem incrementa revision; novo save após edição marca dirty de novo", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    await harness.dispatcher.dispatchAsync("owner", saveRequest(documentIdentifier, 1));
    expect(harness.dispatcher.readState().documentDirty).toBe(false);
    harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1, "edit"),
    );
    const state = harness.dispatcher.readState();
    expect(state.document?.revision).toBe(2);
    expect(state.documentDirty).toBe(true);
    expect(state.history.undoStack).toHaveLength(2);
    expect(state.savedCheckpoint?.revision).toBe(1);
  });

  it("target/revision: stale → STALE_REVISION, wrong target → CONFLICT, ausente → INVALID_INPUT", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier } = seedCube(harness);
    const stale = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 0, "fixture-file", "save-stale"),
    );
    expect(stale.status).toBe("rejected");
    expect(stale.diagnostics[0]?.code).toBe("STALE_REVISION");
    const wrong = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest("other-document", 1, "fixture-file", "save-wrong"),
    );
    expect(wrong.diagnostics[0]?.code).toBe("CONFLICT");
    const missing = await harness.dispatcher.dispatchAsync("owner", {
      commandIdentifier: "project.save",
      schemaVersion: 1,
      requestIdentifier: "save-missing",
      arguments: { resourceIdentifier: "fixture-file" },
    });
    expect(missing.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(harness.dispatcher.readState().savedCheckpoint).toBeNull();
  });

  it("cliente sem capability → PERMISSION_DENIED com documentRevision null", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier } = seedCube(harness);
    const denied = await harness.dispatcher.dispatchAsync(
      "readOnly",
      saveRequest(documentIdentifier, 1, "fixture-file", "save-denied"),
    );
    expect(denied.status).toBe("rejected");
    expect(denied.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(denied.documentRevision).toBeNull();
  });

  it("F-14: IO failure no write preserva arquivo anterior, documento e dirty; sem checkpoint", async () => {
    const memory = createMemoryProjectStorage();
    await memory.write("fixture-file", cubeArchive(1));
    const failing: ProjectStorage = {
      read: (resourceIdentifier) => memory.read(resourceIdentifier),
      write: () => Promise.resolve(storageFailure("IO_ERROR", "", "falha de IO simulada.")),
    };
    const harness = createStorageHarness({ storage: failing });
    const { documentIdentifier } = seedCube(harness);
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("IO_ERROR");
    const state = harness.dispatcher.readState();
    expect(state.documentDirty).toBe(true);
    expect(state.savedCheckpoint).toBeNull();
    expect(state.document?.revision).toBe(1);
    // arquivo anterior intacto: digest canônico + manifest do arquivo armazenado vs o
    // original (contrato storage-and-security: bytes ZIP variam por timestamp DOS;
    // decode valida manifest/checksum e nunca re-encoda na assertion).
    const stored = await memory.read("fixture-file");
    expect(stored.success).toBe(true);
    if (stored.success) {
      const decoded = decodeMixer3d(stored.value, hash);
      expect(decoded.success).toBe(true);
      if (decoded.success) {
        const originalDocument = fixtureSnapshot("cube", 1).document;
        expect(decoded.value.digest).toBe(
          hash.sha256(encoder.encode(canonicalJson(originalDocument))),
        );
        expect(decoded.value.revision).toBe(1);
        expect(canonicalJson(decoded.value.document)).toBe(canonicalJson(originalDocument));
      }
    }
    expect(harness.events.filter((event) => event.categories.includes("saved"))).toHaveLength(0);
  });

  it("F-14: documento muda durante o I/O de save → marca revision salva, dirty permanece", async () => {
    const { storage, hooks } = hookedStorage(createMemoryProjectStorage());
    const harness = createStorageHarness({ storage });
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    hooks.onWrite = () => {
      harness.dispatcher.dispatch(
        "owner",
        transformRequest(documentIdentifier, objectIdentifier, 1, "during-io"),
      );
    };
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("applied");
    expect(response.output?.savedRevision).toBe(1);
    expect(response.documentRevision).toBe(2);
    const state = harness.dispatcher.readState();
    expect(state.document?.revision).toBe(2);
    expect(state.documentDirty).toBe(true);
    expect(state.savedCheckpoint?.revision).toBe(1);
  });

  it("F-14: documento substituído durante o I/O de save → CONFLICT, checkpoint não registrado", async () => {
    const { storage, hooks } = hookedStorage(createMemoryProjectStorage());
    const harness = createStorageHarness({ storage, confirmDirtyReplacement: () => true });
    const { documentIdentifier } = seedCube(harness);
    hooks.onWrite = () => {
      harness.dispatcher.dispatch("owner", createRequest("create-during-io"));
    };
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("CONFLICT");
    expect(harness.dispatcher.readState().savedCheckpoint).toBeNull();
  });

  it("downloadInitiated ≠ confirmed: não registra checkpoint, não limpa dirty, sem evento saved", async () => {
    const memory = createMemoryProjectStorage();
    const download: ProjectStorage = {
      read: (resourceIdentifier) => memory.read(resourceIdentifier),
      write: () => Promise.resolve({ success: true, durability: "downloadInitiated" }),
    };
    const harness = createStorageHarness({ storage: download });
    const { documentIdentifier } = seedCube(harness);
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("applied");
    expect(response.output?.durability).toBe("downloadInitiated");
    expect(response.output?.savedRevision).toBe(1);
    const state = harness.dispatcher.readState();
    expect(state.documentDirty).toBe(true);
    expect(state.savedCheckpoint).toBeNull();
    expect(harness.events.filter((event) => event.categories.includes("saved"))).toHaveLength(0);
  });
});

describe("project.open como comando: staging strict, troca após decisão sobre dirty", () => {
  it("F-13: open do mesmo documento mantém ID/revision salva, nova session, history vazio, dirty false", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier } = seedCube(harness);
    await harness.dispatcher.dispatchAsync("owner", saveRequest(documentIdentifier, 1));
    const beforeSession = harness.dispatcher.readState().session.sessionIdentifier;
    const beforeGeneration = harness.dispatcher.readState().generation;
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(1);
    expect(response.output?.documentIdentifier).toBe(documentIdentifier);
    expect(response.output?.dirty).toBe(false);
    const state = harness.dispatcher.readState();
    expect(state.document?.document.identifier).toBe(documentIdentifier);
    expect(state.document?.revision).toBe(1);
    expect(state.documentDirty).toBe(false);
    expect(state.session.sessionIdentifier).not.toBe(beforeSession);
    expect(state.generation).not.toBe(beforeGeneration);
    expect(state.history.undoStack).toHaveLength(0);
    expect(state.history.redoStack).toHaveLength(0);
    expect(state.previews.size).toBe(0);
    expect(state.savedCheckpoint?.revision).toBe(1);
    expect(
      harness.events.filter((event) => event.categories.includes("documentOpened")),
    ).toHaveLength(2);
  });

  it("open sem documento anterior carrega revision salva e estabelece checkpoint", async () => {
    const harness = createStorageHarness();
    await harness.storage.write("fixture-file", cubeArchive(7));
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(undefined, undefined),
    );
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(7);
    expect(response.output?.documentIdentifier).toBe("document-001");
    const state = harness.dispatcher.readState();
    expect(state.document?.revision).toBe(7);
    expect(state.documentDirty).toBe(false);
    expect(state.savedCheckpoint?.revision).toBe(7);
    expect(state.history.undoStack).toHaveLength(0);
  });

  it("F-14: dirty sem confirmação do host → CANCELLED preserva documento/history/seleção/arquivo", async () => {
    const harness = createStorageHarness({ confirmDirtyReplacement: () => false });
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    harness.dispatcher.dispatch("owner", {
      commandIdentifier: "selection.set",
      schemaVersion: 1,
      requestIdentifier: "select",
      documentIdentifier,
      arguments: {
        objectIdentifiers: [objectIdentifier],
        activeObjectIdentifier: objectIdentifier,
      },
    });
    await harness.storage.write("fixture-file", cubeArchive(1));
    const before = harness.dispatcher.readState();
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("CANCELLED");
    const after = harness.dispatcher.readState();
    expect(after.document?.revision).toBe(before.document?.revision);
    expect(after.document?.document.identifier).toBe(documentIdentifier);
    expect(after.documentDirty).toBe(true);
    expect(after.history.undoStack).toHaveLength(before.history.undoStack.length);
    expect(after.session.orderedSelection).toEqual([objectIdentifier]);
    expect(after.session.sessionIdentifier).toBe(before.session.sessionIdentifier);
    expect(after.generation).toBe(before.generation);
  });

  it("dirty com confirmação explícita do host → troca, nova session, history reset", async () => {
    const harness = createStorageHarness({ confirmDirtyReplacement: () => true });
    const { documentIdentifier } = seedCube(harness);
    await harness.storage.write("fixture-file", cubeArchive(3));
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(3);
    const state = harness.dispatcher.readState();
    expect(state.documentDirty).toBe(false);
    expect(state.history.undoStack).toHaveLength(0);
    expect(state.savedCheckpoint?.revision).toBe(3);
  });

  it("F-14: documento muda durante o I/O de open → CONFLICT sem troca; documento/history preservados", async () => {
    const { storage, hooks } = hookedStorage(createMemoryProjectStorage());
    const harness = createStorageHarness({ storage });
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    await storage.write("fixture-file", cubeArchive(1));
    hooks.onRead = () => {
      harness.dispatcher.dispatch(
        "owner",
        transformRequest(documentIdentifier, objectIdentifier, 1, "during-open-io"),
      );
    };
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("CONFLICT");
    const state = harness.dispatcher.readState();
    expect(state.document?.revision).toBe(2);
    expect(state.document?.document.identifier).toBe(documentIdentifier);
    expect(state.history.undoStack).toHaveLength(2);
    expect(state.savedCheckpoint).toBeNull();
  });

  it("F-14: IO failure no read preserva documento/history/seleção anteriores", async () => {
    const failing: ProjectStorage = {
      read: () => Promise.resolve(storageFailure("IO_ERROR", "", "falha de leitura simulada.")),
      write: () => Promise.resolve({ success: true, durability: "volatile" }),
    };
    const harness = createStorageHarness({ storage: failing });
    const { documentIdentifier } = seedCube(harness);
    const before = harness.dispatcher.readState();
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("IO_ERROR");
    const after = harness.dispatcher.readState();
    expect(after.document?.revision).toBe(before.document?.revision);
    expect(after.document?.document.identifier).toBe(documentIdentifier);
    expect(after.history.undoStack).toHaveLength(before.history.undoStack.length);
    expect(after.generation).toBe(before.generation);
    expect(after.documentDirty).toBe(true);
  });

  it("recurso sem grant (Node) → PERMISSION_DENIED com documentRevision null", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "mixer3d-open-perm-"));
    try {
      const storage = createNodeProjectStorage({ rootDirectory: root, grants: new Map() });
      const harness = createStorageHarness({ storage });
      const { documentIdentifier } = seedCube(harness);
      const response = await harness.dispatcher.dispatchAsync(
        "owner",
        openRequest(documentIdentifier, 1, "ungranted"),
      );
      expect(response.status).toBe("rejected");
      expect(response.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
      expect(response.documentRevision).toBeNull();
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });

  it("open com expectedRevision obsoleta do documento ativo → STALE_REVISION (origem capturada)", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    harness.dispatcher.dispatch(
      "owner",
      transformRequest(documentIdentifier, objectIdentifier, 1, "advance"),
    );
    await harness.storage.write("fixture-file", cubeArchive(1));
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1, "fixture-file", "open-stale"),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("STALE_REVISION");
    expect(harness.dispatcher.readState().document?.revision).toBe(2);
  });
});

describe("F-15: arquivo hostil rejeitado como comando, estado anterior intacto", () => {
  async function expectHostileRejected(hostile: Uint8Array, expectedCode: string): Promise<void> {
    const harness = createStorageHarness();
    const { documentIdentifier } = seedCube(harness);
    const before = harness.dispatcher.readState();
    await harness.storage.write("fixture-file", hostile);
    const response = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1, "fixture-file", "open-hostile"),
    );
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe(expectedCode);
    const after = harness.dispatcher.readState();
    expect(after.document?.document.identifier).toBe(documentIdentifier);
    expect(after.document?.revision).toBe(before.document?.revision);
    expect(after.history.undoStack).toHaveLength(before.history.undoStack.length);
    expect(after.generation).toBe(before.generation);
    expect(after.documentDirty).toBe(true);
    expect(after.savedCheckpoint).toBeNull();
  }

  it("checksum incorreto → INVALID_DOCUMENT", async () => {
    const hostile = zipSync({
      "manifest.json": manifestBytes({ sha256: "0".repeat(64) }),
      "document.json": documentBytes(),
    });
    await expectHostileRejected(hostile, "INVALID_DOCUMENT");
  });

  it("schema futuro → UNSUPPORTED_SCHEMA_VERSION", async () => {
    const hostile = zipSync({
      "manifest.json": manifestBytes({ schemaVersion: 2 }),
      "document.json": documentBytes(),
    });
    await expectHostileRejected(hostile, "UNSUPPORTED_SCHEMA_VERSION");
  });

  it("entrada extra/traversal → INVALID_DOCUMENT", async () => {
    const hostile = zipSync({
      "manifest.json": manifestBytes(),
      "document.json": documentBytes(),
      "../evil.json": encoder.encode("{}"),
    });
    await expectHostileRejected(hostile, "INVALID_DOCUMENT");
  });

  it("entrada duplicada → INVALID_DOCUMENT", async () => {
    const manifest = manifestBytes();
    const document = documentBytes();
    const hostile = concatBytes([
      rawStoredEntry("manifest.json", manifest),
      rawStoredEntry("document.json", document),
      rawStoredEntry("document.json", document),
    ]);
    await expectHostileRejected(hostile, "INVALID_DOCUMENT");
  });

  it("archive truncado mid-content → INVALID_DOCUMENT", async () => {
    const hostile = cubeArchive(1).slice(0, 30);
    await expectHostileRejected(hostile, "INVALID_DOCUMENT");
  });

  it("zip bomb acima do cap de document.json → RESOURCE_LIMIT", async () => {
    const bomb = zipSync({
      "manifest.json": manifestBytes(),
      "document.json": new Uint8Array(17 * 1024 * 1024),
    });
    await expectHostileRejected(bomb, "RESOURCE_LIMIT");
  });
});

describe("save/open com Node adapter real (same-filesystem replace atômico)", () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "mixer3d-cmd-node-"));
  });

  afterEach(async () => {
    await fs.chmod(root, 0o700).catch(() => undefined);
    await fs.rm(root, { recursive: true, force: true });
  });

  it("save→open roundtrip real: digest/revision preservados, nova session, history vazio", async () => {
    const storage = createNodeProjectStorage({
      rootDirectory: root,
      grants: new Map([["fixture-file", "project.mixer3d"]]),
    });
    const harness = createStorageHarness({ storage });
    const { documentIdentifier } = seedCube(harness);
    const save = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1),
    );
    expect(save.status).toBe("applied");
    expect(save.output?.durability).toBe("confirmed");
    expect(await fs.readdir(root)).toEqual(["project.mixer3d"]);
    const open = await harness.dispatcher.dispatchAsync(
      "owner",
      openRequest(documentIdentifier, 1),
    );
    expect(open.status).toBe("applied");
    expect(open.documentRevision).toBe(1);
    expect(open.output?.documentIdentifier).toBe(documentIdentifier);
    const state = harness.dispatcher.readState();
    expect(state.documentDirty).toBe(false);
    expect(state.history.undoStack).toHaveLength(0);
    expect(state.savedCheckpoint?.digest).toBe(save.output?.contentDigest);
  });

  it("F-14: IO failure no write preserva o arquivo anterior e o documento dirty", async () => {
    const storage = createNodeProjectStorage({
      rootDirectory: root,
      grants: new Map([["fixture-file", "project.mixer3d"]]),
    });
    const harness = createStorageHarness({ storage });
    const { documentIdentifier } = seedCube(harness);
    // arquivo anterior gravado direto pelo port (documento permanece dirty, sem checkpoint).
    const original = cubeArchive(1);
    await storage.write("fixture-file", original);
    expect(harness.dispatcher.readState().documentDirty).toBe(true);
    await fs.chmod(root, 0o500);
    const failed = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1, "fixture-file", "save-fail"),
    );
    expect(failed.status).toBe("rejected");
    expect(failed.diagnostics[0]?.code).toBe("IO_ERROR");
    await fs.chmod(root, 0o700);
    const preserved = await fs.readFile(path.join(root, "project.mixer3d"));
    expect(preserved.equals(Buffer.from(original))).toBe(true);
    expect(await fs.readdir(root)).toEqual(["project.mixer3d"]);
    const state = harness.dispatcher.readState();
    expect(state.documentDirty).toBe(true);
    expect(state.document?.revision).toBe(1);
    expect(state.savedCheckpoint).toBeNull();
  });
});

describe("registry MIX-007 e entrada assíncrona", () => {
  it("discovery anuncia save/open: 22 handlers disponíveis, requiresAsyncDispatch, undoPolicy none", () => {
    const registry = createFoundationStorageRegistry(createMemoryProjectStorage(), hash);
    const available = registry.listAvailable();
    expect(available).toHaveLength(22);
    const identifiers = available.map((entry) => entry.descriptor.identifier);
    expect(identifiers).toContain("project.save");
    expect(identifiers).toContain("project.open");
    for (const identifier of ["project.save", "project.open"]) {
      const entry = registry.resolve(identifier);
      expect(entry?.binding.availability).toBe("available");
      expect(entry?.binding.handler).not.toBeNull();
      expect(entry?.binding.requiresAsyncDispatch).toBe(true);
      expect(entry?.binding.undoPolicy).toBe("none");
    }
  });

  it("composição MIX-006 preservada: save/open planned, 20 disponíveis", () => {
    const registry = createFoundationSelectionPreviewRegistry();
    expect(registry.listAvailable()).toHaveLength(20);
    for (const identifier of ["project.save", "project.open"]) {
      expect(registry.resolve(identifier)?.binding.availability).toBe("planned");
      expect(registry.resolve(identifier)?.binding.handler).toBeNull();
    }
  });

  it("entrada síncrona rejeita save/open sem executar o handler (sem I/O vazado)", () => {
    let writeCalled = false;
    const storage: ProjectStorage = {
      read: () => Promise.resolve(storageFailure("IO_ERROR", "", "não esperado")),
      write: () => {
        writeCalled = true;
        return Promise.resolve({ success: true, durability: "volatile" });
      },
    };
    const harness = createStorageHarness({ storage });
    const { documentIdentifier } = seedCube(harness);
    const response = harness.dispatcher.dispatch("owner", saveRequest(documentIdentifier, 1));
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("INTERNAL_ERROR");
    expect(writeCalled).toBe(false);
    expect(harness.dispatcher.readState().savedCheckpoint).toBeNull();
  });
});

/**
 * Regressões P2-F01 (dirty CONTENT-based, não revision): undo/redo e change-then-revert
 * voltam ao conteúdo salvo numa revision DIFERENTE → dirty deve ser false. Contrato:
 * document-and-mathematics.md:20 + foundation-semantics.md:6. Verificado via dispatch real
 * + readState + project.getSummary (propagação ao host/UI).
 */
function transformTo(
  documentIdentifier: string,
  objectIdentifier: string,
  expectedRevision: number,
  translation: readonly number[],
  requestIdentifier: string,
): unknown {
  return {
    commandIdentifier: "object.transform",
    schemaVersion: 1,
    requestIdentifier,
    documentIdentifier,
    expectedRevision,
    arguments: {
      objectIdentifier,
      transform: { translation, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    },
  };
}

function historyCommand(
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

function summaryRequest(requestIdentifier: string): unknown {
  return {
    commandIdentifier: "project.getSummary",
    schemaVersion: 1,
    requestIdentifier,
    arguments: {},
  };
}

describe("P2-F01: dirty segue o conteúdo vs checkpoint, não a revision", () => {
  it("A1/A6: create→cube→save→transform→undo de volta ao conteúdo salvo → dirty false + getSummary false", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    await harness.dispatcher.dispatchAsync("owner", saveRequest(documentIdentifier, 1));
    expect(harness.dispatcher.readState().documentDirty).toBe(false);
    harness.dispatcher.dispatch(
      "owner",
      transformTo(documentIdentifier, objectIdentifier, 1, [2, 0, 0], "away"),
    );
    expect(harness.dispatcher.readState().documentDirty).toBe(true);
    const undo = harness.dispatcher.dispatch(
      "owner",
      historyCommand("history.undo", documentIdentifier, 2, "undo-back"),
    );
    expect(undo.status).toBe("applied");
    expect(undo.documentRevision).toBe(3);
    const state = harness.dispatcher.readState();
    // conteúdo byte-idêntico ao checkpoint salvo, mas revision 3 ≠ 1.
    expect(state.document?.revision).toBe(3);
    expect(state.savedCheckpoint?.revision).toBe(1);
    expect(state.documentDirty).toBe(false);
    // Prova de identidade de conteúdo (equivalente ao probe A do reviewer): canonical igual
    // ao golden salvo E sha256 dos bytes reais igual ao digest do checkpoint — dirty false.
    const document = state.document;
    expect(document).not.toBeNull();
    if (document !== null) {
      const currentCanonical = canonicalJson(document.document);
      expect(currentCanonical).toBe(canonicalJson(fixtureSnapshot("cube", 1).document));
      expect(hash.sha256(encoder.encode(currentCanonical))).toBe(state.savedCheckpoint?.digest);
    }
    const summary = harness.dispatcher.dispatch("owner", summaryRequest("summary-clean"));
    expect(summary.status).toBe("ok");
    expect(summary.output?.dirty).toBe(false);
  });

  it("A2: transform-away-and-transform-back ao TRS salvo → dirty false", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    await harness.dispatcher.dispatchAsync("owner", saveRequest(documentIdentifier, 1));
    harness.dispatcher.dispatch(
      "owner",
      transformTo(documentIdentifier, objectIdentifier, 1, [2, 0, 0], "away"),
    );
    expect(harness.dispatcher.readState().documentDirty).toBe(true);
    const back = harness.dispatcher.dispatch(
      "owner",
      transformTo(documentIdentifier, objectIdentifier, 2, [0, 0, 0], "back"),
    );
    expect(back.status).toBe("applied");
    expect(back.documentRevision).toBe(3);
    expect(harness.dispatcher.readState().documentDirty).toBe(false);
  });

  it("A3: open→transform→undo de volta ao conteúdo carregado → dirty false", async () => {
    const harness = createStorageHarness();
    await harness.storage.write("fixture-file", cubeArchive(1));
    const open = await harness.dispatcher.dispatchAsync("owner", openRequest(undefined, undefined));
    expect(open.status).toBe("applied");
    expect(harness.dispatcher.readState().documentDirty).toBe(false);
    const documentIdentifier = requireString(open.output?.documentIdentifier);
    const objectIdentifier = requireString(
      harness.dispatcher.readState().document?.document.objects[0]?.identifier,
    );
    harness.dispatcher.dispatch(
      "owner",
      transformTo(documentIdentifier, objectIdentifier, 1, [2, 0, 0], "away"),
    );
    expect(harness.dispatcher.readState().documentDirty).toBe(true);
    harness.dispatcher.dispatch(
      "owner",
      historyCommand("history.undo", documentIdentifier, 2, "undo-back"),
    );
    const state = harness.dispatcher.readState();
    expect(state.document?.revision).toBe(3);
    expect(state.documentDirty).toBe(false);
  });

  it("A4: transform+undo durante o I/O de save (conteúdo líquido igual ao snapshot) → dirty false", async () => {
    const { storage, hooks } = hookedStorage(createMemoryProjectStorage());
    const harness = createStorageHarness({ storage });
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    hooks.onWrite = () => {
      harness.dispatcher.dispatch(
        "owner",
        transformTo(documentIdentifier, objectIdentifier, 1, [2, 0, 0], "during-io-away"),
      );
      harness.dispatcher.dispatch(
        "owner",
        historyCommand("history.undo", documentIdentifier, 2, "during-io-back"),
      );
    };
    const save = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1),
    );
    expect(save.status).toBe("applied");
    expect(save.output?.savedRevision).toBe(1);
    const state = harness.dispatcher.readState();
    expect(state.document?.revision).toBe(3);
    expect(state.savedCheckpoint?.revision).toBe(1);
    expect(state.documentDirty).toBe(false);
  });

  it("A5: redo após undo-back ao conteúdo salvo → dirty true de novo", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    await harness.dispatcher.dispatchAsync("owner", saveRequest(documentIdentifier, 1));
    harness.dispatcher.dispatch(
      "owner",
      transformTo(documentIdentifier, objectIdentifier, 1, [2, 0, 0], "away"),
    );
    harness.dispatcher.dispatch(
      "owner",
      historyCommand("history.undo", documentIdentifier, 2, "undo-back"),
    );
    expect(harness.dispatcher.readState().documentDirty).toBe(false);
    const redo = harness.dispatcher.dispatch(
      "owner",
      historyCommand("history.redo", documentIdentifier, 3, "redo-away"),
    );
    expect(redo.status).toBe("applied");
    expect(redo.documentRevision).toBe(4);
    const state = harness.dispatcher.readState();
    expect(state.documentDirty).toBe(true);
    const summary = harness.dispatcher.dispatch("owner", summaryRequest("summary-dirty"));
    expect(summary.output?.dirty).toBe(true);
  });

  it("save com conteúdo já igual ao checkpoint mantém dirty false; edição posterior marca true", async () => {
    const harness = createStorageHarness();
    const { documentIdentifier, objectIdentifier } = seedCube(harness);
    await harness.dispatcher.dispatchAsync("owner", saveRequest(documentIdentifier, 1));
    // re-save do mesmo conteúdo (revision igual) → dirty false.
    const again = await harness.dispatcher.dispatchAsync(
      "owner",
      saveRequest(documentIdentifier, 1, "fixture-file", "save-again"),
    );
    expect(again.status).toBe("applied");
    expect(harness.dispatcher.readState().documentDirty).toBe(false);
    harness.dispatcher.dispatch(
      "owner",
      transformTo(documentIdentifier, objectIdentifier, 1, [5, 0, 0], "edit"),
    );
    expect(harness.dispatcher.readState().documentDirty).toBe(true);
  });
});
