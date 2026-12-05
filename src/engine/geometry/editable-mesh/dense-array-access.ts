/**
 * Leituras guardadas de arrays densos sob `noUncheckedIndexedAccess`. Índices são
 * invariantes do registro de malha; slot ausente é estrutura corrompida, então a
 * leitura lança em vez de devolver um valor padrão silencioso.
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

export function identifierAt(array: readonly string[], index: number): string {
  const value = array[index];
  if (value === undefined) {
    throw new RangeError(`Identifier index ${index} out of bounds (length ${array.length}).`);
  }
  return value;
}
