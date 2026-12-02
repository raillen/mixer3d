import { isNumberTuple } from "./value-guards";
import { invalid, valid, type ValidationResult } from "./validation-result";

/** Tupla canônica `[x, y, z]` em unidades do documento. */
export type Vector3 = readonly [number, number, number];

/**
 * Limite de magnitude para coordenadas, dimensões e escala autoradas (v0.1).
 * Limites de entrada não se aplicam a bounds derivados de transformação.
 */
export const COORDINATE_LIMIT = 1_000_000;

export function validateVector3(input: unknown, path = "vector3"): ValidationResult<Vector3> {
  if (!isNumberTuple(input, 3)) {
    return invalid(`${path} deve ser uma tupla de três números.`, path);
  }

  const [horizontal, vertical, depth] = input;
  if (horizontal === undefined || vertical === undefined || depth === undefined) {
    return invalid(`${path} deve ser uma tupla de três números.`, path);
  }

  const vector: Vector3 = [horizontal, vertical, depth];
  for (const coordinate of vector) {
    if (!Number.isFinite(coordinate)) {
      return invalid(`${path} contém coordenada não finita.`, path);
    }
    if (Math.abs(coordinate) > COORDINATE_LIMIT) {
      return invalid(`${path} excede o limite de coordenada de ${COORDINATE_LIMIT}.`, path);
    }
  }

  return valid(vector);
}

/** Dimensões e escala exigem valores estritamente positivos; `-0` é rejeitado. */
export function validatePositiveVector3(
  input: unknown,
  path = "vector3",
): ValidationResult<Vector3> {
  const result = validateVector3(input, path);
  if (!result.ok) {
    return result;
  }

  if (result.value.some((coordinate) => coordinate <= 0)) {
    return invalid(`${path} deve conter apenas valores estritamente positivos.`, path);
  }

  return result;
}

/** Normaliza `-0` para `0`, evitando zeros negativos em saídas canônicas. */
export function normalizeNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}
