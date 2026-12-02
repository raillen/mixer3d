import type { JsonObject } from "../command-descriptor.ts";
import type { CommandDiagnostic, DiagnosticCode } from "../command-validation.ts";
import type { DocumentData, DocumentSnapshot } from "../../../engine/document/document-data.ts";
import type { EditorSessionData } from "../../../editor/sessions/editor-session.ts";
import type {
  AuthoringPatch,
  DocumentHistory,
  DocumentPatch,
} from "../../history/document-history.ts";

/** Categorias de filas de ID injetadas pelo host (determinísticas em teste, UUID no produto). */
export type IdentifierCategory =
  "document" | "object" | "geometry" | "session" | "historyEntry" | "event";

/**
 * Contexto de mutação: estado atual somente-leitura + gerador de IDs do host.
 * Handlers são puros — propõem mudança, nunca mutam documento/sessão/histórico.
 * `document` é null apenas para project.create sem documento anterior.
 */
export interface MutationContext {
  readonly document: DocumentSnapshot | null;
  readonly session: EditorSessionData;
  readonly history: DocumentHistory;
  readonly createIdentifier: (category: IdentifierCategory) => string;
}

/**
 * Resultado discriminado da operação pura (dispatcher-and-transactions §Pipeline 5).
 * authoring: patch + output (dispatcher empilha Undo, +1 revision).
 * noChange: idempotência/no-op (sem revision/history/redo).
 * lifecycle: substituição de documento (project.create; nova geração, revision 0).
 * history: undo/redo (patch a aplicar + stacks propostas; +1 revision, sem nova entrada).
 */
export type MutationOutcome =
  | {
      readonly success: true;
      readonly kind: "authoring";
      readonly patch: AuthoringPatch;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: true;
      readonly kind: "noChange";
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: true;
      readonly kind: "lifecycle";
      readonly document: DocumentData;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: true;
      readonly kind: "history";
      readonly patch: DocumentPatch;
      readonly history: DocumentHistory;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: false;
      readonly code: DiagnosticCode;
      readonly diagnostics: readonly CommandDiagnostic[];
    };

export type MutationHandler = (context: MutationContext, input: unknown) => MutationOutcome;

export function mutationFailure(
  code: DiagnosticCode,
  message: string,
  fieldPath = "",
  relatedIdentifiers: readonly string[] = [],
): MutationOutcome {
  return {
    success: false,
    code,
    diagnostics: [{ code, severity: "error", message, relatedIdentifiers, fieldPath }],
  };
}
