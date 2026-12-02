import type { JsonObject } from "../commands/command-descriptor.ts";
import type { CommandDiagnostic } from "../commands/command-validation.ts";

/**
 * Response tipada do envelope (command-envelope.schema.json $defs/response).
 * output somente em ok/applied/noChange; diagnostics sempre array; requestIdentifier
 * echo ou null no transporte. Validada por validateEnvelopeResponse antes de emitir.
 */
export interface CommandResponse {
  readonly requestIdentifier: string | null;
  readonly status: "ok" | "applied" | "noChange" | "rejected" | "cancelled";
  readonly documentRevision: number | null;
  readonly changedIdentifiers: readonly string[];
  readonly diagnostics: readonly CommandDiagnostic[];
  readonly output?: JsonObject;
  readonly historyEntryIdentifier?: string;
}
