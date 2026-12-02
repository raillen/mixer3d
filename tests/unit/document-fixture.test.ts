import { describe, expect, it } from "vitest";
import fixture from "../../docs/10-contracts/fixtures/document-v1.json";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import type {
  DocumentData,
  ObjectTransform,
  PrimitiveGeometry,
  SceneObject,
} from "../../src/engine/document/document-data.ts";
import type { Vector3 } from "../../src/engine/mathematics/vector3.ts";
import { validateDocumentData } from "../../src/engine/validation/validate-document-data.ts";
import {
  expectSingleGeometry,
  expectSingleObject,
  expectValidDocument,
  findValidCase,
} from "./document-fixture-cases.ts";

function cubeDocument(): DocumentData {
  return expectValidDocument(findValidCase("cube").document);
}

function cubeWithTransform(transform: ObjectTransform): DocumentData {
  const base = cubeDocument();
  return { ...base, objects: [{ ...expectSingleObject(base), transform }] };
}

function cubeWithDimensions(dimensions: Vector3): DocumentData {
  const base = cubeDocument();
  const geometry = expectSingleGeometry(base);
  return {
    ...base,
    geometries: [{ ...geometry, recipe: { ...geometry.recipe, dimensions } }],
  };
}

function makeSceneObject(identifier: string, geometryIdentifier: string): SceneObject {
  return {
    identifier,
    name: "Cube",
    geometryIdentifier,
    parentIdentifier: null,
    transform: { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
  };
}

function makePrimitiveGeometry(identifier: string): PrimitiveGeometry {
  return { identifier, kind: "primitive", recipe: { kind: "cube", dimensions: [1, 1, 1] } };
}

function makeDocument(
  objects: readonly SceneObject[],
  geometries: readonly PrimitiveGeometry[],
): DocumentData {
  return {
    schemaVersion: 1,
    identifier: "document-001",
    name: "Foundation cube",
    units: "meters",
    objects,
    geometries,
  };
}

describe("golden fixture document-v1", () => {
  it.each(fixture.validCases)("canonicaliza exatamente o caso válido: $identifier", (testCase) => {
    const document = expectValidDocument(testCase.document);
    expect(canonicalJson(document)).toBe(testCase.canonicalJson);
  });

  it.each(fixture.invalidCases)("rejeita o caso inválido: $identifier", (testCase) => {
    const result = validateDocumentData(testCase.document);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe(testCase.expectedCode);
      expect(result.fieldPath.length).toBeGreaterThan(0);
      expect(result.message.length).toBeGreaterThan(0);
    }
  });

  it("reordenar propriedades não muda canonicalJson", () => {
    const base = cubeDocument();
    const object = expectSingleObject(base);
    const geometry = expectSingleGeometry(base);
    // Mesmos dados, ordem de inserção das chaves invertida em todos os níveis.
    const reordered: DocumentData = {
      units: base.units,
      schemaVersion: base.schemaVersion,
      objects: [
        {
          visible: object.visible,
          transform: {
            scale: [...object.transform.scale],
            rotation: [...object.transform.rotation],
            translation: [...object.transform.translation],
          },
          parentIdentifier: object.parentIdentifier,
          name: object.name,
          locked: object.locked,
          identifier: object.identifier,
          geometryIdentifier: object.geometryIdentifier,
        },
      ],
      name: base.name,
      identifier: base.identifier,
      geometries: [
        {
          recipe: { dimensions: [...geometry.recipe.dimensions], kind: geometry.recipe.kind },
          kind: geometry.kind,
          identifier: geometry.identifier,
        },
      ],
    };
    expect(canonicalJson(reordered)).toBe(findValidCase("cube").canonicalJson);
  });

  it("reordenar arrays objects/geometries não muda canonicalJson", () => {
    const firstObject = makeSceneObject("object-001", "geometry-001");
    const secondObject = makeSceneObject("object-002", "geometry-002");
    const firstGeometry = makePrimitiveGeometry("geometry-001");
    const secondGeometry = makePrimitiveGeometry("geometry-002");
    const shuffled = makeDocument([secondObject, firstObject], [secondGeometry, firstGeometry]);
    const sorted = makeDocument([firstObject, secondObject], [firstGeometry, secondGeometry]);

    expect(validateDocumentData(shuffled).success).toBe(true);
    const canonical = canonicalJson(shuffled);
    expect(canonical).toBe(canonicalJson(sorted));
    expect(canonical.indexOf("object-001")).toBeLessThan(canonical.indexOf("object-002"));
    expect(canonical.indexOf("geometry-001")).toBeLessThan(canonical.indexOf("geometry-002"));
  });

  it("normaliza -0 para 0 e não arredonda valores", () => {
    const base = cubeDocument();
    const negativeZero: DocumentData = {
      ...base,
      objects: [
        {
          ...expectSingleObject(base),
          transform: { ...expectSingleObject(base).transform, translation: [-0, 0, 0] },
        },
      ],
    };
    expect(canonicalJson(negativeZero)).toBe(findValidCase("cube").canonicalJson);
    expect(canonicalJson(negativeZero)).toContain('"translation":[0,0,0]');

    const precise = cubeWithTransform({
      translation: [0.123456789012345, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    expect(canonicalJson(precise)).toContain("0.123456789012345");
  });

  it("rejeita valores não finitos", () => {
    const identityRotation: ObjectTransform["rotation"] = [0, 0, 0, 1];
    const nonFiniteCases: readonly DocumentData[] = [
      cubeWithTransform({
        translation: [Number.NaN, 0, 0],
        rotation: identityRotation,
        scale: [1, 1, 1],
      }),
      cubeWithTransform({
        translation: [Number.NEGATIVE_INFINITY, 0, 0],
        rotation: identityRotation,
        scale: [1, 1, 1],
      }),
      cubeWithTransform({
        translation: [0, 0, 0],
        rotation: identityRotation,
        scale: [Number.POSITIVE_INFINITY, 1, 1],
      }),
      cubeWithTransform({
        translation: [0, 0, 0],
        rotation: [Number.NaN, 0, 0, 1],
        scale: [1, 1, 1],
      }),
      cubeWithDimensions([Number.NaN, 1, 1]),
      cubeWithDimensions([Number.POSITIVE_INFINITY, 1, 1]),
    ];
    for (const variant of nonFiniteCases) {
      expect(validateDocumentData(variant)).toMatchObject({
        success: false,
        code: "INVALID_DOCUMENT",
      });
    }
  });

  it("aplica limites de autoria e tolerância de quaternion do schema", () => {
    const atLimit = cubeWithTransform({
      translation: [1_000_000, -1_000_000, 0],
      rotation: [0, 0, 0, 1],
      scale: [1_000_000, 1, 1],
    });
    expect(validateDocumentData(atLimit).success).toBe(true);
    expect(validateDocumentData(cubeWithDimensions([1_000_000, 1, 1])).success).toBe(true);

    const rejected: readonly DocumentData[] = [
      cubeWithTransform({
        translation: [1_000_001, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
      }),
      cubeWithTransform({ translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [0, 1, 1] }),
      cubeWithTransform({ translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [-1, 1, 1] }),
      cubeWithTransform({ translation: [0, 0, 0], rotation: [0, 0, 0, 1.5], scale: [1, 1, 1] }),
      cubeWithTransform({ translation: [0, 0, 0], rotation: [0, 0, 0, 0.5], scale: [1, 1, 1] }),
      // Norma fora da tolerância 1e-6 (desvio 1e-5).
      cubeWithTransform({
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 0.99999],
        scale: [1, 1, 1],
      }),
      cubeWithDimensions([0, 1, 1]),
      cubeWithDimensions([1_000_001, 1, 1]),
    ];
    for (const variant of rejected) {
      expect(validateDocumentData(variant)).toMatchObject({
        success: false,
        code: "INVALID_DOCUMENT",
      });
    }

    // Desvio de norma 1e-7 continua dentro da tolerância semântica.
    const withinTolerance = cubeWithTransform({
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 0.9999999],
      scale: [1, 1, 1],
    });
    expect(validateDocumentData(withinTolerance).success).toBe(true);
  });

  it("rejeita tipos errados, campos ausentes e propriedades desconhecidas", () => {
    const base = cubeDocument();
    const object = expectSingleObject(base);
    const variants: readonly unknown[] = [
      { ...base, objects: [{ ...object, visible: "yes" }] },
      { ...base, objects: [{ ...object, locked: 1 }] },
      { ...base, objects: [{ ...object, extra: true }] },
      { ...base, objects: [{ ...object, transform: { ...object.transform, extra: 1 } }] },
      {
        ...base,
        geometries: [
          {
            identifier: "geometry-001",
            kind: "primitive",
            recipe: { kind: "cube", dimensions: [1, 1, 1], extra: 1 },
          },
        ],
      },
      {
        ...base,
        objects: [
          {
            identifier: object.identifier,
            name: object.name,
            geometryIdentifier: object.geometryIdentifier,
            parentIdentifier: null,
            transform: object.transform,
            visible: true,
          },
        ],
      },
      { ...base, objects: [null] },
      { ...base, geometries: "geometry-001" },
      null,
      42,
      [],
      "document",
    ];
    for (const variant of variants) {
      expect(validateDocumentData(variant)).toMatchObject({
        success: false,
        code: "INVALID_DOCUMENT",
      });
    }
  });

  it("aplica comprimentos de texto e maxItems do schema", () => {
    const base = cubeDocument();
    expect(validateDocumentData({ ...base, name: "" })).toMatchObject({
      success: false,
      code: "INVALID_DOCUMENT",
      fieldPath: "name",
    });
    expect(validateDocumentData({ ...base, name: "a".repeat(129) }).success).toBe(false);
    expect(validateDocumentData({ ...base, name: "a".repeat(128) }).success).toBe(true);
    expect(validateDocumentData({ ...base, identifier: "" }).success).toBe(false);
    expect(validateDocumentData({ ...base, identifier: "a".repeat(129) }).success).toBe(false);

    const oversized: unknown = {
      ...base,
      objects: Array.from({ length: 10_001 }, () => null),
    };
    expect(validateDocumentData(oversized)).toMatchObject({
      success: false,
      code: "INVALID_DOCUMENT",
      fieldPath: "objects",
    });
  });

  it("distingue versão futura de schemaVersion estruturalmente inválida", () => {
    const base = cubeDocument();
    expect(validateDocumentData({ ...base, schemaVersion: 2 })).toMatchObject({
      success: false,
      code: "UNSUPPORTED_SCHEMA_VERSION",
      fieldPath: "schemaVersion",
    });
    expect(validateDocumentData({ ...base, schemaVersion: "1" })).toMatchObject({
      success: false,
      code: "INVALID_DOCUMENT",
      fieldPath: "schemaVersion",
    });
    const withoutVersion: unknown = {
      identifier: base.identifier,
      name: base.name,
      units: base.units,
      objects: base.objects,
      geometries: base.geometries,
    };
    expect(validateDocumentData(withoutVersion)).toMatchObject({
      success: false,
      code: "INVALID_DOCUMENT",
      fieldPath: "schemaVersion",
    });
  });
});
