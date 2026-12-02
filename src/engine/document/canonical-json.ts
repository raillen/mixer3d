import { isRecord } from "../mathematics/value-guards.ts";
import type { DocumentData } from "./document-data.ts";

/**
 * JSON canônico v0.1: chaves ordenadas por code unit, arrays `objects` e
 * `geometries` ordenados por `identifier`, `-0` normalizado para `0` pelo
 * próprio JSON.stringify, sem arredondamento e sem newline final.
 * Não calcula hash: SHA-256 fica para MIX-007 (isolamento Node/browser).
 */
export function canonicalJson(document: DocumentData): string {
  const ordered = {
    ...document,
    objects: [...document.objects].sort(compareByIdentifier),
    geometries: [...document.geometries].sort(compareByIdentifier),
  };
  return JSON.stringify(sortRecordKeys(ordered));
}

/** Ordenação por code unit (comparação padrão de strings), não por locale. */
function compareByIdentifier(
  left: { readonly identifier: string },
  right: { readonly identifier: string },
): number {
  if (left.identifier < right.identifier) {
    return -1;
  }
  if (left.identifier > right.identifier) {
    return 1;
  }
  return 0;
}

function sortRecordKeys(record: Readonly<Record<string, unknown>>): Record<string, unknown> {
  // Object.fromEntries define own properties (não o setter __proto__): chave "__proto__"
  // própria sobrevive à serialização, mantendo D2 uniforme com canonicalJsonString (MIX-005-F02).
  const entries = Object.keys(record)
    .sort()
    .map((key) => [key, sortValue(record[key])] as const);
  return Object.fromEntries(entries);
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    const elements: readonly unknown[] = value;
    return elements.map(sortValue);
  }
  if (isRecord(value)) {
    return sortRecordKeys(value);
  }
  return value;
}
