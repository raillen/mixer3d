import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { validateVector3 } from "../../../engine/mathematics/vector3.ts";
import {
  validateObjectTransform,
  type ObjectTransform,
} from "../../../engine/mathematics/transform.ts";
import { evaluateCube } from "../../../engine/geometry/cube.ts";
import type { PrimitiveGeometry, SceneObject } from "../../../engine/document/document-data.ts";
import { mutationFailure, type MutationHandler } from "./mutation-handler.ts";

const IDENTITY_TRANSFORM: ObjectTransform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

/**
 * object.createPrimitive: geometria primitiva exclusiva + objeto root, visible true,
 * locked false, sem auto-select. Transform omitido é identidade. Uma entrada de Undo
 * (addObjectWithGeometry). Receita validada por evaluateCube (MIX-002), sem reparo.
 */
export const createPrimitive: MutationHandler = (context, input) => {
  if (context.document === null) {
    return mutationFailure("NOT_AVAILABLE", "object.createPrimitive exige um documento aberto.");
  }
  if (!isRecord(input)) {
    return mutationFailure("INVALID_INPUT", "arguments deve ser um objeto.", "/arguments");
  }
  if (!isSchemaText(input.name)) {
    return mutationFailure(
      "INVALID_INPUT",
      "name deve ser string de 1 a 128 caracteres.",
      "/arguments/name",
    );
  }
  if (input.kind !== "cube") {
    return mutationFailure("INVALID_INPUT", 'kind deve ser "cube".', "/arguments/kind");
  }
  if (!validateVector3(input.dimensions)) {
    return mutationFailure(
      "INVALID_INPUT",
      "dimensions deve ser tupla de três números finitos.",
      "/arguments/dimensions",
    );
  }
  // Cópia writer-owned (D-M6-2): tuples do caller nunca aliasam a entrada de history;
  // mutação posterior do request não corrompe undo/redo de create (mesma classe de F01/F03).
  const recipe = { kind: "cube", dimensions: [...input.dimensions] } as const;
  const cube = evaluateCube(recipe);
  if (!cube.success) {
    return mutationFailure("INVALID_INPUT", cube.message, "/arguments/dimensions");
  }
  const proposedTransform = input.transform === undefined ? IDENTITY_TRANSFORM : input.transform;
  if (!validateObjectTransform(proposedTransform)) {
    return mutationFailure(
      "INVALID_INPUT",
      "transform deve ser TRS válido (quaternion unitário, escala positiva).",
      "/arguments/transform",
    );
  }
  const transform: ObjectTransform = {
    translation: [...proposedTransform.translation],
    rotation: [...proposedTransform.rotation],
    scale: [...proposedTransform.scale],
  };

  const objectIdentifier = context.createIdentifier("object");
  const geometryIdentifier = context.createIdentifier("geometry");
  const object: SceneObject = {
    identifier: objectIdentifier,
    name: input.name,
    geometryIdentifier,
    parentIdentifier: null,
    transform,
    visible: true,
    locked: false,
  };
  const geometry: PrimitiveGeometry = { identifier: geometryIdentifier, kind: "primitive", recipe };
  return {
    success: true,
    kind: "authoring",
    patch: { kind: "addObjectWithGeometry", object, geometry },
    output: { objectIdentifier, geometryIdentifier },
    diagnostics: [],
  };
};
