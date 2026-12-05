import type { JsonObject } from "../command-descriptor.ts";
import type { CommandDiagnostic, DiagnosticCode } from "../command-validation.ts";
import type { DocumentData, DocumentSnapshot } from "../../../engine/document/document-data.ts";
import type { EditorSessionData } from "../../../editor/sessions/editor-session.ts";
import type { SpatialSessionState } from "../../../editor/sessions/spatial-session.ts";
import type { PreviewRegistry } from "../../../editor/sessions/transform-preview.ts";
import type {
  AuthoringPatch,
  DocumentHistory,
  DocumentPatch,
} from "../../history/document-history.ts";
import type {
  StorageErrorCode,
  StorageFailure,
} from "../../../infrastructure/storage/storage-result.ts";

/** Categorias de filas de ID injetadas pelo host (determinísticas em teste, UUID no produto). */
export type IdentifierCategory =
  "document" | "object" | "geometry" | "session" | "historyEntry" | "event" | "preview";

/**
 * Contexto de mutação: estado atual somente-leitura + gerador de IDs do host.
 * Handlers são puros — propõem mudança, nunca mutam documento/sessão/histórico.
 * `document` é null apenas para project.create sem documento anterior.
 * `clientIdentifier`/`generation`/`previews` escopam tokens de preview (MIX-006).
 */
export interface MutationContext {
  readonly document: DocumentSnapshot | null;
  readonly session: EditorSessionData;
  readonly history: DocumentHistory;
  readonly createIdentifier: (category: IdentifierCategory) => string;
  readonly clientIdentifier: string;
  readonly generation: number;
  readonly previews: PreviewRegistry;
  readonly spatial?: SpatialSessionState;
}

/**
 * Resultado discriminado da operação pura (dispatcher-and-transactions §Pipeline 5).
 * authoring: patch + output (dispatcher empilha Undo, +1 revision).
 * noChange: idempotência/no-op (sem revision/history/redo).
 * lifecycle: substituição de documento (project.create/open; nova geração). create omite
 *   savedRevision/dirty/checkpointDigest → revision 0, dirty true, sem checkpoint; open
 *   carrega a revision salva do arquivo, dirty false e o digest do checkpoint estabelecido.
 * checkpoint: save confirmado/downloadInitiated — registra checkpoint sem substituir o
 *   documento nem incrementar revision (project.save).
 * history: undo/redo (patch a aplicar + stacks propostas; +1 revision, sem nova entrada).
 * session: sessão proposta (selection.set, view.*; zero mudança autoral; ChangeSet só se a
 *   seleção mudar).
 * preview: registry de tokens proposto (tool.begin/update/cancel; efêmero, sem evento).
 * `consumePreviewIdentifier` (authoring/noChange): tool.commit consome o token uma vez
 * somente quando o commit tem sucesso (applied/noChange); rejeição preserva o token.
 */
export type MutationOutcome =
  | {
      readonly success: true;
      readonly kind: "authoring";
      readonly patch: AuthoringPatch;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
      readonly consumePreviewIdentifier?: string;
    }
  | {
      readonly success: true;
      readonly kind: "noChange";
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
      readonly consumePreviewIdentifier?: string;
    }
  | {
      readonly success: true;
      readonly kind: "lifecycle";
      readonly document: DocumentData;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
      /** open: revision salva do arquivo; create omite → 0. */
      readonly savedRevision?: number;
      /** open: dirty false (checkpoint estabelecido); create omite → true. */
      readonly dirty?: boolean;
      /** open: digest do checkpoint salvo; create omite → sem checkpoint. */
      readonly checkpointDigest?: string;
    }
  | {
      readonly success: true;
      readonly kind: "checkpoint";
      readonly savedRevision: number;
      readonly contentDigest: string;
      readonly durability: "confirmed" | "downloadInitiated";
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
      readonly success: true;
      readonly kind: "session";
      readonly session: EditorSessionData;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: true;
      readonly kind: "spatial";
      readonly spatial: SpatialSessionState;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: true;
      readonly kind: "preview";
      readonly previews: PreviewRegistry;
      readonly output: JsonObject;
      readonly diagnostics: readonly CommandDiagnostic[];
    }
  | {
      readonly success: false;
      readonly code: DiagnosticCode;
      readonly diagnostics: readonly CommandDiagnostic[];
    };

export type MutationHandler = (context: MutationContext, input: unknown) => MutationOutcome;

/**
 * Handler de I/O externo assíncrono (project.save/open): lê/escreve via ports e propõe
 * outcome; o dispatcher é o único escritor e resolve o commit após o await, revalidando
 * o target capturado antes do staging. Requer `dispatchAsync` (nunca a entrada síncrona).
 */
export type AsyncMutationHandler = (
  context: MutationContext,
  input: unknown,
) => Promise<MutationOutcome>;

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

/**
 * Tradução de falha de storage/codec para outcome de comando (fronteira de I/O).
 * Arquivo hostil/corrompido → INVALID_DOCUMENT; versão futura → UNSUPPORTED_SCHEMA_VERSION;
 * limite → RESOURCE_LIMIT; IO/permission/not-found preservam o código canônico.
 */
const STORAGE_TO_DIAGNOSTIC_CODE: Readonly<Record<StorageErrorCode, DiagnosticCode>> = {
  INVALID_INPUT: "INVALID_INPUT",
  INVALID_ARCHIVE: "INVALID_DOCUMENT",
  UNSAFE_ENTRY: "INVALID_DOCUMENT",
  LIMIT_EXCEEDED: "RESOURCE_LIMIT",
  UNSUPPORTED_SCHEMA_VERSION: "UNSUPPORTED_SCHEMA_VERSION",
  INVALID_MANIFEST: "INVALID_DOCUMENT",
  CHECKSUM_MISMATCH: "INVALID_DOCUMENT",
  INVALID_DOCUMENT: "INVALID_DOCUMENT",
  IO_ERROR: "IO_ERROR",
  NOT_FOUND: "NOT_FOUND",
  PERMISSION_DENIED: "PERMISSION_DENIED",
};

export function storageFailureOutcome(failure: StorageFailure): MutationOutcome {
  return mutationFailure(
    STORAGE_TO_DIAGNOSTIC_CODE[failure.code],
    failure.message,
    failure.fieldPath,
  );
}
