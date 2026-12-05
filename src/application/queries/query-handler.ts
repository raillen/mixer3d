import type { DocumentSnapshot } from "../../engine/document/document-data.ts";
import { invalid, success, type MathematicsResult } from "../../engine/mathematics/result.ts";
import { isRecord } from "../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../engine/validation/document-structure.ts";
// Type-only (verbatimModuleSyntax): sem dependência runtime nem ciclo; D-M4-2 autoriza
// projetar EditorSessionData do MIX-003 sem duplicar o shape da sessão.
import type { EditorSessionData } from "../../editor/sessions/editor-session.ts";
import type { SpatialSessionState } from "../../editor/sessions/spatial-session.ts";
import type { JsonObject } from "../commands/command-descriptor.ts";
import type { CommandDiagnostic } from "../commands/command-validation.ts";
import type { DocumentHistory } from "../history/document-history.ts";

/** Read model injetado pelo host; queries nunca mutam documento nem sessão. */
export interface QueryContext {
  readonly document: DocumentSnapshot | null;
  /**
   * Dirty é estado de lifecycle declarado pelo host: não é derivável do snapshot
   * (depende do digest salvo). Comparação com checkpoint chega com storage (MIX-007).
   */
  readonly documentDirty: boolean;
  readonly session: EditorSessionData;
  /**
   * Stacks de histórico para history.get (MIX-006). Opcional: hosts que não rastreiam
   * histórico (read models MIX-004) projetam stacks vazias; o dispatcher sempre injeta
   * o histórico real do writer.
   */
  readonly history?: DocumentHistory;
  readonly spatial?: SpatialSessionState;
}

export type QueryFailureCode = "INVALID_INPUT" | "NOT_FOUND" | "NOT_AVAILABLE" | "INVALID_DOCUMENT";

export type QueryOutcome =
  | {
      readonly success: true;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: false;
      readonly code: QueryFailureCode;
      readonly diagnostics: readonly CommandDiagnostic[];
    };

/** Handler de query read-only; argumentos chegam validados pelo dispatcher (MIX-005). */
export type QueryHandler = (context: QueryContext, input: unknown) => QueryOutcome;

export function queryFailure(
  code: QueryFailureCode,
  message: string,
  fieldPath: string,
): QueryOutcome {
  return {
    success: false,
    code,
    diagnostics: [{ code, severity: "error", message, relatedIdentifiers: [], fieldPath }],
  };
}

/** Converte falha INVALID_INPUT de guard do engine no outcome de query. */
export function toQueryFailure(failure: {
  readonly code: "INVALID_INPUT";
  readonly fieldPath: string;
  readonly message: string;
}): QueryOutcome {
  return queryFailure(failure.code, failure.message, failure.fieldPath);
}

export function readRequiredObjectIdentifier(input: unknown): MathematicsResult<string> {
  if (!isRecord(input)) {
    return invalid("", "arguments deve ser um objeto.");
  }
  const identifier = input.objectIdentifier;
  if (!isSchemaText(identifier)) {
    return invalid("/objectIdentifier", "objectIdentifier deve ser string de 1 a 128 caracteres.");
  }
  return success(identifier);
}

export function readOptionalObjectIdentifier(input: unknown): MathematicsResult<string | null> {
  if (!isRecord(input)) {
    return invalid("", "arguments deve ser um objeto.");
  }
  const identifier = input.objectIdentifier;
  if (identifier === undefined) {
    return success(null);
  }
  if (!isSchemaText(identifier)) {
    return invalid("/objectIdentifier", "objectIdentifier deve ser string de 1 a 128 caracteres.");
  }
  return success(identifier);
}
