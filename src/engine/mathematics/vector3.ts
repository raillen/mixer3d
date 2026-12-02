import { isNumberTuple } from "./value-guards.ts";

/** Tupla canônica `[x, y, z]` em unidades do documento. */
export type Vector3 = readonly [number, number, number];

/**
 * Limite de magnitude para coordenadas, dimensões e escala autoradas (v0.1).
 * Aplicado pelos campos `translation`, `dimensions` e `scale`; não vale para
 * valores derivados como bounds.
 */
export const COORDINATE_LIMIT = 1_000_000;

/** Shape e finitude; limites de autoria pertencem ao contexto do campo. */
export function validateVector3(value: unknown): value is Vector3 {
  if (!isNumberTuple(value, 3)) {
    return false;
  }

  const [x, y, z] = value;
  if (x === undefined || y === undefined || z === undefined) {
    return false;
  }

  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
}
