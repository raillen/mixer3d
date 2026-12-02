import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createEmptyDocument } from "../../src/engine/document/create-empty-document.ts";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import type { DocumentData } from "../../src/engine/document/document-data.ts";
import { createBrowserSha256 } from "../../src/infrastructure/storage/browser-sha256.ts";

/**
 * Teste diferencial obrigatório (decisão D-M10-1): o adapter browser (js-sha256
 * puro, subpath ESM) contra node:crypto — vetores FIPS, boundaries de bloco,
 * buffers aleatórios seeded até 1 MiB e bytes canônicos de documento.
 */
const adapter = createBrowserSha256();

function nodeSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBytes(length: number, seed: number): Uint8Array {
  const next = mulberry32(seed);
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    bytes[index] = Math.floor(next() * 256);
  }
  return bytes;
}

describe("browser sha256 adapter (diferencial vs node:crypto)", () => {
  it("vetores FIPS conhecidos", () => {
    const vectors: readonly (readonly [string, string])[] = [
      ["", "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"],
      ["abc", "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"],
      [
        "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
      ],
    ];
    for (const [message, expected] of vectors) {
      const bytes = new TextEncoder().encode(message);
      expect(adapter.sha256(bytes)).toBe(expected);
      expect(adapter.sha256(bytes)).toBe(nodeSha256(bytes));
    }
  });

  it("boundaries de bloco/padding: 0, 1, 55, 56, 63, 64, 65, 119, 120, 127, 128, 129", () => {
    for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 127, 128, 129, 1000]) {
      const bytes = new Uint8Array(length);
      for (let index = 0; index < length; index += 1) {
        bytes[index] = (index * 31 + 7) & 0xff;
      }
      expect(adapter.sha256(bytes)).toBe(nodeSha256(bytes));
    }
  });

  it("buffers aleatórios seeded até 1 MiB", () => {
    for (const [length, seed] of [
      [1024, 1],
      [65536, 2],
      [1048576, 3],
    ] as const) {
      const bytes = randomBytes(length, seed);
      expect(adapter.sha256(bytes)).toBe(nodeSha256(bytes));
    }
  });

  it("bytes canônicos de documento (vazio e com cubo transformado)", () => {
    const empty = createEmptyDocument({
      createIdentifier: () => "document-differential",
      name: "Projeto diferencial",
      units: "meters",
    });
    expect(empty.success).toBe(true);
    if (!empty.success) {
      return;
    }
    const withCube: DocumentData = {
      schemaVersion: 1,
      identifier: "document-differential",
      name: "Projeto diferencial",
      units: "meters",
      objects: [
        {
          identifier: "object-001",
          name: "Cubo",
          geometryIdentifier: "geometry-001",
          parentIdentifier: null,
          transform: { translation: [2, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          visible: true,
          locked: false,
        },
      ],
      geometries: [
        {
          identifier: "geometry-001",
          kind: "primitive",
          recipe: { kind: "cube", dimensions: [1, 1, 1] },
        },
      ],
    };
    for (const document of [empty.value.document, withCube]) {
      const bytes = new TextEncoder().encode(canonicalJson(document));
      expect(adapter.sha256(bytes)).toBe(nodeSha256(bytes));
    }
  });

  it("digest hexadecimal lowercase de 64 caracteres", () => {
    expect(adapter.sha256(new Uint8Array([1, 2, 3]))).toMatch(/^[0-9a-f]{64}$/);
  });
});
