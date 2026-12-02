import { describe, expect, it } from "vitest";
import {
  createRequestCache,
  DEDUP_BYTE_BUDGET,
  DEDUP_ENTRY_CAP,
} from "../../src/application/transactions/request-cache.ts";
import { canonicalByteLength } from "../../src/application/transactions/canonical-json-string.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";

function response(requestIdentifier: string, marker = "x"): CommandResponse {
  return {
    requestIdentifier,
    status: "applied",
    documentRevision: 1,
    changedIdentifiers: [],
    diagnostics: [],
    output: { marker },
  };
}

const HUGE = { entryCap: 10_000, byteBudget: 64 * 1024 * 1024 };

describe("cache de dedup (ADR-004): fingerprint, geração, LRU e eviction", () => {
  it("defaults vinculantes: 1024 entradas e 4 MiB", () => {
    expect(DEDUP_ENTRY_CAP).toBe(1024);
    expect(DEDUP_BYTE_BUDGET).toBe(4 * 1024 * 1024);
  });

  it("retry exato (cliente+requestId+fingerprint+geração) → hit com mesmo response", () => {
    const cache = createRequestCache(HUGE);
    const stored = response("transform");
    cache.store("owner", "transform", "fingerprint-a", 1, stored);
    const lookup = cache.lookup("owner", "transform", "fingerprint-a", 1);
    expect(lookup.kind).toBe("hit");
    if (lookup.kind === "hit") {
      expect(lookup.response).toEqual(stored);
    }
  });

  it("payload divergente com mesmo requestIdentifier → divergentPayload (INVALID_INPUT)", () => {
    const cache = createRequestCache(HUGE);
    cache.store("owner", "transform", "fingerprint-a", 1, response("transform"));
    expect(cache.lookup("owner", "transform", "fingerprint-b", 1).kind).toBe("divergentPayload");
  });

  it("geração anterior → staleGeneration sem reexecutar; geração atual → hit", () => {
    const cache = createRequestCache(HUGE);
    cache.store("owner", "create", "fingerprint-a", 1, response("create"));
    expect(cache.lookup("owner", "create", "fingerprint-a", 2).kind).toBe("staleGeneration");
    expect(cache.lookup("owner", "create", "fingerprint-a", 1).kind).toBe("hit");
  });

  it("cliente diferente ou requestId desconhecido → miss (partição por cliente)", () => {
    const cache = createRequestCache(HUGE);
    cache.store("owner", "transform", "fingerprint-a", 1, response("transform"));
    expect(cache.lookup("readOnly", "transform", "fingerprint-a", 1).kind).toBe("miss");
    expect(cache.lookup("owner", "outro", "fingerprint-a", 1).kind).toBe("miss");
  });

  it("eviction por contagem: cap 2, terceira entrada evicta a mais antiga (miss pós-eviction)", () => {
    const cache = createRequestCache({ entryCap: 2, byteBudget: HUGE.byteBudget });
    cache.store("owner", "a", "fa", 1, response("a"));
    cache.store("owner", "b", "fb", 1, response("b"));
    cache.store("owner", "c", "fc", 1, response("c"));
    expect(cache.size()).toBe(2);
    expect(cache.lookup("owner", "a", "fa", 1).kind).toBe("miss");
    expect(cache.lookup("owner", "b", "fb", 1).kind).toBe("hit");
    expect(cache.lookup("owner", "c", "fc", 1).kind).toBe("hit");
  });

  it("eviction por bytes: orçamento atingido primeiro evicta mesmo abaixo do cap de contagem", () => {
    const first = response("a");
    const second = response("b");
    const budget = canonicalByteLength(first) + canonicalByteLength(second) - 1;
    const cache = createRequestCache({ entryCap: 1000, byteBudget: budget });
    cache.store("owner", "a", "fa", 1, first);
    cache.store("owner", "b", "fb", 1, second);
    expect(cache.size()).toBe(1);
    expect(cache.lookup("owner", "a", "fa", 1).kind).toBe("miss");
    expect(cache.lookup("owner", "b", "fb", 1).kind).toBe("hit");
  });

  it("LRU: hit renova recência; eviction remove o menos recentemente usado", () => {
    const cache = createRequestCache({ entryCap: 2, byteBudget: HUGE.byteBudget });
    cache.store("owner", "a", "fa", 1, response("a"));
    cache.store("owner", "b", "fb", 1, response("b"));
    expect(cache.lookup("owner", "a", "fa", 1).kind).toBe("hit");
    cache.store("owner", "c", "fc", 1, response("c"));
    expect(cache.lookup("owner", "b", "fb", 1).kind).toBe("miss");
    expect(cache.lookup("owner", "a", "fa", 1).kind).toBe("hit");
  });

  it("cabe exatamente no orçamento de bytes; excede por 1 byte → eviction", () => {
    const first = response("a");
    const second = response("b");
    const exact = canonicalByteLength(first) + canonicalByteLength(second);
    const fits = createRequestCache({ entryCap: 1000, byteBudget: exact });
    fits.store("owner", "a", "fa", 1, first);
    fits.store("owner", "b", "fb", 1, second);
    expect(fits.size()).toBe(2);
    const exceeds = createRequestCache({ entryCap: 1000, byteBudget: exact - 1 });
    exceeds.store("owner", "a", "fa", 1, first);
    exceeds.store("owner", "b", "fb", 1, second);
    expect(exceeds.size()).toBe(1);
  });
});
