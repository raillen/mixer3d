import { invalid, success, type MathematicsResult } from "../mathematics/result.ts";
import type { Vector3 } from "../mathematics/vector3.ts";

/**
 * Triangulação planar por ear-clipping (MIX-020): projeta o laço CCW 3D no plano
 * ortonormal à normal Newell, rejeita contorno inválido ou autointersectante e
 * produz triângulos mantendo os índices originais dos vértices.
 *
 * Para quads convexos [0, 1, 2, 3], inicia o teste de orelha pelo canto 1 sozinha
 * (triângulo [0, 1, 2]), preservando a triangulação canônica [0, 1, 2] e [0, 2, 3].
 */

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

const AREA_EPSILON = 1e-12;
const INTERSECTION_EPSILON = 1e-9;

export function projectLoopTo2d(
  vertices: readonly Vector3[],
  loop: readonly number[],
  normal: Vector3,
): readonly Point2D[] {
  const origin = vertices[loop[0] ?? 0] ?? [0, 0, 0];
  const { tangent, bitangent } = planeBasis(normal);
  return loop.map((vertexIndex) => {
    const point = vertices[vertexIndex] ?? origin;
    const dx = point[0] - origin[0];
    const dy = point[1] - origin[1];
    const dz = point[2] - origin[2];
    return {
      x: dx * tangent[0] + dy * tangent[1] + dz * tangent[2],
      y: dx * bitangent[0] + dy * bitangent[1] + dz * bitangent[2],
    };
  });
}

/** Maior distância absoluta de qualquer vértice ao plano definido por centróide e normal. */
export function maxLoopPlanarityDeviation(
  vertices: readonly Vector3[],
  loop: readonly number[],
  normal: Vector3,
): number {
  if (loop.length <= 3) {
    return 0;
  }
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const index of loop) {
    const point = vertices[index];
    if (point === undefined) {
      return Number.POSITIVE_INFINITY;
    }
    cx += point[0];
    cy += point[1];
    cz += point[2];
  }
  cx /= loop.length;
  cy /= loop.length;
  cz /= loop.length;
  let maxDeviation = 0;
  for (const index of loop) {
    const point = vertices[index];
    if (point === undefined) {
      return Number.POSITIVE_INFINITY;
    }
    const distance = Math.abs(
      (point[0] - cx) * normal[0] + (point[1] - cy) * normal[1] + (point[2] - cz) * normal[2],
    );
    if (distance > maxDeviation) {
      maxDeviation = distance;
    }
  }
  return maxDeviation;
}

export function triangulatePolygonFace(
  vertices: readonly Vector3[],
  loop: readonly number[],
  normal: Vector3,
): MathematicsResult<readonly number[]> {
  if (loop.length < 3) {
    return invalid("geometry", "face deve ter pelo menos 3 vértices.");
  }
  if (!isFiniteVector3(normal) || Math.hypot(normal[0], normal[1], normal[2]) === 0) {
    return invalid("geometry", "normal da face inválida para triangulação.");
  }
  const seen = new Set<number>();
  for (const index of loop) {
    if (!Number.isInteger(index) || index < 0 || index >= vertices.length) {
      return invalid("geometry", `índice de vértice ${index} fora da faixa.`);
    }
    const point = vertices[index];
    if (point === undefined || !isFiniteVector3(point)) {
      return invalid("geometry", `vértice ${index} possui coordenada não finita.`);
    }
    if (seen.has(index)) {
      return invalid("geometry", `vértice ${index} repetido no laço da face.`);
    }
    seen.add(index);
  }
  const projected = projectLoopTo2d(vertices, loop, normal);
  const area = signedArea2d(projected);
  if (Math.abs(area) <= AREA_EPSILON) {
    return invalid("geometry", "face com área planar nula não pode ser triangulada.");
  }
  if (loop.length === 3) {
    const [a, b, c] = loop;
    if (a === undefined || b === undefined || c === undefined) {
      return invalid("geometry", "triângulo inválido.");
    }
    return success([a, b, c]);
  }

  if (has2dSelfIntersection(projected)) {
    return invalid("geometry", "contorno poligonal autointersectante não pode ser triangulado.");
  }

  const orientation = area >= 0 ? 1 : -1;
  return clipEars(loop, projected, orientation);
}

export function has2dSelfIntersection(points: readonly Point2D[]): boolean {
  const count = points.length;
  for (let i = 0; i < count; i += 1) {
    const a1 = points[i];
    const a2 = points[(i + 1) % count];
    if (a1 === undefined || a2 === undefined) {
      return true;
    }
    if (Math.hypot(a2.x - a1.x, a2.y - a1.y) <= INTERSECTION_EPSILON) {
      return true;
    }
    for (let j = i + 1; j < count; j += 1) {
      const adjacent = j === i + 1 || (i === 0 && j === count - 1);
      if (adjacent) {
        continue;
      }
      const b1 = points[j];
      const b2 = points[(j + 1) % count];
      if (b1 === undefined || b2 === undefined) {
        return true;
      }
      if (segmentsIntersect2d(a1, a2, b1, b2)) {
        return true;
      }
    }
  }
  return false;
}

function clipEars(
  loop: readonly number[],
  projected: readonly Point2D[],
  orientation: 1 | -1,
): MathematicsResult<readonly number[]> {
  const ring = loop.map((_, cornerIndex) => cornerIndex);
  const triangles: number[] = [];
  // Começar pelo canto 1 faz quad convexo [0,1,2,3] emitir [0,1,2] e [0,2,3].
  let cursor = 1 % ring.length;
  let guardSteps = 0;
  const maxSteps = ring.length * ring.length * 2;
  let allowCollinear = false;

  while (ring.length > 3) {
    if (guardSteps > maxSteps) {
      if (!allowCollinear) {
        allowCollinear = true;
        guardSteps = 0;
      } else {
        return invalid("geometry", "falha ao triangular contorno poligonal (não simples).");
      }
    }
    guardSteps += 1;

    const ringCount = ring.length;
    const prevRingPos = (cursor + ringCount - 1) % ringCount;
    const nextRingPos = (cursor + 1) % ringCount;
    const prevCorner = ring[prevRingPos];
    const currCorner = ring[cursor];
    const nextCorner = ring[nextRingPos];
    if (prevCorner === undefined || currCorner === undefined || nextCorner === undefined) {
      return invalid("geometry", "índice de anel inválido na triangulação.");
    }

    if (isEar(ring, projected, prevCorner, currCorner, nextCorner, orientation, allowCollinear)) {
      const v0 = loop[prevCorner];
      const v1 = loop[currCorner];
      const v2 = loop[nextCorner];
      if (v0 === undefined || v1 === undefined || v2 === undefined) {
        return invalid("geometry", "índice de vértice ausente na triangulação.");
      }
      triangles.push(v0, v1, v2);
      ring.splice(cursor, 1);
      cursor = cursor % ring.length;
      guardSteps = 0;
      allowCollinear = false;
    } else {
      cursor = (cursor + 1) % ring.length;
    }
  }

  const [last0, last1, last2] = ring;
  if (last0 === undefined || last1 === undefined || last2 === undefined) {
    return invalid("geometry", "triângulo final inválido na triangulação.");
  }
  const v0 = loop[last0];
  const v1 = loop[last1];
  const v2 = loop[last2];
  if (v0 === undefined || v1 === undefined || v2 === undefined) {
    return invalid("geometry", "índice final ausente na triangulação.");
  }
  triangles.push(v0, v1, v2);
  return success(triangles);
}

function isEar(
  ring: readonly number[],
  projected: readonly Point2D[],
  prevCorner: number,
  currCorner: number,
  nextCorner: number,
  orientation: 1 | -1,
  allowCollinear: boolean,
): boolean {
  const a = projected[prevCorner];
  const b = projected[currCorner];
  const c = projected[nextCorner];
  if (a === undefined || b === undefined || c === undefined) {
    return false;
  }
  const signedCross = cross2d(a, b, c) * orientation;
  if (allowCollinear ? signedCross < -AREA_EPSILON : signedCross <= AREA_EPSILON) {
    return false;
  }
  for (const candidateCorner of ring) {
    if (
      candidateCorner === prevCorner ||
      candidateCorner === currCorner ||
      candidateCorner === nextCorner
    ) {
      continue;
    }
    const point = projected[candidateCorner];
    if (point !== undefined && pointInTriangle2d(point, a, b, c, orientation)) {
      return false;
    }
  }
  return true;
}

function pointInTriangle2d(
  p: Point2D,
  a: Point2D,
  b: Point2D,
  c: Point2D,
  orientation: 1 | -1,
): boolean {
  const c1 = cross2d(a, b, p) * orientation;
  const c2 = cross2d(b, c, p) * orientation;
  const c3 = cross2d(c, a, p) * orientation;
  return c1 >= -INTERSECTION_EPSILON && c2 >= -INTERSECTION_EPSILON && c3 >= -INTERSECTION_EPSILON;
}

function segmentsIntersect2d(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): boolean {
  const d1 = cross2d(b1, b2, a1);
  const d2 = cross2d(b1, b2, a2);
  const d3 = cross2d(a1, a2, b1);
  const d4 = cross2d(a1, a2, b2);

  if (
    ((d1 > INTERSECTION_EPSILON && d2 < -INTERSECTION_EPSILON) ||
      (d1 < -INTERSECTION_EPSILON && d2 > INTERSECTION_EPSILON)) &&
    ((d3 > INTERSECTION_EPSILON && d4 < -INTERSECTION_EPSILON) ||
      (d3 < -INTERSECTION_EPSILON && d4 > INTERSECTION_EPSILON))
  ) {
    return true;
  }
  if (Math.abs(d1) <= INTERSECTION_EPSILON && onSegment2d(b1, b2, a1)) {
    return true;
  }
  if (Math.abs(d2) <= INTERSECTION_EPSILON && onSegment2d(b1, b2, a2)) {
    return true;
  }
  if (Math.abs(d3) <= INTERSECTION_EPSILON && onSegment2d(a1, a2, b1)) {
    return true;
  }
  if (Math.abs(d4) <= INTERSECTION_EPSILON && onSegment2d(a1, a2, b2)) {
    return true;
  }
  return false;
}

function onSegment2d(a: Point2D, b: Point2D, p: Point2D): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - INTERSECTION_EPSILON &&
    p.x <= Math.max(a.x, b.x) + INTERSECTION_EPSILON &&
    p.y >= Math.min(a.y, b.y) - INTERSECTION_EPSILON &&
    p.y <= Math.max(a.y, b.y) + INTERSECTION_EPSILON
  );
}

function signedArea2d(points: readonly Point2D[]): number {
  let twiceArea = 0;
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    if (current !== undefined && next !== undefined) {
      twiceArea += current.x * next.y - next.x * current.y;
    }
  }
  return twiceArea * 0.5;
}

function cross2d(origin: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
}

function planeBasis(normal: Vector3): { readonly tangent: Vector3; readonly bitangent: Vector3 } {
  const reference: Vector3 = Math.abs(normal[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const tx = reference[1] * normal[2] - reference[2] * normal[1];
  const ty = reference[2] * normal[0] - reference[0] * normal[2];
  const tz = reference[0] * normal[1] - reference[1] * normal[0];
  const tLen = Math.hypot(tx, ty, tz);
  const tangent: Vector3 = tLen > 0 ? [tx / tLen, ty / tLen, tz / tLen] : [1, 0, 0];
  const bitangent: Vector3 = [
    normal[1] * tangent[2] - normal[2] * tangent[1],
    normal[2] * tangent[0] - normal[0] * tangent[2],
    normal[0] * tangent[1] - normal[1] * tangent[0],
  ];
  return { tangent, bitangent };
}

function isFiniteVector3(vector: Vector3): boolean {
  return Number.isFinite(vector[0]) && Number.isFinite(vector[1]) && Number.isFinite(vector[2]);
}
