import type { Bounds3 } from "../mathematics/bounds.ts";
import { invalid, success, type MathematicsResult } from "../mathematics/result.ts";
import {
  transformPoint,
  validateObjectTransform,
  type ObjectTransform,
} from "../mathematics/transform.ts";
import { isRecord } from "../mathematics/value-guards.ts";
import { validateVector3 } from "../mathematics/vector3.ts";
import type { EvaluatedGeometry } from "./primitive.ts";

/**
 * AABB world de uma geometria avaliada: transforma todos os vértices e
 * reencapsula por eixo. Bounds derivados podem exceder o limite de autoria.
 */
export function calculateWorldBounds(
  cube: Pick<EvaluatedGeometry, "vertices">,
  transform: ObjectTransform,
): MathematicsResult<Bounds3> {
  if (!isRecord(cube) || !Array.isArray(cube.vertices)) {
    return invalid("cube.vertices", "cube deve ser geometria avaliada com um array de vértices.");
  }
  if (cube.vertices.length === 0) {
    return invalid("cube.vertices", "geometria avaliada não possui vértices.");
  }
  if (!validateObjectTransform(transform)) {
    return invalid("transform", "transform deve ser um TRS válido para calcular bounds.");
  }

  const minimum: [number, number, number] = [
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
    Number.POSITIVE_INFINITY,
  ];
  const maximum: [number, number, number] = [
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ];

  for (const vertex of cube.vertices) {
    if (!validateVector3(vertex)) {
      return invalid("cube.vertices", "geometria avaliada contém vértice não finito.");
    }

    const worldVertex = transformPoint(vertex, transform);
    if (!worldVertex.success) {
      return worldVertex;
    }

    for (const axis of [0, 1, 2] as const) {
      minimum[axis] = Math.min(minimum[axis], worldVertex.value[axis]);
      maximum[axis] = Math.max(maximum[axis], worldVertex.value[axis]);
    }
  }

  if (!validateVector3(minimum) || !validateVector3(maximum)) {
    return invalid(
      "cube.vertices",
      "bounds world resultantes excederam o intervalo finito representável.",
    );
  }

  return success({ minimum, maximum });
}
