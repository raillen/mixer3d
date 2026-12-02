import { describe, expect, it } from "vitest";
import envelopeSchema from "../../docs/10-contracts/command-envelope.schema.json";
import documentSchema from "../../docs/10-contracts/document-v1.schema.json";
import commandCatalog from "../../docs/10-contracts/foundation-commands.json";
import { isRecord } from "../../src/engine/mathematics/value-guards.ts";

/**
 * Census guard (débito do review MIX-004, restrição ADR-003/D-M4-1a): nenhum schema de
 * contrato em docs/10-contracts usa $dynamicRef/$dynamicAnchor — o validador
 * @cfworker/json-schema@4.1.7 os ignora silenciosamente, tornando a validação vacuosa.
 */
const FORBIDDEN_KEYWORDS = ["$dynamicRef", "$dynamicAnchor"];

function collectForbiddenKeywords(value: unknown, path: string, found: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((element, index) => {
      collectForbiddenKeywords(element, `${path}/${index}`, found);
    });
    return;
  }
  if (isRecord(value)) {
    for (const [key, element] of Object.entries(value)) {
      if (FORBIDDEN_KEYWORDS.includes(key)) {
        found.push(`${path}/${key}`);
      }
      collectForbiddenKeywords(element, `${path}/${key}`, found);
    }
  }
}

describe("census de keywords proibidas nos schemas de contrato", () => {
  it("command-envelope, document-v1 e foundation-commands não usam $dynamicRef/$dynamicAnchor", () => {
    const schemas: readonly (readonly [string, unknown])[] = [
      ["command-envelope.schema.json", envelopeSchema],
      ["document-v1.schema.json", documentSchema],
      ["foundation-commands.json", commandCatalog],
    ];
    for (const [name, schema] of schemas) {
      const found: string[] = [];
      collectForbiddenKeywords(schema, name, found);
      expect(found, `${name} não deve usar keywords dinâmicas`).toEqual([]);
    }
  });
});
