import { describe, expect, it } from "vitest";
import documentSchema from "../../docs/10-contracts/document-v1.schema.json";
import fixture from "../../docs/10-contracts/fixtures/document-v1.json";
import { compileSchema } from "../../src/application/commands/schema-validator.ts";
import type { DocumentData } from "../../src/engine/document/document-data.ts";
import { validateDocumentData } from "../../src/engine/validation/validate-document-data.ts";

const documentCheck = compileSchema(documentSchema);

/**
 * Paridade D-M4-6 (drift detection): o espelho manual do MIX-003 cobre estrutura +
 * semântica; cfworker cobre apenas estrutura. Casos semânticos puros são aceitos pelo
 * schema e rejeitados pelo engine por regra documentada — qualquer outra divergência
 * é drift e falha o teste.
 */
const semanticOnlyCases = new Set([
  "missing-geometry",
  "orphan-geometry",
  "duplicate-object-id",
  "cross-resource-id-collision",
  "shared-geometry",
]);

function cubeDocument(): DocumentData {
  const testCase = fixture.validCases.find((candidate) => candidate.identifier === "cube");
  if (testCase === undefined) {
    throw new Error('caso "cube" ausente no fixture document-v1.');
  }
  // Entrada v1 crua (não normalizada): o schema v1 é a autoridade estrutural aqui.
  // O JSON importado é widening; o cast duplo preserva a entrada crua para o schema.
  return testCase.document as unknown as DocumentData;
}

describe("paridade document-v1: cfworker vs validateDocumentData (D-M4-6)", () => {
  it.each(fixture.validCases)("caso válido $identifier: ambos aceitam", (testCase) => {
    expect(documentCheck(testCase.document)).toEqual([]);
    expect(validateDocumentData(testCase.document).success).toBe(true);
  });

  it.each(fixture.invalidCases)(
    "caso inválido $identifier: engine rejeita; schema conforme classificação",
    (testCase) => {
      const engineResult = validateDocumentData(testCase.document);
      expect(engineResult.success).toBe(false);
      if (!engineResult.success) {
        expect(engineResult.code).toBe(testCase.expectedCode);
      }
      const schemaErrors = documentCheck(testCase.document);
      if (semanticOnlyCases.has(testCase.identifier)) {
        // Semântica pura (IDs/referências/exclusividade): schema estrutural aceita.
        expect(schemaErrors).toEqual([]);
      } else {
        // Estrutural (parent não null, propriedade desconhecida, versão futura): schema rejeita.
        expect(schemaErrors.length).toBeGreaterThan(0);
      }
    },
  );

  it("lacuna G10 documentada: NaN passa no type:number do schema mas o engine rejeita", () => {
    const base = cubeDocument();
    const object = base.objects[0];
    expect(object).toBeDefined();
    if (object === undefined) {
      return;
    }
    const nonFinite: DocumentData = {
      ...base,
      objects: [
        {
          ...object,
          transform: { ...object.transform, translation: [Number.NaN, 0, 0] },
        },
      ],
    };
    expect(documentCheck(nonFinite)).toEqual([]);
    expect(validateDocumentData(nonFinite)).toMatchObject({
      success: false,
      code: "INVALID_DOCUMENT",
    });
  });

  it("semântica de norma de quaternion: schema aceita componentes, engine aplica tolerância 1e-6", () => {
    const base = cubeDocument();
    const object = base.objects[0];
    expect(object).toBeDefined();
    if (object === undefined) {
      return;
    }
    const offNorm: DocumentData = {
      ...base,
      objects: [
        {
          ...object,
          transform: { ...object.transform, rotation: [0, 0, 0, 0.99999] },
        },
      ],
    };
    expect(documentCheck(offNorm)).toEqual([]);
    expect(validateDocumentData(offNorm).success).toBe(false);
  });
});
