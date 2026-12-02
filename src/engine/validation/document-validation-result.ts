import type { DocumentData } from "../document/document-data.ts";

/** Códigos de falha da validação de documento (D1). */
export type DocumentValidationCode = "INVALID_DOCUMENT" | "UNSUPPORTED_SCHEMA_VERSION";

export interface DocumentValidationFailure {
  readonly success: false;
  readonly code: DocumentValidationCode;
  readonly fieldPath: string;
  readonly message: string;
}

/** União discriminada no padrão de MathematicsResult, com códigos de documento. */
export type DocumentReadResult<Value> =
  { readonly success: true; readonly value: Value } | DocumentValidationFailure;

export type DocumentValidationResult = DocumentReadResult<DocumentData>;

export function invalidDocument(fieldPath: string, message: string): DocumentValidationFailure {
  return { success: false, code: "INVALID_DOCUMENT", fieldPath, message };
}
