import fixture from "../../docs/10-contracts/fixtures/document-v1.json";
import type {
  DocumentData,
  PrimitiveGeometry,
  SceneObject,
} from "../../src/engine/document/document-data.ts";
import type { MathematicsResult } from "../../src/engine/mathematics/result.ts";
import { validateDocumentData } from "../../src/engine/validation/validate-document-data.ts";

/** Acesso aos casos do golden fixture sem adaptar os resultados esperados. */
export function findValidCase(identifier: string) {
  const testCase = fixture.validCases.find((candidate) => candidate.identifier === identifier);
  if (testCase === undefined) {
    throw new Error(`Caso válido "${identifier}" ausente no fixture.`);
  }
  return testCase;
}

export function expectSuccess<Value>(result: MathematicsResult<Value>): Value {
  if (!result.success) {
    throw new Error(`${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

export function expectValidDocument(input: unknown): DocumentData {
  const result = validateDocumentData(input);
  if (!result.success) {
    throw new Error(`${result.code} em ${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

export function expectSingleObject(document: DocumentData): SceneObject {
  const object = document.objects[0];
  if (object === undefined) {
    throw new Error("Documento de teste deve ter ao menos um objeto.");
  }
  return object;
}

export function expectSingleGeometry(document: DocumentData): PrimitiveGeometry {
  const geometry = document.geometries[0];
  if (geometry?.kind !== "primitive") {
    throw new Error("Documento de teste deve ter ao menos uma geometria primitiva.");
  }
  return geometry;
}
