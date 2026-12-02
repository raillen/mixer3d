/** Resultado discriminado das operações matemáticas que podem falhar. */
export type MathematicsResult<Value> =
  | { readonly success: true; readonly value: Value }
  | {
      readonly success: false;
      readonly code: "INVALID_INPUT";
      readonly fieldPath: string;
      readonly message: string;
    };

export function success<Value>(value: Value): MathematicsResult<Value> {
  return { success: true, value };
}

export function invalid(fieldPath: string, message: string): MathematicsResult<never> {
  return { success: false, code: "INVALID_INPUT", fieldPath, message };
}
