import { isNumberTuple } from "./value-guards";
import { invalid, valid, type ValidationResult } from "./validation-result";
import { normalizeNegativeZero, type Vector3 } from "./vector3";

/** Quaternion canônico `[x, y, z, w]`. Identidade: `[0, 0, 0, 1]`. */
export type Quaternion = readonly [number, number, number, number];

/** Tolerância absoluta de `|norma - 1|` para aceitar um quaternion como unitário. */
export const QUATERNION_UNIT_TOLERANCE = 1e-6;

export function quaternionNorm(quaternion: Quaternion): number {
  return Math.hypot(quaternion[0], quaternion[1], quaternion[2], quaternion[3]);
}

export function validateQuaternion(
  input: unknown,
  path = "rotation",
): ValidationResult<Quaternion> {
  if (!isNumberTuple(input, 4)) {
    return invalid(`${path} deve ser uma tupla de quatro números.`, path);
  }

  const [x, y, z, w] = input;
  if (x === undefined || y === undefined || z === undefined || w === undefined) {
    return invalid(`${path} deve ser uma tupla de quatro números.`, path);
  }

  const quaternion: Quaternion = [x, y, z, w];
  const norm = quaternionNorm(quaternion);
  if (!Number.isFinite(norm)) {
    return invalid(`${path} contém componente não finita.`, path);
  }
  if (Math.abs(norm - 1) > QUATERNION_UNIT_TOLERANCE) {
    return invalid(
      `${path} não é unitário (norma ${norm}; tolerância ${QUATERNION_UNIT_TOLERANCE}).`,
      path,
    );
  }

  return valid(quaternion);
}

/**
 * Rotaciona um ponto por `rotation` (ordem correta de aplicação: rotação
 * pura). A quaternion é normalizada localmente; a fonte não é alterada.
 * Entradas devem ter sido validadas por `validateQuaternion`.
 */
export function rotateVectorByQuaternion(vector: Vector3, rotation: Quaternion): Vector3 {
  const norm = quaternionNorm(rotation);
  if (!Number.isFinite(norm) || norm === 0) {
    throw new RangeError("Quaternion must be finite and non-zero to rotate a vector.");
  }

  const x = rotation[0] / norm;
  const y = rotation[1] / norm;
  const z = rotation[2] / norm;
  const w = rotation[3] / norm;

  const [vx, vy, vz] = vector;

  // v' = v + 2w(q × v) + 2q × (q × v)
  const crossX = y * vz - z * vy;
  const crossY = z * vx - x * vz;
  const crossZ = x * vy - y * vx;

  return [
    normalizeNegativeZero(vx + 2 * (w * crossX + y * crossZ - z * crossY)),
    normalizeNegativeZero(vy + 2 * (w * crossY + z * crossX - x * crossZ)),
    normalizeNegativeZero(vz + 2 * (w * crossZ + x * crossY - y * crossX)),
  ];
}
