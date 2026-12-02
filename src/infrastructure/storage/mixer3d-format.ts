/**
 * Formato nativo .mixer3d v1 (docs/10-contracts/storage-and-security.md).
 * ZIP sem criptografia com exatamente manifest.json + document.json, UTF-8 sem
 * BOM. Limites rígidos checados antes E durante a descompressão; o cabeçalho
 * declarado nunca é usado para alocação nem para aceite.
 */
export const MIXER3D_FORMAT = "mixer3d";
export const MIXER3D_SCHEMA_VERSION = 1;

export const MANIFEST_ENTRY_NAME = "manifest.json";
export const DOCUMENT_ENTRY_NAME = "document.json";

/** document.json descomprimido: 16 MiB. */
export const DOCUMENT_MAX_BYTES = 16 * 1024 * 1024;
/** ZIP compactado (bytes do arquivo): 32 MiB. */
export const ARCHIVE_MAX_BYTES = 32 * 1024 * 1024;
/** Total descomprimido somando todas as entradas: 64 MiB. */
export const UNCOMPRESSED_TOTAL_MAX_BYTES = 64 * 1024 * 1024;
/** Cap geral de entradas; o subset estrito v1 (2 nomes exatos) é mais restrito. */
export const ZIP_MAX_ENTRIES = 128;

/** SHA-256 lowercase hexadecimal, exatamente 64 caracteres. */
export const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;

export interface ManifestEntry {
  readonly path: string;
  readonly byteLength: number;
  readonly sha256: string;
}

export interface Mixer3dManifest {
  readonly format: typeof MIXER3D_FORMAT;
  readonly schemaVersion: typeof MIXER3D_SCHEMA_VERSION;
  readonly documentIdentifier: string;
  readonly documentRevision: number;
  readonly entries: readonly ManifestEntry[];
}
