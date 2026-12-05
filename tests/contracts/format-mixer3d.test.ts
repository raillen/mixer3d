import { describe, expect, it } from "vitest";
import { deflateSync, zipSync } from "fflate/browser";
import fixture from "../../docs/10-contracts/fixtures/document-v1.json";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import type { DocumentData } from "../../src/engine/document/document-data.ts";
import { decodeMixer3d, encodeMixer3d } from "../../src/infrastructure/storage/mixer3d-codec.ts";
import {
  ARCHIVE_MAX_BYTES,
  DOCUMENT_MAX_BYTES,
  UNCOMPRESSED_TOTAL_MAX_BYTES,
  type Mixer3dManifest,
} from "../../src/infrastructure/storage/mixer3d-format.ts";
import { writeManifest } from "../../src/infrastructure/storage/mixer3d-manifest.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import type {
  StorageFailure,
  StorageResult,
} from "../../src/infrastructure/storage/storage-result.ts";
import { readStrictZipEntries } from "../../src/infrastructure/storage/strict-zip-entries.ts";
import { fixtureSnapshot } from "./contract-test-helpers.ts";

/**
 * Suíte coesa do contrato de formato .mixer3d v1 (storage-and-security.md):
 * roundtrip canônico, matriz hostil do threat model e limites exatos/+1.
 * Concentrada num arquivo porque compartilha o builder ZIP hostil e os helpers
 * de manifest; separar duplicaria o crafting de fixtures adversariais.
 */
const hash = createNodeSha256();
const encoder = new TextEncoder();

function documentBytesOf(document: DocumentData): Uint8Array {
  return encoder.encode(canonicalJson(document));
}

function manifestBytesFor(
  documentBytes: Uint8Array,
  identifier: string,
  revision: number,
  overrides: { sha256?: string; byteLength?: number } = {},
): Uint8Array {
  const manifest: Mixer3dManifest = {
    format: "mixer3d",
    schemaVersion: 1,
    documentIdentifier: identifier,
    documentRevision: revision,
    entries: [
      {
        path: "document.json",
        byteLength: overrides.byteLength ?? documentBytes.length,
        sha256: overrides.sha256 ?? hash.sha256(documentBytes),
      },
    ],
  };
  return encoder.encode(writeManifest(manifest));
}

function archiveOf(manifestBytes: Uint8Array, documentBytes: Uint8Array): Uint8Array {
  return zipSync({ "manifest.json": manifestBytes, "document.json": documentBytes });
}

function failureOf(result: StorageResult<unknown>): StorageFailure {
  if (result.success) {
    throw new Error("esperava falha de decode, recebeu sucesso.");
  }
  return result;
}

function cubeDocument(): DocumentData {
  return fixtureSnapshot("cube", 1).document;
}

describe("roundtrip .mixer3d v1: digest canônico + manifest iguais, revision preservada", () => {
  it.each(fixture.validCases)("caso $identifier", (testCase) => {
    const snapshot = fixtureSnapshot(testCase.identifier, 7);
    const encoded = encodeMixer3d(snapshot.document, 7, hash);
    expect(encoded.success).toBe(true);
    if (!encoded.success) {
      return;
    }
    const decoded = decodeMixer3d(encoded.value.bytes, hash);
    expect(decoded.success).toBe(true);
    if (!decoded.success) {
      return;
    }
    expect(canonicalJson(decoded.value.document)).toBe(testCase.canonicalJson);
    expect(decoded.value.digest).toBe(encoded.value.digest);
    expect(decoded.value.revision).toBe(7);
    expect(decoded.value.document.identifier).toBe(snapshot.document.identifier);

    // Manifest igual entre gravações; bytes do ZIP não precisam ser determinísticos.
    const again = encodeMixer3d(snapshot.document, 7, hash);
    expect(again.success).toBe(true);
    if (!again.success) {
      return;
    }
    expect(again.value.digest).toBe(encoded.value.digest);
    expect(manifestEntryBytes(encoded.value.bytes)).toEqual(manifestEntryBytes(again.value.bytes));
  });

  it("preserva revision distinta de zero e documentIdentifier do arquivo", () => {
    const snapshot = fixtureSnapshot("translated", 42);
    const encoded = encodeMixer3d(snapshot.document, 42, hash);
    expect(encoded.success).toBe(true);
    if (!encoded.success) {
      return;
    }
    const decoded = decodeMixer3d(encoded.value.bytes, hash);
    expect(decoded.success).toBe(true);
    if (decoded.success) {
      expect(decoded.value.revision).toBe(42);
      expect(decoded.value.document.identifier).toBe("document-001");
    }
  });
});

describe("rejeição hostil: checksum, schema futuro, duplicatas, truncado, extras, traversal", () => {
  it("checksum SHA-256 errado → CHECKSUM_MISMATCH", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const manifestBytes = manifestBytesFor(documentBytes, "document-001", 1, {
      sha256: "0".repeat(64),
    });
    const result = decodeMixer3d(archiveOf(manifestBytes, documentBytes), hash);
    expect(failureOf(result).code).toBe("CHECKSUM_MISMATCH");
  });

  it("byteLength do manifest errado → CHECKSUM_MISMATCH", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const manifestBytes = manifestBytesFor(documentBytes, "document-001", 1, {
      byteLength: documentBytes.length + 1,
    });
    expect(failureOf(decodeMixer3d(archiveOf(manifestBytes, documentBytes), hash)).code).toBe(
      "CHECKSUM_MISMATCH",
    );
  });

  it("schemaVersion futuro no manifest → UNSUPPORTED_SCHEMA_VERSION sem substituir", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const futureManifest = encoder.encode(
      JSON.stringify({
        format: "mixer3d",
        schemaVersion: 2,
        documentIdentifier: "document-001",
        documentRevision: 1,
        entries: [
          {
            path: "document.json",
            byteLength: documentBytes.length,
            sha256: hash.sha256(documentBytes),
          },
        ],
      }),
    );
    const result = decodeMixer3d(archiveOf(futureManifest, documentBytes), hash);
    expect(failureOf(result).code).toBe("UNSUPPORTED_SCHEMA_VERSION");
  });

  it("schemaVersion futuro no documento → UNSUPPORTED_SCHEMA_VERSION", () => {
    const futureDocument = { ...cubeDocument(), schemaVersion: 3 };
    const documentBytes = encoder.encode(JSON.stringify(futureDocument));
    const manifestBytes = manifestBytesFor(documentBytes, "document-001", 1);
    expect(failureOf(decodeMixer3d(archiveOf(manifestBytes, documentBytes), hash)).code).toBe(
      "UNSUPPORTED_SCHEMA_VERSION",
    );
  });

  it("nomes de entrada duplicados → UNSAFE_ENTRY", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const manifestBytes = manifestBytesFor(documentBytes, "document-001", 1);
    const archive = buildRawZip([
      { name: "manifest.json", data: manifestBytes },
      { name: "document.json", data: documentBytes },
      { name: "document.json", data: documentBytes },
    ]);
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("UNSAFE_ENTRY");
  });

  it("chaves JSON duplicadas em document.json → INVALID_DOCUMENT", () => {
    const canonical = canonicalJson(cubeDocument());
    const withDuplicate = canonical.replace(
      '"identifier":"document-001"',
      '"identifier":"document-001","identifier":"document-001"',
    );
    const documentBytes = encoder.encode(withDuplicate);
    const manifestBytes = manifestBytesFor(documentBytes, "document-001", 1);
    expect(failureOf(decodeMixer3d(archiveOf(manifestBytes, documentBytes), hash)).code).toBe(
      "INVALID_DOCUMENT",
    );
  });

  it("chaves JSON duplicadas no manifest → INVALID_MANIFEST", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const manifestText = new TextDecoder().decode(
      manifestBytesFor(documentBytes, "document-001", 1),
    );
    const withDuplicate = manifestText.replace(
      '"format":"mixer3d"',
      '"format":"mixer3d","format":"mixer3d"',
    );
    const result = decodeMixer3d(archiveOf(encoder.encode(withDuplicate), documentBytes), hash);
    expect(failureOf(result).code).toBe("INVALID_MANIFEST");
  });

  it("archive truncado → INVALID_ARCHIVE", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const archive = archiveOf(manifestBytesFor(documentBytes, "document-001", 1), documentBytes);
    const truncated = archive.subarray(0, Math.floor(archive.length / 2));
    expect(failureOf(decodeMixer3d(truncated, hash)).code).toBe("INVALID_ARCHIVE");
  });

  it("entrada extra fora do subset → UNSAFE_ENTRY", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const archive = zipSync({
      "manifest.json": manifestBytesFor(documentBytes, "document-001", 1),
      "document.json": documentBytes,
      "extra.txt": encoder.encode("payload"),
    });
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("UNSAFE_ENTRY");
  });

  it.each([
    ["../evil.json", "traversal"],
    ["/absolute.json", "absoluto"],
    ["a\\b.json", "backslash"],
    ["sub/document.json", "subdiretório"],
  ])("nome inseguro %s (%s) → UNSAFE_ENTRY", (name) => {
    const documentBytes = documentBytesOf(cubeDocument());
    const archive = buildRawZip([
      { name: "manifest.json", data: manifestBytesFor(documentBytes, "document-001", 1) },
      { name, data: documentBytes },
    ]);
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("UNSAFE_ENTRY");
  });

  it("nome com NUL → UNSAFE_ENTRY", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const archive = buildRawZip([
      { name: "manifest.json", data: manifestBytesFor(documentBytes, "document-001", 1) },
      { name: "document\0.json", data: documentBytes },
    ]);
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("UNSAFE_ENTRY");
  });

  it("entrada symlink com nome fora do subset → UNSAFE_ENTRY", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const archive = zipSync({
      "manifest.json": manifestBytesFor(documentBytes, "document-001", 1),
      "document.json": documentBytes,
      "evil-link": [encoder.encode("/etc/passwd"), { os: 3, attrs: 0xa1ff0000 }],
    });
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("UNSAFE_ENTRY");
  });

  it("entrada symlink nomeada document.json nunca é extraída e falha validação de conteúdo", () => {
    const target = encoder.encode("/etc/passwd");
    const manifestBytes = manifestBytesFor(target, "document-001", 1);
    const archive = zipSync({
      "manifest.json": manifestBytes,
      "document.json": [target, { os: 3, attrs: 0xa1ff0000 }],
    });
    // Symlink não é materializado em filesystem; o conteúdo (caminho alvo) não é documento válido.
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("INVALID_DOCUMENT");
  });

  it("document.json não canônico (espaços) → INVALID_DOCUMENT", () => {
    const documentBytes = encoder.encode(JSON.stringify(cubeDocument(), null, 2));
    const manifestBytes = manifestBytesFor(documentBytes, "document-001", 1);
    expect(failureOf(decodeMixer3d(archiveOf(manifestBytes, documentBytes), hash)).code).toBe(
      "INVALID_DOCUMENT",
    );
  });

  it("BOM em document.json → INVALID_DOCUMENT", () => {
    const canonical = documentBytesOf(cubeDocument());
    const withBom = new Uint8Array(3 + canonical.length);
    withBom.set([0xef, 0xbb, 0xbf]);
    withBom.set(canonical, 3);
    const manifestBytes = manifestBytesFor(withBom, "document-001", 1);
    expect(failureOf(decodeMixer3d(archiveOf(manifestBytes, withBom), hash)).code).toBe(
      "INVALID_DOCUMENT",
    );
  });

  it("UTF-8 inválido em document.json → INVALID_DOCUMENT", () => {
    const documentBytes = new Uint8Array([0xff, 0xfe, 0x00]);
    const manifestBytes = manifestBytesFor(documentBytes, "document-001", 1);
    expect(failureOf(decodeMixer3d(archiveOf(manifestBytes, documentBytes), hash)).code).toBe(
      "INVALID_DOCUMENT",
    );
  });

  it("entrada obrigatória ausente → INVALID_ARCHIVE", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const archive = zipSync({ "document.json": documentBytes });
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("INVALID_ARCHIVE");
  });

  it("assinatura ZIP ausente → INVALID_ARCHIVE", () => {
    expect(failureOf(decodeMixer3d(encoder.encode("not a zip"), hash)).code).toBe(
      "INVALID_ARCHIVE",
    );
  });

  it("documentIdentifier do manifest difere do documento → INVALID_MANIFEST", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const manifestBytes = manifestBytesFor(documentBytes, "outro-id", 1);
    expect(failureOf(decodeMixer3d(archiveOf(manifestBytes, documentBytes), hash)).code).toBe(
      "INVALID_MANIFEST",
    );
  });
});

describe("limites exatos e +1 (antes E durante descompressão)", () => {
  it("ZIP compactado: 32 MiB exato passa o gate de tamanho; +1 → LIMIT_EXCEEDED", () => {
    const exact = new Uint8Array(ARCHIVE_MAX_BYTES);
    exact.set([0x50, 0x4b, 0x03, 0x04]);
    expect(failureOf(decodeMixer3d(exact, hash)).code).not.toBe("LIMIT_EXCEEDED");
    const over = new Uint8Array(ARCHIVE_MAX_BYTES + 1);
    over.set([0x50, 0x4b, 0x03, 0x04]);
    expect(failureOf(decodeMixer3d(over, hash)).code).toBe("LIMIT_EXCEEDED");
  });

  it("document.json: 16 MiB exato passa o gate; +1 → LIMIT_EXCEEDED durante descompressão", () => {
    const exact = new Uint8Array(DOCUMENT_MAX_BYTES).fill(97);
    const exactArchive = archiveOf(manifestBytesFor(exact, "document-001", 1), exact);
    expect(failureOf(decodeMixer3d(exactArchive, hash)).code).not.toBe("LIMIT_EXCEEDED");
    const over = new Uint8Array(DOCUMENT_MAX_BYTES + 1).fill(97);
    const overArchive = archiveOf(manifestBytesFor(over, "document-001", 1), over);
    expect(failureOf(decodeMixer3d(overArchive, hash)).code).toBe("LIMIT_EXCEEDED");
  });

  it("total descomprimido: 64 MiB exato passa o gate; +1 → LIMIT_EXCEEDED", () => {
    const documentBytes = documentBytesOf(cubeDocument());
    const exactManifest = new Uint8Array(UNCOMPRESSED_TOTAL_MAX_BYTES - documentBytes.length).fill(
      97,
    );
    const exactArchive = archiveOf(exactManifest, documentBytes);
    expect(failureOf(decodeMixer3d(exactArchive, hash)).code).not.toBe("LIMIT_EXCEEDED");
    const overManifest = new Uint8Array(
      UNCOMPRESSED_TOTAL_MAX_BYTES - documentBytes.length + 1,
    ).fill(97);
    const overArchive = archiveOf(overManifest, documentBytes);
    expect(failureOf(decodeMixer3d(overArchive, hash)).code).toBe("LIMIT_EXCEEDED");
  });

  it("zip bomb: document.json de 20 MiB comprimido → LIMIT_EXCEEDED durante descompressão", () => {
    const bomb = new Uint8Array(20 * 1024 * 1024).fill(97);
    const archive = archiveOf(manifestBytesFor(bomb, "document-001", 1), bomb);
    expect(archive.length).toBeLessThan(ARCHIVE_MAX_BYTES);
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("LIMIT_EXCEEDED");
  });

  it("cabeçalho mentiroso: originalSize declarado 100 mas expansão real 20 MiB → LIMIT_EXCEEDED", () => {
    const bomb = new Uint8Array(20 * 1024 * 1024).fill(97);
    const documentBytes = documentBytesOf(cubeDocument());
    const archive = buildRawZip([
      { name: "manifest.json", data: manifestBytesFor(documentBytes, "document-001", 1) },
      { name: "document.json", data: bomb, method: 8, declaredOriginalSize: 100 },
    ]);
    expect(failureOf(decodeMixer3d(archive, hash)).code).toBe("LIMIT_EXCEEDED");
  });
});

function manifestEntryBytes(archive: Uint8Array): Uint8Array {
  const entries = readStrictZipEntries(archive);
  if (!entries.success) {
    throw new Error(`archive válido esperado: ${entries.code}`);
  }
  const manifest = entries.value.find((entry) => entry.name === "manifest.json");
  if (manifest === undefined) {
    throw new Error("manifest.json ausente.");
  }
  return manifest.bytes;
}

interface RawZipEntry {
  readonly name: string;
  readonly data: Uint8Array;
  readonly method?: 0 | 8;
  readonly attrs?: number;
  readonly declaredOriginalSize?: number;
}

/**
 * Builder ZIP hostil para fixtures que zipSync não expressa (nomes duplicados,
 * cabeçalho mentiroso, attrs de symlink). Apenas testes; o parser de produção
 * usa fflate (ADR-005 proíbe parser ZIP próprio no codec).
 */
function buildRawZip(entries: readonly RawZipEntry[]): Uint8Array {
  const prepared = entries.map((entry) => {
    const method = entry.method ?? 0;
    const compressed = method === 8 ? deflateSync(entry.data) : entry.data;
    return {
      nameBytes: encoder.encode(entry.name),
      compressed,
      method,
      crc: crc32(entry.data),
      originalSize: entry.declaredOriginalSize ?? entry.data.length,
      attrs: entry.attrs ?? 0,
    };
  });
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;
  for (const entry of prepared) {
    const local = new Uint8Array(30 + entry.nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, entry.method, true);
    localView.setUint32(14, entry.crc, true);
    localView.setUint32(18, entry.compressed.length, true);
    localView.setUint32(22, entry.originalSize, true);
    localView.setUint16(26, entry.nameBytes.length, true);
    local.set(entry.nameBytes, 30);
    localChunks.push(local, entry.compressed);

    const central = new Uint8Array(46 + entry.nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, (3 << 8) | 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, entry.method, true);
    centralView.setUint32(16, entry.crc, true);
    centralView.setUint32(20, entry.compressed.length, true);
    centralView.setUint32(24, entry.originalSize, true);
    centralView.setUint16(28, entry.nameBytes.length, true);
    centralView.setUint32(38, entry.attrs, true);
    centralView.setUint32(42, offset, true);
    central.set(entry.nameBytes, 46);
    centralChunks.push(central);
    offset += local.length + entry.compressed.length;
  }
  const centralDirectory = concatBytes(centralChunks);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, prepared.length, true);
  endView.setUint16(10, prepared.length, true);
  endView.setUint32(12, centralDirectory.length, true);
  endView.setUint32(16, offset, true);
  return concatBytes([...localChunks, centralDirectory, end]);
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
