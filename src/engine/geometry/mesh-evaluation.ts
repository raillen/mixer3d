import type { Bounds3 } from "../mathematics/bounds.ts";
import { invalid, success, type MathematicsResult } from "../mathematics/result.ts";
import type { Vector3 } from "../mathematics/vector3.ts";
import { triangulatePolygonFace } from "./triangulate-polygon.ts";

/**
 * Avaliação comum de malhas (v0.2/v0.4): normais Newell, arestas únicas,
 * triangulação planar por ear-clipping e bounds. Receitas primitivas e malhas
 * editáveis compartilham a mesma saída para o renderer e as queries.
 */

export interface EvaluatedFace {
  readonly vertexIndices: readonly number[];
  readonly normal: Vector3;
}

export interface EvaluatedGeometry {
  readonly vertices: readonly Vector3[];
  readonly faces: readonly EvaluatedFace[];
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

/** Deriva normais (Newell), arestas únicas, triângulos por ear-clipping e bounds. */
export function assembleGeometry(
  vertices: readonly Vector3[],
  loops: readonly (readonly number[])[],
): MathematicsResult<EvaluatedGeometry> {
  const faces: EvaluatedFace[] = [];
  const edges = new Map<string, readonly [number, number]>();
  const triangleIndices: number[] = [];
  for (const loop of loops) {
    const normal = newellNormal(vertices, loop);
    if (normal === null) {
      return invalid("geometry", "geometria produz face degenerada (precisão insuficiente).");
    }
    const triangulated = triangulatePolygonFace(vertices, loop, normal);
    if (!triangulated.success) {
      return triangulated;
    }
    faces.push({ vertexIndices: loop, normal });
    loop.forEach((from, position) => {
      const to = loop[(position + 1) % loop.length] ?? from;
      const edge: readonly [number, number] = from < to ? [from, to] : [to, from];
      edges.set(`${edge[0]}:${edge[1]}`, edge);
    });
    triangleIndices.push(...triangulated.value);
  }
  return success({
    vertices,
    faces,
    edges: [...edges.values()].sort((left, right) => left[0] - right[0] || left[1] - right[1]),
    triangleIndices,
    localBounds: boundsOf(vertices),
    topology: {
      vertexCount: vertices.length,
      edgeCount: edges.size,
      faceCount: faces.length,
      triangleCount: triangleIndices.length / 3,
    },
  });
}

function newellNormal(vertices: readonly Vector3[], loop: readonly number[]): Vector3 | null {
  let x = 0;
  let y = 0;
  let z = 0;
  loop.forEach((index, position) => {
    const current = vertices[index] ?? [0, 0, 0];
    const next = vertices[loop[(position + 1) % loop.length] ?? index] ?? current;
    x += (current[1] - next[1]) * (current[2] + next[2]);
    y += (current[2] - next[2]) * (current[0] + next[0]);
    z += (current[0] - next[0]) * (current[1] + next[1]);
  });
  const magnitude = Math.hypot(x, y, z);
  return magnitude > 0 && Number.isFinite(magnitude)
    ? [x / magnitude, y / magnitude, z / magnitude]
    : null;
}

function boundsOf(vertices: readonly Vector3[]): Bounds3 {
  const minimum: [number, number, number] = [Infinity, Infinity, Infinity];
  const maximum: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const vertex of vertices) {
    for (const axis of [0, 1, 2] as const) {
      minimum[axis] = Math.min(minimum[axis], vertex[axis]);
      maximum[axis] = Math.max(maximum[axis], vertex[axis]);
    }
  }
  return { minimum, maximum };
}
