import type { CommandRegistry } from "../application/commands/command-registry.ts";
import { isRecord } from "../engine/mathematics/value-guards.ts";

/** Rejeição de kind do adapter (CLI/MCP chamam a mesma regra — MIX-009). */
export interface KindGateRejection {
  readonly code: "INVALID_INPUT";
  readonly message: string;
}

/**
 * Gate de kind compartilhado: descriptor de query não passa por execute e vice-versa
 * (read-only não é burlável). JSON malformado ou sem commandIdentifier devolve null —
 * o próprio dispatcher rejeita com INVALID_INPUT canônico (autoridade única).
 */
export function kindGate(
  registry: CommandRegistry,
  requestText: string,
  allowedKind: "command" | "query",
): KindGateRejection | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(requestText);
  } catch {
    // JSON malformado é rejeitado pelo próprio dispatcher (INVALID_INPUT canônico).
    return null;
  }
  if (!isRecord(parsed) || typeof parsed.commandIdentifier !== "string") {
    return null;
  }
  const entry = registry.resolve(parsed.commandIdentifier);
  if (entry === null || entry.descriptor.kind === allowedKind) {
    return null;
  }
  return {
    code: "INVALID_INPUT",
    message: `descriptor "${parsed.commandIdentifier}" é ${entry.descriptor.kind}; commands ${allowedKind === "command" ? "execute" : "query"} só aceita ${allowedKind}.`,
  };
}
