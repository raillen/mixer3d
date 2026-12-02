import type { Bounds } from "../mathematics/bounds";
import { isRecord } from "../mathematics/value-guards";
import { invalid, valid, type ValidationResult } from "../mathematics/validation-result";
import { validatePositiveVector3, type Vector3 } from "../mathematics/vector3";

/** Receita do cubo: centrado na origem local, extremos em ±dimensions/2. */
export interface CubeRecipe {
  readonly kind: "cube";
  readonly dimensions: Vector3;
}

export interface CubeFace {
  readonly vertexIndices: readonly [number, number, number, number];
  readonly normal: Vector3;
}

export interface CubeTopology {
  readonly vertexCount: number;
  readonly edgeCount: number;
  readonly faceCount: number;
  readonly triangleCount: number;
}

/** Avaliação independente de Three.js e de qualquer ID autoral. */
export interface CubeEvaluation {
  readonly dimensions: Vector3;
  readonly positions: readonly Vector3[];
  readonly faces: readonly CubeFace[];
  readonly edges: readonly (readonly [number, number])[];
  readonly triangleIndices: readonly number[];
  readonly localBounds: Bounds;
  readonly topology: CubeTopology;
}

/** Ordem fixa dos vértices: -z, +z; dentro de cada plano, x negativo primeiro. */
const CUBE_VERTEX_SIGNS: readonly (readonly [number, number, number])[] = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1],
];

/** Loops CCW vistos de fora, normais planas e outward. */
const CUBE_FACES: readonly CubeFace[] = [
  { vertexIndices: [0, 3, 2, 1], normal: [0, 0, -1] },
  { vertexIndices: [4, 5, 6, 7], normal: [0, 0, 1] },
  { vertexIndices: [0, 4, 7, 3], normal: [-1, 0, 0] },
  { vertexIndices: [1, 2, 6, 5], normal: [1, 0, 0] },
  { vertexIndices: [0, 1, 5, 4], normal: [0, -1, 0] },
  { vertexIndices: [3, 7, 6, 2], normal: [0, 1, 0] },
];

export function validateCubeRecipe(input: unknown, path = "recipe"): ValidationResult<CubeRecipe> {
  if (!isRecord(input)) {
    return invalid(`${path} deve ser um objeto de receita.`, path);
  }
  if (input.kind !== "cube") {
    return invalid(`${path}.kind deve ser "cube".`, `${path}.kind`);
  }

  const dimensions = validatePositiveVector3(input.dimensions, `${path}.dimensions`);
  if (!dimensions.ok) {
    return dimensions;
  }

  return valid({ kind: "cube", dimensions: dimensions.value });
}

/** Requer `recipe` validado por `validateCubeRecipe`. */
export function evaluateCube(recipe: CubeRecipe): CubeEvaluation {
  const halfExtents: Vector3 = [
    recipe.dimensions[0] / 2,
    recipe.dimensions[1] / 2,
    recipe.dimensions[2] / 2,
  ];

  const positions: Vector3[] = CUBE_VERTEX_SIGNS.map((signs): Vector3 => [
    signs[0] * halfExtents[0],
    signs[1] * halfExtents[1],
    signs[2] * halfExtents[2],
  ]);

  const triangleIndices = buildTriangleIndices();
  const edges = buildEdges();

  return {
    dimensions: recipe.dimensions,
    positions,
    faces: CUBE_FACES,
    edges,
    triangleIndices,
    localBounds: {
      minimum: [-halfExtents[0], -halfExtents[1], -halfExtents[2]],
      maximum: halfExtents,
    },
    topology: {
      vertexCount: positions.length,
      edgeCount: edges.length,
      faceCount: CUBE_FACES.length,
      triangleCount: triangleIndices.length / 3,
    },
  };
}

/** Cada quad vira (a,b,c) e (a,c,d), preservando o winding do loop. */
function buildTriangleIndices(): readonly number[] {
  const indices: number[] = [];
  for (const face of CUBE_FACES) {
    const [a, b, c, d] = face.vertexIndices;
    indices.push(a, b, c, a, c, d);
  }
  return indices;
}

/** Arestas únicas derivadas dos loops; ordem lexicográfica estável. */
function buildEdges(): readonly (readonly [number, number])[] {
  const edges = new Map<string, readonly [number, number]>();

  for (const face of CUBE_FACES) {
    const [a, b, c, d] = face.vertexIndices;
    const loopEdges: readonly (readonly [number, number])[] = [
      [a, b],
      [b, c],
      [c, d],
      [d, a],
    ];
    for (const [from, to] of loopEdges) {
      const edge: readonly [number, number] = from < to ? [from, to] : [to, from];
      edges.set(`${edge[0]}:${edge[1]}`, edge);
    }
  }

  return [...edges.values()].sort((left, right) => left[0] - right[0] || left[1] - right[1]);
}
