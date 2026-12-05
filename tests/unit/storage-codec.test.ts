import { describe, expect, it } from "vitest";
import { zipSync } from "fflate/browser";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import type { DocumentData } from "../../src/engine/document/document-data.ts";
import { decodeMixer3d, encodeMixer3d } from "../../src/infrastructure/storage/mixer3d-codec.ts";
import type { Mixer3dManifest } from "../../src/infrastructure/storage/mixer3d-format.ts";
import { writeManifest } from "../../src/infrastructure/storage/mixer3d-manifest.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import type { Sha256Port } from "../../src/infrastructure/storage/sha256-port.ts";
import { fixtureSnapshot } from "../contracts/contract-test-helpers.ts";

const hash = createNodeSha256();
const encoder = new TextEncoder();

function cubeDocument(): DocumentData {
  return fixtureSnapshot("cube", 1).document;
}

function manifestBytesFor(documentBytes: Uint8Array, revision: number): Uint8Array {
  const manifest: Mixer3dManifest = {
    format: "mixer3d",
    schemaVersion: 1,
    documentIdentifier: "document-001",
    documentRevision: revision,
    entries: [
      {
        path: "document.json",
        byteLength: documentBytes.length,
        sha256: hash.sha256(documentBytes),
      },
    ],
  };
  return encoder.encode(writeManifest(manifest));
}

describe("codec encode: validação na fronteira de persistência", () => {
  it("rejeita documento inválido antes de gerar bytes", () => {
    const invalid = { ...cubeDocument(), objects: [] };
    const result = encodeMixer3d(invalid, 1, hash);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("INVALID_DOCUMENT");
    }
  });

  it("rejeita revision negativa ou não inteira", () => {
    expect(encodeMixer3d(cubeDocument(), -1, hash).success).toBe(false);
    expect(encodeMixer3d(cubeDocument(), 1.5, hash).success).toBe(false);
  });

  it("porta de hash injetada recebe os bytes reais canônicos, não o objeto", () => {
    const received: Uint8Array[] = [];
    const spy: Sha256Port = {
      sha256(bytes) {
        received.push(bytes.slice());
        return hash.sha256(bytes);
      },
    };
    const document = cubeDocument();
    const result = encodeMixer3d(document, 3, spy);
    expect(result.success).toBe(true);
    expect(received).toHaveLength(1);
    expect(received[0]).toEqual(encoder.encode(canonicalJson(document)));
  });
});

describe("codec decode: staging puro e tolerância de ordem/compressão", () => {
  it("não muta os bytes de entrada em sucesso nem em falha", () => {
    const documentBytes = encoder.encode(canonicalJson(cubeDocument()));
    const good = zipSync({
      "manifest.json": manifestBytesFor(documentBytes, 1),
      "document.json": documentBytes,
    });
    const goodSnapshot = good.slice();
    expect(decodeMixer3d(good, hash).success).toBe(true);
    expect(good).toEqual(goodSnapshot);

    const hostile = good.subarray(0, 10);
    const hostileSnapshot = hostile.slice();
    expect(decodeMixer3d(hostile, hash).success).toBe(false);
    expect(hostile).toEqual(hostileSnapshot);
  });

  it("aceita entradas stored (level 0) e ordem invertida", () => {
    const documentBytes = encoder.encode(canonicalJson(cubeDocument()));
    const manifestBytes = manifestBytesFor(documentBytes, 5);
    const stored = zipSync({
      "document.json": [documentBytes, { level: 0 }],
      "manifest.json": [manifestBytes, { level: 0 }],
    });
    const result = decodeMixer3d(stored, hash);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.value.revision).toBe(5);
    }
  });

  it("falha de decode (schema futuro) não substitui bytes já persistidos", async () => {
    const storage = createMemoryProjectStorage();
    const document = cubeDocument();
    const good = encodeMixer3d(document, 1, hash);
    expect(good.success).toBe(true);
    if (!good.success) {
      return;
    }
    await storage.write("resource-1", good.value.bytes);

    const futureDocument = encoder.encode(JSON.stringify({ ...document, schemaVersion: 3 }));
    const futureArchive = zipSync({
      "manifest.json": manifestBytesFor(futureDocument, 1),
      "document.json": futureDocument,
    });
    const decoded = decodeMixer3d(futureArchive, hash);
    expect(decoded.success).toBe(false);
    if (!decoded.success) {
      expect(decoded.code).toBe("UNSUPPORTED_SCHEMA_VERSION");
    }
    const stored = await storage.read("resource-1");
    expect(stored.success).toBe(true);
    if (stored.success) {
      expect(stored.value).toEqual(good.value.bytes);
    }
  });
});
