import type { CommandDiagnostic } from "../../application/commands/command-validation.ts";
import type { CommandResponse } from "../../application/transactions/command-response.ts";

/**
 * Exit codes do contrato automation-and-evidence.md §CLI:
 * 0 success/noChange/ok; 2 invalid input/contract; 3 rejected business/permission/stale;
 * 4 IO/internal; 5 cancelled.
 */
export const CLI_EXIT_SUCCESS = 0;
export const CLI_EXIT_INVALID_INPUT = 2;
export const CLI_EXIT_REJECTED = 3;
export const CLI_EXIT_INTERNAL = 4;
export const CLI_EXIT_CANCELLED = 5;

/** Códigos de diagnóstico que são violação de input/contrato de transporte (exit 2). */
const INPUT_CONTRACT_CODES: ReadonlySet<string> = new Set([
  "INVALID_INPUT",
  "UNKNOWN_COMMAND",
  "UNSUPPORTED_SCHEMA_VERSION",
  "RESOURCE_LIMIT",
  "INVALID_DOCUMENT",
]);

/** Códigos de diagnóstico de IO/falha interna (exit 4). */
const IO_INTERNAL_CODES: ReadonlySet<string> = new Set(["IO_ERROR", "INTERNAL_ERROR"]);

export function exitCodeForDiagnosticCode(code: string): number {
  if (code === "CANCELLED") {
    return CLI_EXIT_CANCELLED;
  }
  if (INPUT_CONTRACT_CODES.has(code)) {
    return CLI_EXIT_INVALID_INPUT;
  }
  if (IO_INTERNAL_CODES.has(code)) {
    return CLI_EXIT_INTERNAL;
  }
  return CLI_EXIT_REJECTED;
}

/** Status do response decide o exit; rejected usa o primeiro diagnóstico (primário). */
export function exitCodeForResponse(response: CommandResponse): number {
  if (response.status !== "rejected" && response.status !== "cancelled") {
    return CLI_EXIT_SUCCESS;
  }
  if (response.status === "cancelled") {
    return CLI_EXIT_CANCELLED;
  }
  const primary: CommandDiagnostic | undefined = response.diagnostics[0];
  return primary === undefined ? CLI_EXIT_REJECTED : exitCodeForDiagnosticCode(primary.code);
}
