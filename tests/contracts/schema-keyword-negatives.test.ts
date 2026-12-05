import { describe, expect, it } from "vitest";
import {
  validateArguments,
  validateOutput,
} from "../../src/application/commands/command-validation.ts";
import { compileDescriptor, expectValidationFailure } from "./contract-test-helpers.ts";

const transform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

interface NegativeCase {
  readonly name: string;
  readonly identifier: string;
  readonly input: unknown;
  readonly fieldPath: string;
}

/** Negativos por keyword contra os schemas canônicos; fieldPath prefixado /arguments (G8). */
const inputNegatives: readonly NegativeCase[] = [
  {
    name: "required",
    identifier: "project.create",
    input: { units: "meters" },
    fieldPath: "/arguments",
  },
  {
    name: "additionalProperties",
    identifier: "project.create",
    input: { name: "Cube", units: "meters", extra: 1 },
    fieldPath: "/arguments/extra",
  },
  {
    name: "type string",
    identifier: "project.create",
    input: { name: 42, units: "meters" },
    fieldPath: "/arguments/name",
  },
  {
    name: "enum",
    identifier: "project.create",
    input: { name: "Cube", units: "liters" },
    fieldPath: "/arguments/units",
  },
  {
    name: "const",
    identifier: "object.createPrimitive",
    input: { name: "Cube", kind: "sphere", dimensions: [1, 1, 1] },
    fieldPath: "/arguments/kind",
  },
  {
    name: "exclusiveMinimum",
    identifier: "object.createPrimitive",
    input: { name: "Cube", kind: "cube", dimensions: [0, 1, 1] },
    fieldPath: "/arguments/dimensions/0",
  },
  {
    name: "maximum",
    identifier: "object.createPrimitive",
    input: { name: "Cube", kind: "cube", dimensions: [1000001, 1, 1] },
    fieldPath: "/arguments/dimensions/0",
  },
  {
    name: "minimum",
    identifier: "object.transform",
    input: {
      objectIdentifier: "object-001",
      transform: { ...transform, translation: [-1000001, 0, 0] },
    },
    fieldPath: "/arguments/transform/translation/0",
  },
  {
    name: "minItems",
    identifier: "object.createPrimitive",
    input: { name: "Cube", kind: "cube", dimensions: [1, 1] },
    fieldPath: "/arguments/dimensions",
  },
  {
    name: "maxItems",
    identifier: "object.createPrimitive",
    input: { name: "Cube", kind: "cube", dimensions: [1, 1, 1, 1] },
    fieldPath: "/arguments/dimensions",
  },
  {
    name: "minLength",
    identifier: "project.create",
    input: { name: "", units: "meters" },
    fieldPath: "/arguments/name",
  },
  {
    name: "maxLength",
    identifier: "project.create",
    input: { name: "a".repeat(129), units: "meters" },
    fieldPath: "/arguments/name",
  },
  {
    name: "uniqueItems",
    identifier: "selection.set",
    input: {
      objectIdentifiers: ["object-001", "object-001"],
      activeObjectIdentifier: "object-001",
    },
    fieldPath: "/arguments/objectIdentifiers",
  },
  {
    name: "maxItems 10000",
    identifier: "selection.set",
    input: {
      objectIdentifiers: Array.from({ length: 10001 }, (_, index) => `object-${index}`),
      activeObjectIdentifier: null,
    },
    fieldPath: "/arguments/objectIdentifiers",
  },
  {
    name: "anyOf string|null",
    identifier: "selection.set",
    input: { objectIdentifiers: [], activeObjectIdentifier: 42 },
    fieldPath: "/arguments/activeObjectIdentifier",
  },
  {
    name: "integer não número",
    identifier: "object.list",
    input: { offset: 1.5 },
    fieldPath: "/arguments/offset",
  },
  {
    name: "integer bounds",
    identifier: "object.list",
    input: { limit: 0 },
    fieldPath: "/arguments/limit",
  },
  {
    name: "type array",
    identifier: "selection.set",
    input: { objectIdentifiers: "object-001", activeObjectIdentifier: null },
    fieldPath: "/arguments/objectIdentifiers",
  },
  {
    name: "required aninhado",
    identifier: "object.transform",
    input: { objectIdentifier: "object-001", transform: { translation: [0, 0, 0] } },
    fieldPath: "/arguments/transform",
  },
  {
    name: "additionalProperties aninhado",
    identifier: "object.transform",
    input: { objectIdentifier: "object-001", transform: { ...transform, extra: 1 } },
    fieldPath: "/arguments/transform/extra",
  },
];

describe("negativos por keyword contra inputSchema canônico", () => {
  it.each(inputNegatives)("$name ($identifier)", (testCase) => {
    const diagnostics = expectValidationFailure(
      validateArguments(compileDescriptor(testCase.identifier), testCase.input),
    );
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.some((diagnostic) => diagnostic.fieldPath === testCase.fieldPath)).toBe(
      true,
    );
    for (const diagnostic of diagnostics) {
      expect(diagnostic.fieldPath?.startsWith("/arguments")).toBe(true);
      expect(diagnostic.relatedIdentifiers).toEqual([]);
    }
  });

  it("input não objeto é rejeitado na raiz prefixada", () => {
    for (const input of [null, 42, "arguments", []]) {
      const diagnostics = expectValidationFailure(
        validateArguments(compileDescriptor("project.getSummary"), input),
      );
      expect(diagnostics.some((diagnostic) => diagnostic.fieldPath === "/arguments")).toBe(true);
    }
  });
});

describe("guards finitos em chamada TS direta (G10)", () => {
  it("NaN em dimensions passa no type:number mas é rejeitado pelo guard finito", () => {
    const diagnostics = expectValidationFailure(
      validateArguments(compileDescriptor("object.createPrimitive"), {
        name: "Cube",
        kind: "cube",
        dimensions: [Number.NaN, 1, 1],
      }),
    );
    expect(diagnostics[0]?.fieldPath).toBe("/arguments/dimensions/0");
    expect(diagnostics[0]?.code).toBe("INVALID_INPUT");
  });

  it("NaN/Infinity em translation e scale são rejeitados", () => {
    expectValidationFailure(
      validateArguments(compileDescriptor("object.transform"), {
        objectIdentifier: "object-001",
        transform: { ...transform, translation: [Number.NaN, 0, 0] },
      }),
    );
    expectValidationFailure(
      validateArguments(compileDescriptor("object.transform"), {
        objectIdentifier: "object-001",
        transform: { ...transform, scale: [Number.POSITIVE_INFINITY, 1, 1] },
      }),
    );
    expectValidationFailure(
      validateArguments(compileDescriptor("object.transform"), {
        objectIdentifier: "object-001",
        transform: { ...transform, rotation: [0, 0, 0, Number.NEGATIVE_INFINITY] },
      }),
    );
  });

  it("output não finito também é rejeitado (validateOutput protege o commit futuro)", () => {
    const diagnostics = expectValidationFailure(
      validateOutput(compileDescriptor("object.inspect"), {
        object: {
          identifier: "object-001",
          name: "Cube",
          geometryIdentifier: "geometry-001",
          parentIdentifier: null,
          transform,
          visible: true,
          locked: false,
        },
        geometry: {
          vertices: [[-0.5, -0.5, -0.5]],
          faces: [],
        },
        topology: { vertexCount: 8, edgeCount: 12, faceCount: 6, triangleCount: 12 },
        localBounds: { minimum: [Number.NaN, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] },
        worldBounds: { minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] },
      }),
    );
    expect(diagnostics[0]?.fieldPath).toBe("/localBounds/minimum/0");
  });
});

describe("negativos contra outputSchema canônico", () => {
  it("required, type, minimum e pattern no output", () => {
    expectValidationFailure(validateOutput(compileDescriptor("object.list"), { items: [] }));
    expectValidationFailure(
      validateOutput(compileDescriptor("object.list"), { items: [], total: -1 }),
    );
    expectValidationFailure(
      validateOutput(compileDescriptor("geometry.validate"), {
        valid: "yes",
        checkedObjectCount: 0,
      }),
    );
    expectValidationFailure(
      validateOutput(compileDescriptor("project.save"), {
        savedRevision: 1,
        contentDigest: "g".repeat(64),
        durability: "confirmed",
      }),
    );
    expectValidationFailure(
      validateOutput(compileDescriptor("project.save"), {
        savedRevision: 1,
        contentDigest: "a".repeat(63),
        durability: "confirmed",
      }),
    );
    expectValidationFailure(
      validateOutput(compileDescriptor("tool.cancel"), {
        previewIdentifier: "preview-001",
        cancelled: false,
      }),
    );
    expectValidationFailure(
      validateOutput(compileDescriptor("object.list"), {
        items: [{ identifier: "object-001" }],
        total: 1,
      }),
    );
  });

  it("additionalProperties no output", () => {
    expectValidationFailure(
      validateOutput(compileDescriptor("geometry.validate"), {
        valid: true,
        checkedObjectCount: 0,
        extra: 1,
      }),
    );
  });
});
