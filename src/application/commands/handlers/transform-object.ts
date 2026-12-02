import { getObjectById } from "../../../engine/document/document-lookup.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import {
  validateObjectTransform,
  type ObjectTransform,
} from "../../../engine/mathematics/transform.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import type { JsonObject } from "../command-descriptor.ts";
import { transformsEqual } from "../../history/document-history.ts";
import { mutationFailure, type MutationHandler } from "./mutation-handler.ts";

/**
 * object.transform: TRS absoluto sobre objeto existente/unlocked. Patch before/after,
 * +1 revision salvo no-op. No-op compara valores canônicos exatos com equivalência de
 * hemisfério q/-q APENAS para comparação (não normaliza nem altera o documento).
 */
export const transformObject: MutationHandler = (context, input) => {
  const document = context.document?.document ?? null;
  if (document === null) {
    return mutationFailure("NOT_AVAILABLE", "object.transform exige um documento aberto.");
  }
  if (!isRecord(input) || !isSchemaText(input.objectIdentifier)) {
    return mutationFailure(
      "INVALID_INPUT",
      "objectIdentifier deve ser string de 1 a 128 caracteres.",
      "/arguments/objectIdentifier",
    );
  }
  if (!validateObjectTransform(input.transform)) {
    return mutationFailure(
      "INVALID_INPUT",
      "transform deve ser TRS válido (quaternion unitário, escala positiva).",
      "/arguments/transform",
    );
  }
  const object = getObjectById(document, input.objectIdentifier);
  if (object === null) {
    return mutationFailure(
      "NOT_FOUND",
      `objeto "${input.objectIdentifier}" não existe.`,
      "/arguments/objectIdentifier",
      [input.objectIdentifier],
    );
  }
  if (object.locked) {
    return mutationFailure(
      "LOCKED",
      `objeto "${input.objectIdentifier}" está locked.`,
      "/arguments/objectIdentifier",
      [input.objectIdentifier],
    );
  }
  const before = object.transform;
  const after = input.transform;
  const output: JsonObject = {
    objectIdentifier: object.identifier,
    transform: {
      translation: [...after.translation],
      rotation: [...after.rotation],
      scale: [...after.scale],
    },
  };
  if (isNoOpTransform(before, after)) {
    return { success: true, kind: "noChange", output, diagnostics: [] };
  }
  return {
    success: true,
    kind: "authoring",
    patch: {
      kind: "replaceObjectTransform",
      objectIdentifier: object.identifier,
      before: copyTransform(before),
      after: copyTransform(after),
    },
    output,
    diagnostics: [],
  };
};

/**
 * Cópia writer-owned no limite autoral (D-M6-1/F03): tuples do caller/documento nunca
 * aliasam a entrada de history nem o output; mutação posterior do caller não quebra undo.
 */
function copyTransform(transform: ObjectTransform): ObjectTransform {
  return {
    translation: [...transform.translation],
    rotation: [...transform.rotation],
    scale: [...transform.scale],
  };
}

/**
 * q e -q representam a mesma rotação; equivalência só para comparação, nunca mutação.
 * Exportada para reuso no preview (tool.update/commit) — mesma regra de no-op, sem duplicar.
 */
export function isNoOpTransform(before: ObjectTransform, after: ObjectTransform): boolean {
  if (transformsEqual(before, after)) {
    return true;
  }
  const negated: ObjectTransform = {
    translation: after.translation,
    rotation: [-after.rotation[0], -after.rotation[1], -after.rotation[2], -after.rotation[3]],
    scale: after.scale,
  };
  return transformsEqual(before, negated);
}
