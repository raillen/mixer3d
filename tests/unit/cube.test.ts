import { describe, expect, it } from "vitest";
import {
  evaluateCube,
  validateCubeRecipe,
  type CubeEvaluation,
  type CubeRecipe,
} from "../../src/engine/geometry/cube";
import type { Vector3 } from "../../src/engine/mathematics/vector3";

const unitCubeRecipe: CubeRecipe = { kind: "cube", dimensions: [1, 1, 1] };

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

function positionAt(evaluation: CubeEvaluation, index: number): Vector3 {
  const position = evaluation.positions[index];
  if (position === undefined) {
    throw new Error(`Vértice ${index} inexistente.`);
  }
  return position;
}

describe("evaluateCube", () => {
  it("produz 8 vértices, 12 arestas, 6 faces e 12 triângulos", () => {
    const cube = evaluateCube(unitCubeRecipe);
    expect(cube.topology).toEqual({
      vertexCount: 8,
      edgeCount: 12,
      faceCount: 6,
      triangleCount: 12,
    });
    expect(cube.positions).toHaveLength(8);
    expect(cube.edges).toHaveLength(12);
    expect(cube.faces).toHaveLength(6);
    expect(cube.triangleIndices).toHaveLength(36);
  });

  it("posiciona vértices em ±dimensions/2", () => {
    const cube = evaluateCube({ kind: "cube", dimensions: [2, 4, 6] });
    const axes = [0, 1, 2] as const;
    const half = [1, 2, 3] as const;

    for (const position of cube.positions) {
      for (const axis of axes) {
        expect(Math.abs(position[axis])).toBeCloseTo(half[axis], 12);
      }
    }

    expect(cube.localBounds).toEqual({
      minimum: [-1, -2, -3],
      maximum: [1, 2, 3],
    });
  });

  it("mantém loops CCW com normal outward", () => {
    const cube = evaluateCube(unitCubeRecipe);

    for (const face of cube.faces) {
      const [a, b, c, d] = face.vertexIndices;
      expect(new Set(face.vertexIndices).size).toBe(4);

      const firstEdge = subtract(positionAt(cube, b), positionAt(cube, a));
      const secondEdge = subtract(positionAt(cube, c), positionAt(cube, a));
      const winding = cross(firstEdge, secondEdge);

      expect(dot(winding, face.normal)).toBeGreaterThan(0);

      const quadCentroid: Vector3 = [
        (positionAt(cube, a)[0] +
          positionAt(cube, b)[0] +
          positionAt(cube, c)[0] +
          positionAt(cube, d)[0]) /
          4,
        (positionAt(cube, a)[1] +
          positionAt(cube, b)[1] +
          positionAt(cube, c)[1] +
          positionAt(cube, d)[1]) /
          4,
        (positionAt(cube, a)[2] +
          positionAt(cube, b)[2] +
          positionAt(cube, c)[2] +
          positionAt(cube, d)[2]) /
          4,
      ];
      expect(dot(quadCentroid, face.normal)).toBeGreaterThan(0);
    }
  });

  it("divide cada quad em (a,b,c) e (a,c,d)", () => {
    const cube = evaluateCube(unitCubeRecipe);
    const expected: number[] = [];
    for (const face of cube.faces) {
      const [a, b, c, d] = face.vertexIndices;
      expected.push(a, b, c, a, c, d);
    }
    expect(cube.triangleIndices).toEqual(expected);
  });

  it("usa índices inteiros e dentro da faixa de vértices", () => {
    const cube = evaluateCube(unitCubeRecipe);
    const allIndices = [
      ...cube.triangleIndices,
      ...cube.faces.flatMap((face) => [...face.vertexIndices]),
      ...cube.edges.flatMap(([from, to]) => [from, to]),
    ];

    for (const index of allIndices) {
      expect(Number.isInteger(index)).toBe(true);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(cube.positions.length);
    }
  });

  it("gera malha fechada: cada aresta pertence a exatamente duas faces", () => {
    const cube = evaluateCube(unitCubeRecipe);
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
});

describe("validateCubeRecipe", () => {
  it("aceita receita cube com dimensões positivas", () => {
    expect(validateCubeRecipe(unitCubeRecipe).ok).toBe(true);
  });

  it("rejeita kind desconhecido, dimensão zero e valores não finitos", () => {
    expect(validateCubeRecipe({ kind: "sphere", dimensions: [1, 1, 1] })).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT", path: "recipe.kind" },
    });
    expect(validateCubeRecipe({ kind: "cube", dimensions: [0, 1, 1] })).toMatchObject({
      ok: false,
      diagnostic: { path: "recipe.dimensions" },
    });
    expect(
      validateCubeRecipe({ kind: "cube", dimensions: [1, Number.POSITIVE_INFINITY, 1] }),
    ).toMatchObject({ ok: false, diagnostic: { code: "INVALID_INPUT" } });
  });
});
