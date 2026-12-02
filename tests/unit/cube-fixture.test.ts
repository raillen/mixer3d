import { describe, expect, it } from "vitest";
import fixture from "../../docs/10-contracts/fixtures/cube-mathematics.json";
import { evaluateCube, type EvaluatedCube } from "../../src/engine/geometry/cube.ts";
import { calculateWorldBounds } from "../../src/engine/geometry/world-bounds.ts";
import type { MathematicsResult } from "../../src/engine/mathematics/result.ts";
import { transformPoint, validateObjectTransform } from "../../src/engine/mathematics/transform.ts";
import type { ObjectTransform } from "../../src/engine/mathematics/transform.ts";
import type { Vector3 } from "../../src/engine/mathematics/vector3.ts";
import {
  expectVectorWithinTolerance,
  expectWithinTolerance,
  toVector3,
} from "./fixture-tolerance.ts";

const tolerance = fixture.tolerances;

function expectSuccess<Value>(result: MathematicsResult<Value>): Value {
  if (!result.success) {
    throw new Error(`${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

function transformFromFixture(raw: {
  readonly translation: readonly number[];
  readonly rotation: readonly number[];
  readonly scale: readonly number[];
}): ObjectTransform {
  const [x, y, z, w] = raw.rotation;
  if (x === undefined || y === undefined || z === undefined || w === undefined) {
    throw new Error("Quaternion do fixture deve ter quatro componentes.");
  }
  return {
    translation: toVector3(raw.translation, "translation"),
    rotation: [x, y, z, w],
    scale: toVector3(raw.scale, "scale"),
  };
}

function expectTriangleWindingOutward(cube: EvaluatedCube, triangle: readonly number[]): void {
  const [a, b, c] = triangle;
  if (a === undefined || b === undefined || c === undefined) {
    throw new Error("Triângulo incompleto.");
  }

  const origin = cube.vertices[a];
  const second = cube.vertices[b];
  const third = cube.vertices[c];
  if (origin === undefined || second === undefined || third === undefined) {
    throw new Error("Índice de triângulo fora da faixa de vértices.");
  }

  const firstEdge: Vector3 = [second[0] - origin[0], second[1] - origin[1], second[2] - origin[2]];
  const secondEdge: Vector3 = [third[0] - origin[0], third[1] - origin[1], third[2] - origin[2]];
  const normal: Vector3 = [
    firstEdge[1] * secondEdge[2] - firstEdge[2] * secondEdge[1],
    firstEdge[2] * secondEdge[0] - firstEdge[0] * secondEdge[2],
    firstEdge[0] * secondEdge[1] - firstEdge[1] * secondEdge[0],
  ];
  const centroid: Vector3 = [
    (origin[0] + second[0] + third[0]) / 3,
    (origin[1] + second[1] + third[1]) / 3,
    (origin[2] + second[2] + third[2]) / 3,
  ];

  expect(
    normal[0] * centroid[0] + normal[1] * centroid[1] + normal[2] * centroid[2],
  ).toBeGreaterThan(0);
}

describe("golden fixture do cubo", () => {
  it("reproduz vértices, faces, arestas, triângulos, topologia e bounds local", () => {
    const cube = expectSuccess(
      evaluateCube({
        kind: "cube",
        dimensions: toVector3(fixture.unitCube.dimensions, "dimensions"),
      }),
    );

    fixture.unitCube.vertices.forEach((vertex, index) => {
      const evaluated = cube.vertices[index];
      if (evaluated === undefined) {
        throw new Error(`Vértice ${index} ausente na avaliação.`);
      }
      expectVectorWithinTolerance(evaluated, vertex, tolerance);
    });

    fixture.unitCube.faces.forEach((face, index) => {
      const evaluated = cube.faces[index];
      if (evaluated === undefined) {
        throw new Error(`Face ${index} ausente na avaliação.`);
      }
      expect(evaluated.vertexIndices).toEqual(face.vertexIndices);
      expectVectorWithinTolerance(evaluated.normal, face.normal, tolerance);
    });

    expect(cube.edges.map((edge) => [edge[0], edge[1]])).toEqual(fixture.unitCube.edges);
    expect(cube.triangleIndices).toEqual(fixture.unitCube.triangleIndices);
    expect(cube.topology).toEqual(fixture.unitCube.topology);
    expectVectorWithinTolerance(
      cube.localBounds.minimum,
      fixture.unitCube.localBounds.minimum,
      tolerance,
    );
    expectVectorWithinTolerance(
      cube.localBounds.maximum,
      fixture.unitCube.localBounds.maximum,
      tolerance,
    );
  });

  it("mantém winding CCW outward nos triângulos", () => {
    const cube = expectSuccess(evaluateCube({ kind: "cube", dimensions: [1, 1, 1] }));

    for (let offset = 0; offset < cube.triangleIndices.length; offset += 3) {
      expectTriangleWindingOutward(cube, [
        cube.triangleIndices[offset] ?? -1,
        cube.triangleIndices[offset + 1] ?? -1,
        cube.triangleIndices[offset + 2] ?? -1,
      ]);
    }
  });

  it.each(fixture.transforms)("calcula world bounds: $identifier", (testCase) => {
    const transform = transformFromFixture(testCase.transform);
    expect(validateObjectTransform(transform)).toBe(true);
    const cube = expectSuccess(
      evaluateCube({
        kind: "cube",
        dimensions: toVector3(testCase.dimensions, "dimensions"),
      }),
    );
    const bounds = expectSuccess(calculateWorldBounds(cube, transform));

    expectVectorWithinTolerance(bounds.minimum, testCase.expectedWorldBounds.minimum, tolerance);
    expectVectorWithinTolerance(bounds.maximum, testCase.expectedWorldBounds.maximum, tolerance);
  });

  it.each(fixture.invalidCases)("rejeita o caso inválido: $identifier", (testCase) => {
    const cubeResult = evaluateCube({
      kind: "cube",
      dimensions: toVector3(testCase.dimensions, "dimensions"),
    });
    const failure = cubeResult.success
      ? calculateWorldBounds(cubeResult.value, transformFromFixture(testCase.transform))
      : cubeResult;

    expect(failure.success).toBe(false);
    if (!failure.success) {
      expect(failure.code).toBe(testCase.expectedCode);
    }
  });

  it("rejeita NaN e Infinity em memória, sem side effects", () => {
    const nonFiniteDimensions = Object.freeze([Number.NaN, Number.POSITIVE_INFINITY, 1] as const);
    expect(evaluateCube({ kind: "cube", dimensions: nonFiniteDimensions })).toMatchObject({
      success: false,
      code: "INVALID_INPUT",
    });
    expect(nonFiniteDimensions).toEqual([Number.NaN, Number.POSITIVE_INFINITY, 1]);

    expect(
      transformPoint([Number.NEGATIVE_INFINITY, 0, 0], {
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
      }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT" });
  });

  it("trata q e -q como a mesma rotação", () => {
    const quarterTurn = {
      translation: [0.5, -0.25, 2] as const,
      rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] as const,
      scale: [2, 1, 0.5] as const,
    };
    const oppositeTurn = {
      ...quarterTurn,
      rotation: [-0, -Math.SQRT1_2, -0, -Math.SQRT1_2] as const,
    };
    const point: Vector3 = [1.25, -0.5, 2];

    const rotated = expectSuccess(transformPoint(point, quarterTurn));
    const rotatedOpposite = expectSuccess(transformPoint(point, oppositeTurn));
    for (const axis of [0, 1, 2] as const) {
      expectWithinTolerance(rotated[axis], rotatedOpposite[axis], tolerance);
    }
  });
});
