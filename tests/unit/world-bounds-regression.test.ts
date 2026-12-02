import { describe, expect, it } from "vitest";
import { evaluateCube, type EvaluatedCube } from "../../src/engine/geometry/cube.ts";
import { calculateWorldBounds } from "../../src/engine/geometry/world-bounds.ts";
import type { MathematicsResult } from "../../src/engine/mathematics/result.ts";
import type { ObjectTransform } from "../../src/engine/mathematics/transform.ts";

const identityTransform: ObjectTransform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

function expectSuccess<Value>(result: MathematicsResult<Value>): Value {
  if (!result.success) {
    throw new Error(`${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

function evaluateUnitCube(): EvaluatedCube {
  return expectSuccess(evaluateCube({ kind: "cube", dimensions: [1, 1, 1] }));
}

/** Simula payload externo que não respeita o tipo; a validação runtime cobre. */
function externalCube(value: unknown): EvaluatedCube {
  return value as EvaluatedCube;
}

const malformedCubeResult = {
  success: false,
  code: "INVALID_INPUT",
  fieldPath: "cube.vertices",
};

describe("calculateWorldBounds — fronteira estrutural (regressão MIX-015)", () => {
  it("rejeita cube null com INVALID_INPUT sem throw", () => {
    expect(calculateWorldBounds(externalCube(null), identityTransform)).toMatchObject(
      malformedCubeResult,
    );
  });

  it("rejeita objeto sem vertices", () => {
    const cubeWithoutVertices = { localBounds: evaluateUnitCube().localBounds };
    expect(
      calculateWorldBounds(externalCube(cubeWithoutVertices), identityTransform),
    ).toMatchObject(malformedCubeResult);
  });

  it("rejeita vertices que não é array", () => {
    expect(
      calculateWorldBounds(externalCube({ vertices: "oito vértices" }), identityTransform),
    ).toMatchObject(malformedCubeResult);
  });

  it("rejeita arrays de vértices esparsos", () => {
    const cube = evaluateUnitCube();
    const allHoles = new Array<unknown>(8);
    expect(
      calculateWorldBounds(externalCube({ ...cube, vertices: allHoles }), identityTransform),
    ).toMatchObject(malformedCubeResult);

    const partialHoles = new Array<unknown>(8);
    partialHoles[0] = cube.vertices[0];
    partialHoles[7] = cube.vertices[7];
    expect(
      calculateWorldBounds(externalCube({ ...cube, vertices: partialHoles }), identityTransform),
    ).toMatchObject(malformedCubeResult);
  });

  it("mantém o AABB do cubo avaliado válido sob identidade", () => {
    const bounds = expectSuccess(calculateWorldBounds(evaluateUnitCube(), identityTransform));
    expect(bounds).toEqual({ minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] });
  });
});
