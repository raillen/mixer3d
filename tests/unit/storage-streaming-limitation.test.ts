import { describe, expect, it } from "vitest";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import { decodeMixer3d, encodeMixer3d } from "../../src/infrastructure/storage/mixer3d-codec.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import { fixtureSnapshot } from "../contracts/contract-test-helpers.ts";

/**
 * F01 (MIX-007-F01 / decisão D-M7-3, opção a): teste de comportamento asserting a semântica
 * streaming do fflate. `Unzip` é um parser de local headers em streaming e NÃO exige o
 * end-of-central-directory (EOCD) nem o central directory: um archive sem EOCD/central
 * directory mas com TODO o conteúdo das entradas presente e completo é aceito (integridade
 * de conteúdo é fully validated: canonical JSON + schema/semântica + SHA-256). Truncamento
 * que deixa qualquer entrada faltando/incompleta é rejeitado (INVALID_ARCHIVE). Nenhuma
 * checagem de magic EOCD na cauda é adicionada (ADR-005 proíbe parser ZIP próprio; opção b
 * registrada como hardening futuro). Limitação documentada em local-first.md + ADR-005.
 */
const hash = createNodeSha256();

function validArchive(): { bytes: Uint8Array; digest: string; revision: number } {
  const encoded = encodeMixer3d(fixtureSnapshot("cube", 1).document, 1, hash);
  if (!encoded.success) {
    throw new Error(`encode falhou: ${encoded.code}`);
  }
  return encoded.value;
}

/** Offset do central directory lido do EOCD (zipSync não emite comment; EOCD = últimos 22 bytes). */
function centralDirectoryOffset(archive: Uint8Array): number {
  const eocdStart = archive.length - 22;
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  expect(view.getUint32(eocdStart, true)).toBe(0x06054b50);
  return view.getUint32(eocdStart + 16, true);
}

describe("F01 — semântica streaming fflate: EOCD/central directory não exigidos (D-M7-3)", () => {
  it("EOCD-less com conteúdo completo é aceito; truncamento mid-content é rejeitado", () => {
    const { bytes, digest, revision } = validArchive();
    const offset = centralDirectoryOffset(bytes);
    expect(offset).toBeGreaterThan(0);
    expect(offset).toBeLessThan(bytes.length);

    // Remove central directory + EOCD, preservando todas as entradas locais completas.
    const eocdLess = bytes.slice(0, offset);
    const decoded = decodeMixer3d(eocdLess, hash);
    expect(decoded.success).toBe(true);
    if (decoded.success) {
      expect(decoded.value.digest).toBe(digest);
      expect(decoded.value.revision).toBe(revision);
      expect(canonicalJson(decoded.value.document)).toBe(
        canonicalJson(fixtureSnapshot("cube", 1).document),
      );
    }

    // Truncamento no meio do conteúdo (primeira entrada incompleta) → rejeitado.
    const truncated = bytes.slice(0, 30);
    const rejected = decodeMixer3d(truncated, hash);
    expect(rejected.success).toBe(false);
    if (!rejected.success) {
      expect(rejected.code).toBe("INVALID_ARCHIVE");
    }
  });
});
