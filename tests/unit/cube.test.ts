import { describe, expect, it } from "vitest";
import {
  evaluateCube,
  type CubeRecipe,
  type EvaluatedCube,
} from "../../src/engine/geometry/cube.ts";
import type { MathematicsResult } from "../../src/engine/mathematics/result.ts";
import type { Vector3 } from "../../src/engine/mathematics/vector3.ts";

const unitCubeRecipe: CubeRecipe = { kind: "cube", dimensions: [1, 1, 1] };

function expectSuccess<Value>(result: MathematicsResult<Value>): Value {
  if (!result.success) {
    throw new Error(`${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

function subtract(left: Vector3, right: Vector3): Vector3 {
  return [left[0] - right[0], left[1] - right[1], left[2] - right[2]];
}

function cross(left: Vector3, right: Vector3): Vector3 {
  return [
    left[1] * right[2] - left[2] * right[1],
    left[2] * right[0] - left[0] * right[2],
    left[0] * right[1] - left[1] * right[0],
  ];
}

function dot(left: Vector3, right: Vector3): number {
  return left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
}

function vertexAt(cube: EvaluatedCube, index: number): Vector3 {
  const vertex = cube.vertices[index];
  if (vertex === undefined) {
    throw new Error(`Vértice ${index} inexistente.`);
  }
  return vertex;
}

/** Simula payload externo que não respeita o tipo; a validação runtime cobre. */
function externalRecipe(value: unknown): CubeRecipe {
  return value as CubeRecipe;
}

describe("evaluateCube", () => {
  it("produz 8 vértices, 12 arestas, 6 faces e 12 triângulos", () => {
    const cube = expectSuccess(evaluateCube(unitCubeRecipe));

    expect(cube.topology).toEqual({
      vertexCount: 8,
      edgeCount: 12,
      faceCount: 6,
      triangleCount: 12,
    });
    expect(cube.vertices).toHaveLength(8);
    expect(cube.edges).toHaveLength(12);
    expect(cube.faces).toHaveLength(6);
    expect(cube.triangleIndices).toHaveLength(36);
  });

  it("posiciona vértices em ±dimensions/2", () => {
    const cube = expectSuccess(evaluateCube({ kind: "cube", dimensions: [2, 4, 6] }));
    const half = [1, 2, 3] as const;

    for (const vertex of cube.vertices) {
      for (const axis of [0, 1, 2] as const) {
        expect(Math.abs(vertex[axis])).toBeCloseTo(half[axis], 12);
      }
    }

    expect(cube.localBounds).toEqual({ minimum: [-1, -2, -3], maximum: [1, 2, 3] });
  });

  it("mantém loops CCW com normal outward", () => {
    const cube = expectSuccess(evaluateCube(unitCubeRecipe));

    for (const face of cube.faces) {
      const [a, b, c, d] = face.vertexIndices;
      expect(new Set(face.vertexIndices).size).toBe(4);

      const firstEdge = subtract(vertexAt(cube, b), vertexAt(cube, a));
      const secondEdge = subtract(vertexAt(cube, c), vertexAt(cube, a));
      expect(dot(cross(firstEdge, secondEdge), face.normal)).toBeGreaterThan(0);

      const centroid: Vector3 = [
        (vertexAt(cube, a)[0] +
          vertexAt(cube, b)[0] +
          vertexAt(cube, c)[0] +
          vertexAt(cube, d)[0]) /
          4,
        (vertexAt(cube, a)[1] +
          vertexAt(cube, b)[1] +
          vertexAt(cube, c)[1] +
          vertexAt(cube, d)[1]) /
          4,
        (vertexAt(cube, a)[2] +
          vertexAt(cube, b)[2] +
          vertexAt(cube, c)[2] +
          vertexAt(cube, d)[2]) /
          4,
      ];
      expect(dot(centroid, face.normal)).toBeGreaterThan(0);
    }
  });

  it("divide cada quad em (a,b,c) e (a,c,d)", () => {
    const cube = expectSuccess(evaluateCube(unitCubeRecipe));
    const expected: number[] = [];
    for (const face of cube.faces) {
      const [a, b, c, d] = face.vertexIndices;
      expected.push(a, b, c, a, c, d);
    }
    expect(cube.triangleIndices).toEqual(expected);
  });

  it("usa índices inteiros e dentro da faixa de vértices", () => {
    const cube = expectSuccess(evaluateCube(unitCubeRecipe));
    const allIndices = [
      ...cube.triangleIndices,
      ...cube.faces.flatMap((face) => [...face.vertexIndices]),
      ...cube.edges.flatMap(([from, to]) => [from, to]),
    ];

    for (const index of allIndices) {
      expect(Number.isInteger(index)).toBe(true);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(cube.vertices.length);
    }
  });

  it("gera malha fechada: cada aresta pertence a exatamente duas faces", () => {
    const cube = expectSuccess(evaluateCube(unitCubeRecipe));
    const usage = new Map<string, number>();

    for (const face of cube.faces) {
      const [a, b, c, d] = face.vertexIndices;
      const loop: readonly (readonly [number, number])[] = [
        [a, b],
        [b, c],
        [c, d],
        [d, a],
      ];
      for (const [from, to] of loop) {
        const key = from < to ? `${from}:${to}` : `${to}:${from}`;
        usage.set(key, (usage.get(key) ?? 0) + 1);
      }
    }

    expect(usage.size).toBe(12);
    for (const count of usage.values()) {
      expect(count).toBe(2);
    }
  });

  it("não muta a receita", () => {
    const dimensions = Object.freeze([2, 3, 4] as const);
    const recipe = Object.freeze({ kind: "cube", dimensions });

    evaluateCube(recipe);

    expect(recipe.dimensions).toEqual([2, 3, 4]);
  });

  it("isola faces, vertexIndices e normais entre avaliações", () => {
    const firstCube = expectSuccess(evaluateCube(unitCubeRecipe));
    const secondCube = expectSuccess(evaluateCube(unitCubeRecipe));

    const firstFace = firstCube.faces[0];
    const secondFace = secondCube.faces[0];
    if (firstFace === undefined || secondFace === undefined) {
      throw new Error("Cubo avaliado deve possuir face 0.");
    }

    expect(firstCube.faces).not.toBe(secondCube.faces);
    expect(firstFace).not.toBe(secondFace);
    expect(firstFace.vertexIndices).not.toBe(secondFace.vertexIndices);
    expect(firstFace.normal).not.toBe(secondFace.normal);

    // Simula mutação acidental em runtime sobre a primeira avaliação.
    Reflect.set(firstFace.vertexIndices, 0, 999);
    Reflect.set(firstFace.normal, 0, 999);
    Array.prototype.pop.call(firstCube.faces);

    expect(secondCube.faces).toHaveLength(6);
    expect(secondFace.vertexIndices).toEqual([0, 3, 2, 1]);
    expect(secondFace.normal).toEqual([0, 0, -1]);

    const thirdCube = expectSuccess(evaluateCube(unitCubeRecipe));
    expect(thirdCube.faces).toHaveLength(6);
    expect(thirdCube.faces[0]).toEqual({
      vertexIndices: [0, 3, 2, 1],
      normal: [0, 0, -1],
    });
    expect(thirdCube.triangleIndices).toHaveLength(36);
  });

  const invalidRecipes: readonly (readonly [string, CubeRecipe, string])[] = [
    ["dimensão zero", { kind: "cube", dimensions: [0, 1, 1] }, "recipe.dimensions"],
    ["dimensão negativa", { kind: "cube", dimensions: [1, -1, 1] }, "recipe.dimensions"],
    ["dimensão não finita", { kind: "cube", dimensions: [1, Number.NaN, 1] }, "recipe.dimensions"],
    [
      "dimensão acima do limite",
      { kind: "cube", dimensions: [1_000_001, 1, 1] },
      "recipe.dimensions",
    ],
    [
      "underflow de halfDimension",
      { kind: "cube", dimensions: [Number.MIN_VALUE, 1, 1] },
      "recipe.dimensions",
    ],
  ];

  it.each(invalidRecipes)("rejeita %s", (_label, recipe, fieldPath) => {
    expect(evaluateCube(recipe)).toMatchObject({
      success: false,
      code: "INVALID_INPUT",
      fieldPath,
    });
  });

  it("rejeita receita externa com kind desconhecido", () => {
    expect(evaluateCube(externalRecipe({ kind: "sphere", dimensions: [1, 1, 1] }))).toMatchObject({
      success: false,
      fieldPath: "recipe.kind",
    });
    expect(evaluateCube(externalRecipe(null))).toMatchObject({
      success: false,
      fieldPath: "recipe",
    });
  });
});
