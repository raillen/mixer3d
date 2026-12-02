import { isRecord } from "../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../engine/validation/document-structure.ts";
import {
  DOCUMENT_ENTRY_NAME,
  MANIFEST_ENTRY_NAME,
  MIXER3D_FORMAT,
  MIXER3D_SCHEMA_VERSION,
  SHA256_HEX_PATTERN,
  type ManifestEntry,
  type Mixer3dManifest,
} from "./mixer3d-format.ts";
import { storageFailure, type StorageFailure, type StorageResult } from "./storage-result.ts";

const MANIFEST_KEYS: readonly string[] = [
  "format",
  "schemaVersion",
  "documentIdentifier",
  "documentRevision",
  "entries",
];
const ENTRY_KEYS: readonly string[] = ["path", "byteLength", "sha256"];

/**
 * Serializa o manifest em JSON canônico D2 (chaves ordenadas por code unit,
 * arrays preservam ordem, sem newline). Espelha o padrão de
 * application/transactions/canonical-json-string.ts sem importar application
 * (direção de dependência: infrastructure não depende de application).
 */
export function writeManifest(manifest: Mixer3dManifest): string {
  return JSON.stringify(canonicalize(manifest));
}

/**
 * Parser strict do manifest: schema exato, versão futura distinguível, e
 * igualdade byte-a-byte com a forma canônica — rejeita chaves duplicadas,
 * ordem não canônica, espaços e BOM sem precisar de um parser JSON próprio.
 */
export function readManifest(text: string): StorageResult<Mixer3dManifest> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return storageFailure(
      "INVALID_MANIFEST",
      MANIFEST_ENTRY_NAME,
      "manifest.json não é JSON válido.",
    );
  }
  if (!isRecord(parsed)) {
    return storageFailure("INVALID_MANIFEST", MANIFEST_ENTRY_NAME, "manifest deve ser um objeto.");
  }
  const versionFailure = checkManifestVersion(parsed.schemaVersion);
  if (versionFailure !== null) {
    return versionFailure;
  }
  const structure = readManifestStructure(parsed);
  if (!structure.success) {
    return structure;
  }
  if (writeManifest(structure.value) !== text) {
    return storageFailure(
      "INVALID_MANIFEST",
      MANIFEST_ENTRY_NAME,
      "manifest.json não está em JSON canônico (chaves duplicadas, ordem ou espaços).",
    );
  }
  return structure;
}

function checkManifestVersion(value: unknown): StorageFailure | null {
  if (typeof value === "number" && value > MIXER3D_SCHEMA_VERSION) {
    return storageFailure(
      "UNSUPPORTED_SCHEMA_VERSION",
      "schemaVersion",
      `schemaVersion ${value} do manifest não suportada; este codec lê apenas a versão ${MIXER3D_SCHEMA_VERSION}.`,
    );
  }
  if (value !== MIXER3D_SCHEMA_VERSION) {
    return storageFailure(
      "INVALID_MANIFEST",
      "schemaVersion",
      "schemaVersion do manifest deve ser o inteiro 1.",
    );
  }
  return null;
}

function readManifestStructure(
  input: Readonly<Record<string, unknown>>,
): StorageResult<Mixer3dManifest> {
  const unexpected = findUnexpectedKey(input, MANIFEST_KEYS);
  if (unexpected !== null) {
    return unexpected;
  }
  if (input.format !== MIXER3D_FORMAT) {
    return storageFailure("INVALID_MANIFEST", "format", `format deve ser "${MIXER3D_FORMAT}".`);
  }
  if (!isSchemaText(input.documentIdentifier)) {
    return storageFailure(
      "INVALID_MANIFEST",
      "documentIdentifier",
      "documentIdentifier deve ser string de 1 a 128 caracteres.",
    );
  }
  const revision = input.documentRevision;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) {
    return storageFailure(
      "INVALID_MANIFEST",
      "documentRevision",
      "documentRevision deve ser inteiro seguro não negativo.",
    );
  }
  const entry = readDocumentEntry(input.entries);
  if (!entry.success) {
    return entry;
  }
  return {
    success: true,
    value: {
      format: MIXER3D_FORMAT,
      schemaVersion: MIXER3D_SCHEMA_VERSION,
      documentIdentifier: input.documentIdentifier,
      documentRevision: revision,
      entries: [entry.value],
    },
  };
}

/** Subset estrito v1: exatamente uma entrada descrevendo document.json. */
function readDocumentEntry(value: unknown): StorageResult<ManifestEntry> {
  if (!Array.isArray(value) || value.length !== 1) {
    return storageFailure(
      "INVALID_MANIFEST",
      "entries",
      "entries deve conter exatamente a entrada de document.json.",
    );
  }
  const element: unknown = value[0];
  if (!isRecord(element)) {
    return storageFailure(
      "INVALID_MANIFEST",
      "entries[0]",
      "entrada do manifest deve ser um objeto.",
    );
  }
  const unexpected = findUnexpectedKey(element, ENTRY_KEYS);
  if (unexpected !== null) {
    return unexpected;
  }
  if (element.path !== DOCUMENT_ENTRY_NAME) {
    return storageFailure(
      "INVALID_MANIFEST",
      "entries[0].path",
      `path deve ser "${DOCUMENT_ENTRY_NAME}" no subset v1.`,
    );
  }
  const byteLength = element.byteLength;
  if (typeof byteLength !== "number" || !Number.isSafeInteger(byteLength) || byteLength < 0) {
    return storageFailure(
      "INVALID_MANIFEST",
      "entries[0].byteLength",
      "byteLength deve ser inteiro seguro não negativo.",
    );
  }
  const sha256 = element.sha256;
  if (typeof sha256 !== "string" || !SHA256_HEX_PATTERN.test(sha256)) {
    return storageFailure(
      "INVALID_MANIFEST",
      "entries[0].sha256",
      "sha256 deve ter 64 caracteres hexadecimais lowercase.",
    );
  }
  return { success: true, value: { path: DOCUMENT_ENTRY_NAME, byteLength, sha256 } };
}

function findUnexpectedKey(
  record: Readonly<Record<string, unknown>>,
  allowedKeys: readonly string[],
): StorageFailure | null {
  for (const key of Object.keys(record)) {
    if (!allowedKeys.includes(key)) {
      return storageFailure(
        "INVALID_MANIFEST",
        key,
        `propriedade desconhecida "${key}" no manifest (additionalProperties: false).`,
      );
    }
  }
  return null;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    const elements: readonly unknown[] = value;
    return elements.map(canonicalize);
  }
  if (isRecord(value)) {
    // Object.fromEntries define own properties: chave "__proto__" própria sobrevive.
    const entries = Object.keys(value)
      .sort()
      .map((key) => [key, canonicalize(value[key])] as const);
    return Object.fromEntries(entries);
  }
  return value;
}
