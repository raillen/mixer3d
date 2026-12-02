import type { Bounds3 } from "../mathematics/bounds.ts";
import { invalid, success, type MathematicsResult } from "../mathematics/result.ts";
import { isRecord } from "../mathematics/value-guards.ts";
import { COORDINATE_LIMIT, validateVector3, type Vector3 } from "../mathematics/vector3.ts";

/** Receita do cubo: centrado na origem local, extremos em ±dimensions/2. */
export interface CubeRecipe {
  readonly kind: "cube";
  readonly dimensions: Vector3;
}

export interface CubeFace {
  readonly vertexIndices: readonly [number, number, number, number];
  readonly normal: Vector3;
}

/** Geometria avaliada desta fatia; não é malha editável nem recurso persistente. */
export interface EvaluatedCube {
  readonly vertices: readonly Vector3[];
  readonly faces: readonly CubeFace[];
  readonly edges: readonly (readonly [number, number])[];
  readonly triangleIndices: readonly number[];
  readonly topology: {
    readonly vertexCount: number;
    readonly edgeCount: number;
    readonly faceCount: number;
    readonly triangleCount: number;
  };
  readonly localBounds: Bounds3;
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

/** Valida a receita mesmo em chamada direta e devolve geometria avaliada. */
export function evaluateCube(recipe: CubeRecipe): MathematicsResult<EvaluatedCube> {
  const parsedRecipe = readCubeRecipe(recipe);
  if (!parsedRecipe.success) {
    return parsedRecipe;
  }

  const halfExtents: Vector3 = [
    parsedRecipe.value.dimensions[0] / 2,
    parsedRecipe.value.dimensions[1] / 2,
    parsedRecipe.value.dimensions[2] / 2,
  ];
  if (halfExtents.some((extent) => extent === 0 || !Number.isFinite(extent))) {
    return invalid(
      "recipe.dimensions",
      "dimensions não são representáveis: halfDimensions zerado por underflow.",
    );
  }

  const vertices: Vector3[] = CUBE_VERTEX_SIGNS.map((signs): Vector3 => [
    signs[0] * halfExtents[0],
    signs[1] * halfExtents[1],
    signs[2] * halfExtents[2],
  ]);
  const triangleIndices = buildTriangleIndices();
  const edges = buildEdges();

  return success({
    vertices,
    faces: cloneCubeFaces(),
    edges,
    triangleIndices,
    localBounds: {
      minimum: [-halfExtents[0], -halfExtents[1], -halfExtents[2]],
      maximum: halfExtents,
    },
    topology: {
      vertexCount: vertices.length,
      edgeCount: edges.length,
      faceCount: CUBE_FACES.length,
      triangleCount: triangleIndices.length / 3,
    },
  });
}

function readCubeRecipe(value: unknown): MathematicsResult<CubeRecipe> {
  if (!isRecord(value)) {
    return invalid("recipe", "recipe deve ser um objeto com kind e dimensions.");
  }
  if (value.kind !== "cube") {
    return invalid("recipe.kind", 'recipe.kind deve ser "cube".');
  }
  if (!validateVector3(value.dimensions)) {
    return invalid("recipe.dimensions", "dimensions deve ser uma tupla de três números finitos.");
  }
  if (value.dimensions.some((dimension) => dimension <= 0)) {
    return invalid(
      "recipe.dimensions",
      "dimensions deve conter apenas valores estritamente positivos.",
    );
  }
  if (value.dimensions.some((dimension) => dimension > COORDINATE_LIMIT)) {
    return invalid(
      "recipe.dimensions",
      `dimensions excede o limite de ${COORDINATE_LIMIT} por componente.`,
    );
  }

  return success({ kind: "cube", dimensions: value.dimensions });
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

/** Garante faces, loops e normais independentes a cada avaliação. */
function cloneCubeFaces(): CubeFace[] {
  return CUBE_FACES.map((face) => ({
    vertexIndices: [
      face.vertexIndices[0],
      face.vertexIndices[1],
      face.vertexIndices[2],
      face.vertexIndices[3],
    ],
    normal: [face.normal[0], face.normal[1], face.normal[2]],
  }));
}
