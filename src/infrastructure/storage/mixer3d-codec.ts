import { zipSync } from "fflate/browser";
import { canonicalJson } from "../../engine/document/canonical-json.ts";
import type { DocumentData } from "../../engine/document/document-data.ts";
import { validateDocumentData } from "../../engine/validation/validate-document-data.ts";
import {
  ARCHIVE_MAX_BYTES,
  DOCUMENT_ENTRY_NAME,
  DOCUMENT_MAX_BYTES,
  MANIFEST_ENTRY_NAME,
  MIXER3D_FORMAT,
  MIXER3D_SCHEMA_VERSION,
  type Mixer3dManifest,
} from "./mixer3d-format.ts";
import { readManifest, writeManifest } from "./mixer3d-manifest.ts";
import type { Sha256Port } from "./sha256-port.ts";
import { storageFailure, type StorageResult } from "./storage-result.ts";
import { readStrictZipEntries, type ZipEntry } from "./strict-zip-entries.ts";

export interface EncodedMixer3d {
  readonly bytes: Uint8Array;
  /** SHA-256 dos bytes reais de document.json (canonical JSON D2). */
  readonly digest: string;
  readonly revision: number;
}

export interface DecodedMixer3d {
  readonly document: DocumentData;
  readonly revision: number;
  readonly digest: string;
}

const ZIP_LOCAL_HEADER_SIGNATURE = [0x50, 0x4b, 0x03, 0x04] as const;
const UTF8_BOM = [0xef, 0xbb, 0xbf] as const;

/**
 * Codec ZIP v1 .mixer3d. Encode valida o documento antes de persistir e produz
 * document.json canônico + manifest com SHA-256 dos bytes reais via porta
 * injetada. Bytes do ZIP não precisam ser determinísticos (timestamps/compressão
 * podem variar); a igualdade de conteúdo é digest canônico + manifest.
 */
export function encodeMixer3d(
  document: DocumentData,
  revision: number,
  hash: Sha256Port,
): StorageResult<EncodedMixer3d> {
  const validated = validateDocumentData(document);
  if (!validated.success) {
    return storageFailure(validated.code, validated.fieldPath, validated.message);
  }
  if (!Number.isSafeInteger(revision) || revision < 0) {
    return storageFailure(
      "INVALID_INPUT",
      "revision",
      "revision deve ser inteiro seguro não negativo.",
    );
  }
  const documentBytes = new TextEncoder().encode(canonicalJson(validated.value));
  if (documentBytes.length > DOCUMENT_MAX_BYTES) {
    return storageFailure(
      "LIMIT_EXCEEDED",
      DOCUMENT_ENTRY_NAME,
      `document.json excede ${DOCUMENT_MAX_BYTES} bytes.`,
    );
  }
  const digest = hash.sha256(documentBytes);
  const manifest: Mixer3dManifest = {
    format: MIXER3D_FORMAT,
    schemaVersion: MIXER3D_SCHEMA_VERSION,
    documentIdentifier: validated.value.identifier,
    documentRevision: revision,
    entries: [{ path: DOCUMENT_ENTRY_NAME, byteLength: documentBytes.length, sha256: digest }],
  };
  const bytes = zipSync({
    [MANIFEST_ENTRY_NAME]: new TextEncoder().encode(writeManifest(manifest)),
    [DOCUMENT_ENTRY_NAME]: documentBytes,
  });
  if (bytes.length > ARCHIVE_MAX_BYTES) {
    return storageFailure(
      "LIMIT_EXCEEDED",
      "",
      `ZIP compactado excede ${ARCHIVE_MAX_BYTES} bytes.`,
    );
  }
  return { success: true, value: { bytes, digest, revision } };
}

/**
 * Parser strict + staging: valida assinatura, estrutura ZIP, nomes, limites,
 * manifest, checksums e schema/semântica do documento ANTES de devolver qualquer
 * documento. Puro: nunca muta o input nem estado externo; falha (incluindo
 * versão futura) devolve diagnóstico sem substituir nada. A troca do documento
 * ativo e a decisão sobre dirty pertencem à camada de comando (fase 2).
 */
export function decodeMixer3d(
  archive: Uint8Array,
  hash: Sha256Port,
): StorageResult<DecodedMixer3d> {
  if (archive.length > ARCHIVE_MAX_BYTES) {
    return storageFailure(
      "LIMIT_EXCEEDED",
      "",
      `ZIP compactado excede ${ARCHIVE_MAX_BYTES} bytes.`,
    );
  }
  if (!hasZipSignature(archive)) {
    return storageFailure(
      "INVALID_ARCHIVE",
      "",
      "assinatura ZIP ausente: não é um arquivo .mixer3d v1.",
    );
  }
  const entries = readStrictZipEntries(archive);
  if (!entries.success) {
    return entries;
  }
  const manifestEntry = findEntry(entries.value, MANIFEST_ENTRY_NAME);
  const documentEntry = findEntry(entries.value, DOCUMENT_ENTRY_NAME);
  if (manifestEntry === undefined || documentEntry === undefined) {
    return storageFailure(
      "INVALID_ARCHIVE",
      "",
      `archive deve conter ${MANIFEST_ENTRY_NAME} e ${DOCUMENT_ENTRY_NAME}.`,
    );
  }
  const manifestText = decodeUtf8(manifestEntry.bytes, "INVALID_MANIFEST", MANIFEST_ENTRY_NAME);
  if (!manifestText.success) {
    return manifestText;
  }
  const manifest = readManifest(manifestText.value);
  if (!manifest.success) {
    return manifest;
  }
  const documentText = decodeUtf8(documentEntry.bytes, "INVALID_DOCUMENT", DOCUMENT_ENTRY_NAME);
  if (!documentText.success) {
    return documentText;
  }
  const document = readCanonicalDocument(documentText.value);
  if (!document.success) {
    return document;
  }
  const consistency = checkManifestConsistency(
    manifest.value,
    document.value,
    documentEntry.bytes,
    hash,
  );
  if (!consistency.success) {
    return consistency;
  }
  return {
    success: true,
    value: {
      document: document.value,
      revision: manifest.value.documentRevision,
      digest: consistency.value,
    },
  };
}

function hasZipSignature(archive: Uint8Array): boolean {
  return (
    archive.length >= ZIP_LOCAL_HEADER_SIGNATURE.length &&
    ZIP_LOCAL_HEADER_SIGNATURE.every((byte, index) => archive[index] === byte)
  );
}

function findEntry(entries: readonly ZipEntry[], name: string): ZipEntry | undefined {
  return entries.find((entry) => entry.name === name);
}

/** UTF-8 strict: rejeita BOM e sequências inválidas antes de confiar no texto. */
function decodeUtf8(
  bytes: Uint8Array,
  code: "INVALID_MANIFEST" | "INVALID_DOCUMENT",
  fieldPath: string,
): StorageResult<string> {
  if (UTF8_BOM.every((byte, index) => bytes[index] === byte)) {
    return storageFailure(code, fieldPath, "UTF-8 com BOM não é aceito no formato v1.");
  }
  try {
    return { success: true, value: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return storageFailure(code, fieldPath, "bytes não são UTF-8 válido.");
  }
}

/**
 * Documento canônico: JSON.parse + validação de schema/semântica do engine e
 * igualdade byte-a-byte com canonicalJson — rejeita chaves duplicadas, ordem
 * não canônica, espaços e -0 sem um parser JSON próprio.
 */
function readCanonicalDocument(text: string): StorageResult<DocumentData> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return storageFailure(
      "INVALID_DOCUMENT",
      DOCUMENT_ENTRY_NAME,
      "document.json não é JSON válido.",
    );
  }
  const validated = validateDocumentData(parsed);
  if (!validated.success) {
    return storageFailure(validated.code, validated.fieldPath, validated.message);
  }
  if (canonicalJson(validated.value) !== text) {
    return storageFailure(
      "INVALID_DOCUMENT",
      DOCUMENT_ENTRY_NAME,
      "document.json não está em JSON canônico (chaves duplicadas, ordem, espaços ou -0).",
    );
  }
  return validated;
}

function checkManifestConsistency(
  manifest: Mixer3dManifest,
  document: DocumentData,
  documentBytes: Uint8Array,
  hash: Sha256Port,
): StorageResult<string> {
  if (manifest.documentIdentifier !== document.identifier) {
    return storageFailure(
      "INVALID_MANIFEST",
      "documentIdentifier",
      "documentIdentifier do manifest difere do documento.",
    );
  }
  const entry = manifest.entries[0];
  if (entry === undefined) {
    return storageFailure("INVALID_MANIFEST", "entries", "manifest sem entrada de document.json.");
  }
  if (entry.byteLength !== documentBytes.length) {
    return storageFailure(
      "CHECKSUM_MISMATCH",
      "entries[0].byteLength",
      "byteLength do manifest difere dos bytes reais de document.json.",
    );
  }
  const digest = hash.sha256(documentBytes);
  if (digest !== entry.sha256) {
    return storageFailure(
      "CHECKSUM_MISMATCH",
      "entries[0].sha256",
      "SHA-256 dos bytes reais de document.json difere do manifest.",
    );
  }
  return { success: true, value: digest };
}
