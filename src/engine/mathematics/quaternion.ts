import { isNumberTuple } from "./value-guards.ts";
import type { Vector3 } from "./vector3.ts";

/** Quaternion canônico `[x, y, z, w]`. Identidade: `[0, 0, 0, 1]`. */
export type Quaternion = readonly [number, number, number, number];

/** Tolerância absoluta de `|norma - 1|` para aceitar um quaternion como unitário. */
export const QUATERNION_UNIT_TOLERANCE = 1e-6;

/** Shape, componentes em `[-1, 1]`, finitude e norma unitária na tolerância. */
export function validateQuaternion(value: unknown): value is Quaternion {
  if (!isNumberTuple(value, 4)) {
    return false;
  }

  const [x, y, z, w] = value;
  if (x === undefined || y === undefined || z === undefined || w === undefined) {
    return false;
  }

  const componentsAreValid = [x, y, z, w].every(
    (component) => Number.isFinite(component) && Math.abs(component) <= 1,
  );
  if (!componentsAreValid) {
    return false;
  }

  return Math.abs(Math.hypot(x, y, z, w) - 1) <= QUATERNION_UNIT_TOLERANCE;
}

/**
 * Rotação interna: normaliza uma cópia para avaliar dentro da tolerância, sem
 * alterar o quaternion armazenado. Entradas já validadas.
 * Retorna `null` se qualquer cálculo intermediário ou final produzir valor não finito.
 */
export function tryRotateVector(vector: Vector3, rotation: Quaternion): Vector3 | null {
  const norm = Math.hypot(rotation[0], rotation[1], rotation[2], rotation[3]);
  if (!Number.isFinite(norm) || norm === 0) {
    return null;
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
  if (!Number.isFinite(crossX) || !Number.isFinite(crossY) || !Number.isFinite(crossZ)) {
    return null;
  }

  const deltaX = 2 * (w * crossX + y * crossZ - z * crossY);
  const deltaY = 2 * (w * crossY + z * crossX - x * crossZ);
  const deltaZ = 2 * (w * crossZ + x * crossY - y * crossX);
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY) || !Number.isFinite(deltaZ)) {
    return null;
  }

  const rotated: Vector3 = [vx + deltaX, vy + deltaY, vz + deltaZ];
  if (!rotated.every(Number.isFinite)) {
    return null;
  }

  return rotated;
}

/**
 * Rotação interna: normaliza uma cópia para avaliar dentro da tolerância, sem
 * alterar o quaternion armazenado. Entradas já validadas.
 */
export function rotateVector(vector: Vector3, rotation: Quaternion): Vector3 {
  const rotated = tryRotateVector(vector, rotation);
  if (rotated === null) {
    throw new RangeError("Quaternion rotation must be finite and yield finite coordinates.");
  }
  return rotated;
}
