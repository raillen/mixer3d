/**
 * Resultados tipados da fronteira de storage (codec .mixer3d e ports de IO).
 * Falhas nunca lançam para input hostil; o chamador decide sem substituir estado.
 */
export type StorageErrorCode =
  | "INVALID_INPUT"
  | "INVALID_ARCHIVE"
  | "UNSAFE_ENTRY"
  | "LIMIT_EXCEEDED"
  | "UNSUPPORTED_SCHEMA_VERSION"
  | "INVALID_MANIFEST"
  | "CHECKSUM_MISMATCH"
  | "INVALID_DOCUMENT"
  | "IO_ERROR"
  | "NOT_FOUND"
  | "PERMISSION_DENIED";

export interface StorageFailure {
  readonly success: false;
  readonly code: StorageErrorCode;
  readonly fieldPath: string;
  readonly message: string;
}

export type StorageResult<Value> =
  { readonly success: true; readonly value: Value } | StorageFailure;

export function storageFailure(
  code: StorageErrorCode,
  fieldPath: string,
  message: string,
): StorageFailure {
  return { success: false, code, fieldPath, message };
}
