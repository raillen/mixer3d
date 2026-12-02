import { expect } from "vitest";
import type { Vector3 } from "../../src/engine/mathematics/vector3.ts";

export interface Tolerance {
  readonly absolute: number;
  readonly relative: number;
}

/** Compara conforme o contrato: |a-b| <= absTol + relTol × max(|a|,|b|). */
export function expectWithinTolerance(
  actual: number,
  expected: number,
  tolerance: Tolerance,
): void {
  const bound =
    tolerance.absolute + tolerance.relative * Math.max(Math.abs(actual), Math.abs(expected));
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(bound);
}

export function toVector3(values: readonly number[], label: string): Vector3 {
  const [x, y, z] = values;
  if (x === undefined || y === undefined || z === undefined) {
    throw new Error(`${label} deve ter três coordenadas; recebeu ${values.length}.`);
  }
  return [x, y, z];
}

export function expectVectorWithinTolerance(
  actual: Vector3,
  expected: readonly number[],
  tolerance: Tolerance,
): void {
  const expectedVector = toVector3(expected, "vetor esperado");
  for (const axis of [0, 1, 2] as const) {
    expectWithinTolerance(actual[axis], expectedVector[axis], tolerance);
  }
}
