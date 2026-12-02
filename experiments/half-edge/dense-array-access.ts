/**
 * Guarded reads for dense arrays under noUncheckedIndexedAccess.
 * Indices are invariants of the mesh record; a missing slot is a corrupt
 * structure, so the guard throws instead of silently defaulting.
 */

export function intAt(array: Int32Array, index: number): number {
  const value = array[index];
  if (value === undefined) {
    throw new RangeError(`Int32Array index ${index} out of bounds (length ${array.length}).`);
  }
  return value;
}

export function floatAt(array: Float64Array, index: number): number {
  const value = array[index];
  if (value === undefined) {
    throw new RangeError(`Float64Array index ${index} out of bounds (length ${array.length}).`);
  }
  return value;
}

export function numberAt(array: readonly number[], index: number): number {
  const value = array[index];
  if (value === undefined) {
    throw new RangeError(`Array index ${index} out of bounds (length ${array.length}).`);
  }
  return value;
}

export function stringAt(array: readonly string[], index: number): string {
  const value = array[index];
  if (value === undefined) {
    throw new RangeError(`Identifier index ${index} out of bounds (length ${array.length}).`);
  }
  return value;
}
