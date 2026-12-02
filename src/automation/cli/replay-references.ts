import { isRecord } from "../../engine/mathematics/value-guards.ts";
import type { CommandResponse } from "../../application/transactions/command-response.ts";

/** JSON Pointer RFC 6901: "" = raiz; tokens escapam ~1→/ e ~0→~. Sem eval/rede/arquivos. */
export function resolvePointer(value: unknown, pointer: string): unknown {
  if (pointer === "") {
    return value;
  }
  if (!pointer.startsWith("/")) {
    throw new Error(`JSON Pointer inválido: "${pointer}".`);
  }
  let current: unknown = value;
  for (const rawToken of pointer.slice(1).split("/")) {
    const token = rawToken.replaceAll("~1", "/").replaceAll("~0", "~");
    if (Array.isArray(current)) {
      current = current[Number(token)];
    } else if (isRecord(current)) {
      current = current[token];
    } else {
      throw new Error(`JSON Pointer "${pointer}" não navegável em valor primitivo.`);
    }
  }
  return current;
}

/**
 * Resolve apenas objetos com exatamente {$from, pointer}, buscando resposta de step
 * anterior por stepIdentifier. Dados de fixture são dados, nunca instruções; objetos
 * com keys extras NÃO são referências. Recursivo em objects/arrays.
 */
export function resolveFrom(
  value: unknown,
  responses: Readonly<Record<string, CommandResponse>>,
): unknown {
  if (Array.isArray(value)) {
    return value.map((element) => resolveFrom(element, responses));
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length === 2 && keys.includes("$from") && keys.includes("pointer")) {
      const stepIdentifier = value.$from;
      const pointer = value.pointer;
      if (typeof stepIdentifier !== "string" || typeof pointer !== "string") {
        throw new Error("$from/pointer devem ser strings.");
      }
      // hasOwn (review F03): "constructor"/"toString"/"__proto__" são steps desconhecidos.
      const response = Object.hasOwn(responses, stepIdentifier)
        ? responses[stepIdentifier]
        : undefined;
      if (response === undefined) {
        throw new Error(`$from referencia step desconhecido: "${stepIdentifier}".`);
      }
      return resolvePointer(response, pointer);
    }
    const resolved: Record<string, unknown> = {};
    for (const [key, element] of Object.entries(value)) {
      resolved[key] = resolveFrom(element, responses);
    }
    return resolved;
  }
  return value;
}

/** Comparação parcial recursiva: objects parciais, arrays exatos (fixtures README). */
export function matchesPartial(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((element, index) => matchesPartial(actual[index], element))
    );
  }
  if (isRecord(expected)) {
    if (!isRecord(actual)) {
      return false;
    }
    return Object.entries(expected).every(([key, element]) => matchesPartial(actual[key], element));
  }
  return actual === expected;
}
