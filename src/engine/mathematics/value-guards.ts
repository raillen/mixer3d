/** Guardas de forma para dados que chegam como `unknown` na fronteira. */

export function isRecord(input: unknown): input is Readonly<Record<string, unknown>> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

export function isNumberTuple(input: unknown, expectedLength: number): input is readonly number[] {
  if (!Array.isArray(input)) {
    return false;
  }

  const elements: readonly unknown[] = input;
  return (
    elements.length === expectedLength && elements.every((element) => typeof element === "number")
  );
}
