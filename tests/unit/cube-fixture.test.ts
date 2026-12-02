import { describe, expect, it } from "vitest";
import fixture from "../../docs/10-contracts/fixtures/cube-mathematics.json";
import { evaluateCube, validateCubeRecipe } from "../../src/engine/geometry/cube";
import {
  rotateVectorByQuaternion,
  validateQuaternion,
} from "../../src/engine/mathematics/quaternion";
import { transformBounds, validateObjectTransform } from "../../src/engine/mathematics/transform";
import {
  validatePositiveVector3,
  validateVector3,
  type Vector3,
} from "../../src/engine/mathematics/vector3";
import { expectVectorWithinTolerance, expectWithinTolerance, toVector3 } from "./fixture-tolerance";

const tolerance = fixture.tolerances;

function expectFaceWinding(
  positions: readonly Vector3[],
  indices: readonly [number, number, number],
): void {
  const [a, b, c] = indices;
  const [origin, second, third] = [positions[a], positions[b], positions[c]];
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
  it("reproduz posições, faces, arestas, triângulos, topologia e bounds", () => {
    const cube = evaluateCube({
      kind: "cube",
      dimensions: toVector3(fixture.unitCube.dimensions, "dimensions"),
    });

    fixture.unitCube.vertices.forEach((vertex, index) => {
      const position = cube.positions[index];
      if (position === undefined) {
        throw new Error(`Vértice ${index} ausente na avaliação.`);
      }
      expectVectorWithinTolerance(position, vertex, tolerance);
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

  it("mantém winding CCW dos triângulos do fixture", () => {
    const cube = evaluateCube({ kind: "cube", dimensions: [1, 1, 1] });
    const indices = cube.triangleIndices;

    for (let offset = 0; offset < indices.length; offset += 3) {
      const a = indices[offset];
      const b = indices[offset + 1];
      const c = indices[offset + 2];
      if (a === undefined || b === undefined || c === undefined) {
        throw new Error("Triângulo incompleto.");
      }
      expectFaceWinding(cube.positions, [a, b, c]);
    }
  });

  it.each(fixture.transforms)("calcula world bounds: $identifier", (testCase) => {
    const recipeResult = validateCubeRecipe({ kind: "cube", dimensions: testCase.dimensions });
    const transformResult = validateObjectTransform(testCase.transform);
    expect(recipeResult.ok).toBe(true);
    expect(transformResult.ok).toBe(true);
    if (!recipeResult.ok || !transformResult.ok) {
      return;
    }

    const cube = evaluateCube(recipeResult.value);
    const worldBounds = transformBounds(cube.localBounds, transformResult.value);

    expectVectorWithinTolerance(
      worldBounds.minimum,
      testCase.expectedWorldBounds.minimum,
      tolerance,
    );
    expectVectorWithinTolerance(
      worldBounds.maximum,
      testCase.expectedWorldBounds.maximum,
      tolerance,
    );
  });

  it.each(fixture.invalidCases)("rejeita o caso inválido: $identifier", (testCase) => {
    const recipeResult = validateCubeRecipe({ kind: "cube", dimensions: testCase.dimensions });
    const transformResult = validateObjectTransform(testCase.transform);
    const failure = recipeResult.ok ? transformResult : recipeResult;

    expect(failure.ok).toBe(false);
    if (!failure.ok) {
      expect(failure.diagnostic.code).toBe(testCase.expectedCode);
    }
  });

  it("rejeita NaN, Infinity e -0 em memória, sem side effects", () => {
    expect(validateVector3([Number.NaN, 0, 0])).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
    expect(validatePositiveVector3([0, 1, 1])).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
    expect(validateQuaternion([Number.POSITIVE_INFINITY, 0, 0, 1])).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });

    const frozen = Object.freeze([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]);
    expect(validateVector3(frozen).ok).toBe(false);
    expect(frozen).toEqual([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]);
  });

  it("trata q e -q como a mesma rotação do fixture", () => {
    const quarterTurn = [0, Math.SQRT1_2, 0, Math.SQRT1_2] as const;
    const oppositeTurn = [-0, -Math.SQRT1_2, -0, -Math.SQRT1_2] as const;
    expect(validateQuaternion(oppositeTurn).ok).toBe(true);

    const point: Vector3 = [1.25, -0.5, 2];
    const rotated = rotateVectorByQuaternion(point, quarterTurn);
    const rotatedOpposite = rotateVectorByQuaternion(point, oppositeTurn);
    for (const axis of [0, 1, 2] as const) {
      expectWithinTolerance(rotated[axis], rotatedOpposite[axis], tolerance);
    }
  });
});
