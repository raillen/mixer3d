import type { CommandResponse } from "./command-response.ts";
import { canonicalByteLength } from "./canonical-json-string.ts";

/** Limites vinculantes ADR-004: 1.024 entradas E 4 MiB de responses canônicas (o que vier primeiro). */
export interface DedupLimits {
  readonly entryCap: number;
  readonly byteBudget: number;
}

export const DEDUP_ENTRY_CAP = 1024;
export const DEDUP_BYTE_BUDGET = 4 * 1024 * 1024;
export const DEFAULT_DEDUP_LIMITS: DedupLimits = {
  entryCap: DEDUP_ENTRY_CAP,
  byteBudget: DEDUP_BYTE_BUDGET,
};

interface CacheEntry {
  readonly fingerprint: string;
  readonly generation: number;
  readonly response: CommandResponse;
  readonly byteCost: number;
}

export type CacheLookup =
  | { readonly kind: "miss" }
  | { readonly kind: "hit"; readonly response: CommandResponse }
  | { readonly kind: "divergentPayload" }
  | { readonly kind: "staleGeneration" };

export interface RequestCache {
  readonly lookup: (
    clientIdentifier: string,
    requestIdentifier: string,
    fingerprint: string,
    generation: number,
  ) => CacheLookup;
  readonly store: (
    clientIdentifier: string,
    requestIdentifier: string,
    fingerprint: string,
    generation: number,
    response: CommandResponse,
  ) => void;
  readonly size: () => number;
}

/**
 * Cache de dedup LRU por cliente autenticado + requestIdentifier + fingerprint + geração.
 * Fingerprint = canonicalJson do envelope (ADR-004, sem hash). Eviction por contagem E bytes.
 * Geração: create/open torna a geração anterior não-replayável — entrada de geração antiga
 * é rejeitada (staleGeneration) sem reexecutar ação externa; entradas permanecem limitadas por
 * LRU. Pós-eviction: miss → reexecução (cliente não presume idempotência). Queries não cacheiam.
 */
export function createRequestCache(limits: DedupLimits = DEFAULT_DEDUP_LIMITS): RequestCache {
  // Map preserva ordem de inserção = recência LRU; hit move a entrada para o fim.
  const entries = new Map<string, CacheEntry>();
  let totalBytes = 0;

  function evict(): void {
    while (entries.size > limits.entryCap || totalBytes > limits.byteBudget) {
      const oldest = entries.keys().next();
      if (oldest.done === true) {
        return;
      }
      const entry = entries.get(oldest.value);
      if (entry !== undefined) {
        totalBytes -= entry.byteCost;
      }
      entries.delete(oldest.value);
    }
  }

  return {
    lookup(clientIdentifier, requestIdentifier, fingerprint, generation) {
      const key = cacheKey(clientIdentifier, requestIdentifier);
      const entry = entries.get(key);
      if (entry === undefined) {
        return { kind: "miss" };
      }
      if (entry.fingerprint !== fingerprint) {
        return { kind: "divergentPayload" };
      }
      if (entry.generation !== generation) {
        return { kind: "staleGeneration" };
      }
      entries.delete(key);
      entries.set(key, entry);
      return { kind: "hit", response: entry.response };
    },
    store(clientIdentifier, requestIdentifier, fingerprint, generation, response) {
      const key = cacheKey(clientIdentifier, requestIdentifier);
      const previous = entries.get(key);
      if (previous !== undefined) {
        totalBytes -= previous.byteCost;
        entries.delete(key);
      }
      const byteCost = canonicalByteLength(response);
      entries.set(key, { fingerprint, generation, response, byteCost });
      totalBytes += byteCost;
      evict();
    },
    size() {
      return entries.size;
    },
  };
}

/** Chave composta sem colisão: JSON array escapa quaisquer caracteres dos identifiers. */
function cacheKey(clientIdentifier: string, requestIdentifier: string): string {
  return JSON.stringify([clientIdentifier, requestIdentifier]);
}
