/**
 * Resultado de validação de entrada matemática. A fundação não lança em dados
 * inválidos vindos de fora; devolve código para o chamador decidir.
 */
export type ValidationCode = "INVALID_INPUT";

export interface ValidationDiagnostic {
  readonly code: ValidationCode;
  /** Caminho do campo no contrato de origem, por exemplo `transform.scale`. */
  readonly path: string;
  readonly message: string;
}

export type ValidationResult<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly diagnostic: ValidationDiagnostic };

export function valid<Value>(value: Value): ValidationResult<Value> {
  return { ok: true, value };
}

export function invalid(message: string, path: string): ValidationResult<never> {
  return { ok: false, diagnostic: { code: "INVALID_INPUT", path, message } };
}
