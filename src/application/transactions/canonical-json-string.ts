import { isRecord } from "../../engine/mathematics/value-guards.ts";

/**
 * Canonicalização D2 (MIX-003) para valores JSON arbitrários — envelope, patch e
 * response — usada como autoridade única de fingerprint e byte cost (ADR-004).
 * Regras: chaves de record ordenadas por code unit, arrays preservam ordem, `-0`
 * vira `0` pelo próprio JSON.stringify, sem arredondamento e sem newline.
 *
 * Diferença deliberada para `engine/document/canonical-json.ts`: aquele reordena
 * os arrays `objects`/`geometries` por identifier (regra específica de DocumentData);
 * envelope/patch/response não têm arrays de recursos, então a ordenação por identifier
 * não se aplica. O digest de conteúdo autoral continua usando canonicalJson do engine.
 */
export function canonicalJsonString(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

/** Bytes UTF-8 do JSON canônico; TextEncoder é global em Node e browser. */
export function canonicalByteLength(value: unknown): number {
  return new TextEncoder().encode(canonicalJsonString(value)).length;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    const elements: readonly unknown[] = value;
    return elements.map(sortValue);
  }
  if (isRecord(value)) {
    // Object.fromEntries define own properties (não o setter __proto__): chave "__proto__"
    // própria sobrevive à serialização, mantendo o fingerprint injetivo (MIX-005-F02).
    const entries = Object.keys(value)
      .sort()
      .map((key) => [key, sortValue(value[key])] as const);
    return Object.fromEntries(entries);
  }
  return value;
}
