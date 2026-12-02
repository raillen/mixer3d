import { boundsCorners, type Bounds } from "./bounds";
import { rotateVectorByQuaternion, validateQuaternion, type Quaternion } from "./quaternion";
import { isRecord } from "./value-guards";
import { invalid, valid, type ValidationResult } from "./validation-result";
import {
  normalizeNegativeZero,
  validatePositiveVector3,
  validateVector3,
  type Vector3,
} from "./vector3";

/** TRS local: aplicado como `T × R × S` sobre o ponto do objeto. */
export interface ObjectTransform {
  readonly translation: Vector3;
  readonly rotation: Quaternion;
  readonly scale: Vector3;
}

export function validateObjectTransform(
  input: unknown,
  path = "transform",
): ValidationResult<ObjectTransform> {
  if (!isRecord(input)) {
    return invalid(`${path} deve ser um objeto com translation, rotation e scale.`, path);
  }

  const translation = validateVector3(input.translation, `${path}.translation`);
  if (!translation.ok) {
    return translation;
  }

  const rotation = validateQuaternion(input.rotation, `${path}.rotation`);
  if (!rotation.ok) {
    return rotation;
  }

  const scale = validatePositiveVector3(input.scale, `${path}.scale`);
  if (!scale.ok) {
    return scale;
  }

  return valid({
    translation: translation.value,
    rotation: rotation.value,
    scale: scale.value,
  });
}

/**
 * Aplica escala, depois rotação, depois translação (local = `T × R × S`).
 * Requer `transform` validado por `validateObjectTransform`.
 */
export function transformPoint(point: Vector3, transform: ObjectTransform): Vector3 {
  const scaled: Vector3 = [
    point[0] * transform.scale[0],
    point[1] * transform.scale[1],
    point[2] * transform.scale[2],
  ];
  const rotated = rotateVectorByQuaternion(scaled, transform.rotation);

  return [
    normalizeNegativeZero(rotated[0] + transform.translation[0]),
    normalizeNegativeZero(rotated[1] + transform.translation[1]),
    normalizeNegativeZero(rotated[2] + transform.translation[2]),
  ];
}

/**
 * AABB do volume transformado: transforma os oito cantos e reencapsula.
 * Coordenadas derivadas podem exceder `COORDINATE_LIMIT`; não são truncadas.
 * Requer `transform` validado por `validateObjectTransform`.
 */
export function transformBounds(bounds: Bounds, transform: ObjectTransform): Bounds {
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

  for (const corner of boundsCorners(bounds)) {
    const worldCorner = transformPoint(corner, transform);
    for (const axis of [0, 1, 2] as const) {
      minimum[axis] = Math.min(minimum[axis], worldCorner[axis]);
      maximum[axis] = Math.max(maximum[axis], worldCorner[axis]);
    }
  }

  return {
    minimum: [
      normalizeNegativeZero(minimum[0]),
      normalizeNegativeZero(minimum[1]),
      normalizeNegativeZero(minimum[2]),
    ],
    maximum: [
      normalizeNegativeZero(maximum[0]),
      normalizeNegativeZero(maximum[1]),
      normalizeNegativeZero(maximum[2]),
    ],
  };
}
