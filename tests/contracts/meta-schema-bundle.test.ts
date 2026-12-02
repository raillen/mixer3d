import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import bundle from "../../src/application/commands/draft-2020-12-meta-schema.bundle.json";
import documentSchema from "../../docs/10-contracts/document-v1.schema.json";
import envelope from "../../docs/10-contracts/command-envelope.schema.json";
import { checkMetaSchema, compileSchema } from "../../src/application/commands/schema-validator.ts";
import { descriptors } from "./contract-test-helpers.ts";

const ROOT_ID = "https://json-schema.org/draft/2020-12/schema";
const artifactPath = fileURLToPath(
  new URL("../../src/application/commands/draft-2020-12-meta-schema.bundle.json", import.meta.url),
);

/** sha256 do artefato vendorizado registrado na proveniência (command-system.md). */
const ARTIFACT_SHA256 = "0ac349cfa622fd4065345393b30ab10042ff6be4f97af30f13c2e1147cf6ad0b";

const vocabularyNames = [
  "core",
  "applicator",
  "unevaluated",
  "validation",
  "meta-data",
  "format-annotation",
  "content",
];

/** Schemas inválidos que o meta-schema vendorizado deve rejeitar (D-M4-1 + controle D-M4-1a). */
const malformedSchemas: readonly (readonly [string, unknown])[] = [
  ["type malformado", { type: "nonsense" }],
  ["minimum string", { type: "number", minimum: "0" }],
  ["$ref não string", { $ref: 42 }],
  ["properties aninhado malformado", { type: "object", properties: { x: { type: "nonsense" } } }],
  ["$defs com conteúdo malformado", { $defs: { bad: { type: "nonsense" } } }],
  ["items malformado", { type: "array", items: { minimum: "0" } }],
  ["if malformado", { if: { type: "nonsense" } }],
  ["additionalProperties malformado", { additionalProperties: { type: "nonsense" } }],
  ["contentSchema malformado", { contentSchema: { type: "nonsense" } }],
  ["unevaluatedItems malformado", { unevaluatedItems: { type: "nonsense" } }],
  ["$id fora do formato uri", { $id: "not a uri" }],
  ["required não array de strings", { required: "name" }],
  ["maxItems negativo", { maxItems: -1 }],
];

function countDynamicRefUsages(node: unknown): number {
  if (Array.isArray(node)) {
    return node.reduce((total: number, element) => total + countDynamicRefUsages(element), 0);
  }
  if (node === null || typeof node !== "object") {
    return 0;
  }
  const record = node as Record<string, unknown>;
  const own = record.$dynamicRef === "#meta" ? 1 : 0;
  return Object.values(record).reduce(
    (total: number, value) => total + countDynamicRefUsages(value),
    own,
  );
}

/**
 * Controle permanente D-M4-1a: reconstrói o bundle SEM a transformação
 * ($ref à raiz → $dynamicRef "#meta") e demonstra a vacuidade do validador 4.1.7,
 * que ignora $dynamicRef. Se este teste falhar, a transformação deixou de ser
 * load-bearing ou a biblioteca mudou — reavaliar ADR-003.
 */
function untransformedBundle(): Record<string, unknown> {
  const clone: Record<string, unknown> = structuredClone(bundle);
  let reversions = 0;
  function revert(node: unknown): void {
    if (Array.isArray(node)) {
      node.forEach(revert);
      return;
    }
    if (node === null || typeof node !== "object") {
      return;
    }
    const record = node as Record<string, unknown>;
    if (record.$ref === ROOT_ID) {
      delete record.$ref;
      record.$dynamicRef = "#meta";
      reversions += 1;
    }
    Object.values(record).forEach(revert);
  }
  revert(clone);
  expect(reversions).toBe(18);
  return clone;
}

describe("meta-schema Draft 2020-12 vendorizado (D-M4-1/D-M4-1a)", () => {
  it("artefato pinned por sha256 e estrutura do bundle íntegra", () => {
    const digest = createHash("sha256").update(readFileSync(artifactPath)).digest("hex");
    expect(digest).toBe(ARTIFACT_SHA256);
    expect(bundle.$id).toBe(ROOT_ID);
    expect(bundle.$dynamicAnchor).toBe("meta");
    expect(Object.keys(bundle.$defs).sort()).toEqual([...vocabularyNames].sort());
    expect(countDynamicRefUsages(bundle)).toBe(0);
    for (const name of vocabularyNames) {
      const vocabulary = bundle.$defs[name as keyof typeof bundle.$defs];
      expect(vocabulary.$id).toBe(`https://json-schema.org/draft/2020-12/meta/${name}`);
    }
  });

  it("auto-validação: o bundle é válido contra si mesmo (somente como raiz)", () => {
    expect(checkMetaSchema(bundle)).toEqual([]);
  });

  it("aceita os 36 schemas canônicos, o envelope e document-v1", () => {
    for (const descriptor of descriptors) {
      expect(checkMetaSchema(descriptor.inputSchema)).toEqual([]);
      expect(checkMetaSchema(descriptor.outputSchema)).toEqual([]);
    }
    expect(checkMetaSchema(envelope)).toEqual([]);
    expect(checkMetaSchema(documentSchema)).toEqual([]);
    expect(checkMetaSchema(true)).toEqual([]);
    expect(checkMetaSchema(false)).toEqual([]);
  });

  it.each(malformedSchemas)("rejeita schema inválido: %s", (_name, schema) => {
    expect(checkMetaSchema(schema).length).toBeGreaterThan(0);
  });

  it("controle de vacuidade: sem D-M4-1a o 4.1.7 ignora $dynamicRef e aceita schemas inválidos", () => {
    const control = compileSchema(untransformedBundle());
    // O bundle transformado rejeita todos; o não transformado aceita (vacuidade demonstrada).
    for (const [name, schema] of malformedSchemas.slice(3, 10)) {
      expect(checkMetaSchema(schema).length).toBeGreaterThan(0);
      expect(control(schema)).toEqual([]);
      expect(name.length).toBeGreaterThan(0);
    }
  });

  it("$ref interno resolvável é aceito; quebrado é detectado pela checagem de refs", () => {
    const withDefs = {
      type: "object",
      properties: { value: { $ref: "#/$defs/text" } },
      $defs: { text: { type: "string", minLength: 1 } },
    };
    expect(checkMetaSchema(withDefs)).toEqual([]);
    const check = compileSchema(withDefs);
    expect(check({ value: "ok" })).toEqual([]);
    expect(check({ value: "" }).length).toBeGreaterThan(0);
    expect(check({ value: 42 }).length).toBeGreaterThan(0);
  });
});
