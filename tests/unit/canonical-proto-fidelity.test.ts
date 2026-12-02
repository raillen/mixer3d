import { describe, expect, it } from "vitest";
import { canonicalJsonString } from "../../src/application/transactions/canonical-json-string.ts";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import type { DocumentData } from "../../src/engine/document/document-data.ts";

/**
 * Regressão MIX-005-F02: chave própria "__proto__" deve sobreviver à canonicalização
 * (Object.fromEntries define own property, não o setter de Object.prototype). Sem o fix,
 * payloads diferindo apenas por __proto__ colapsavam → fingerprint não injetivo.
 */
describe("canonicalização preserva chave própria __proto__ (F02)", () => {
  it("canonicalJsonString: payloads diferindo só por __proto__ produzem strings DIFERENTES", () => {
    const withProto: unknown = JSON.parse('{"__proto__":{"x":1},"name":"Cube"}');
    const withoutProto: unknown = JSON.parse('{"name":"Cube"}');
    const a = canonicalJsonString(withProto);
    const b = canonicalJsonString(withoutProto);
    expect(a).not.toBe(b);
    expect(a).toContain('"__proto__"');
    expect(b).not.toContain('"__proto__"');
  });

  it("canonicalJsonString: __proto__ próprio aninhado também sobrevive", () => {
    const nested: unknown = JSON.parse('{"outer":{"__proto__":{"y":2},"z":3}}');
    const canonical = canonicalJsonString(nested);
    expect(canonical).toContain('"__proto__"');
    const reparsed = JSON.parse(canonical) as Record<string, unknown>;
    const outer = reparsed.outer as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(outer, "__proto__")).toBe(true);
  });

  it("engine canonicalJson (D2 uniforme): __proto__ próprio permanece own property no output", () => {
    // Documento válido nunca contém __proto__; aqui exercita-se a fidelidade do serializador.
    const document = JSON.parse(
      '{"__proto__":{"injected":true},"geometries":[],"identifier":"document-001","name":"Foundation cube","objects":[],"schemaVersion":1,"units":"meters"}',
    ) as DocumentData;
    const canonical = canonicalJson(document);
    expect(canonical).toContain('"__proto__"');
    const reparsed = JSON.parse(canonical) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(reparsed, "__proto__")).toBe(true);
    const protoValue = Object.getOwnPropertyDescriptor(reparsed, "__proto__")?.value as unknown;
    expect(protoValue).toEqual({ injected: true });
  });

  it("chave __proto__ não polui o prototype global (efeito confinado ao record local)", () => {
    const payload: unknown = JSON.parse('{"__proto__":{"polluted":true},"a":1}');
    canonicalJsonString(payload);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, "polluted")).toBe(false);
  });
});
