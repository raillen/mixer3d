import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import {
  validateObjectTransform,
  type ObjectTransform,
} from "../../../engine/mathematics/transform.ts";
import { evaluatePrimitive, readPrimitiveRecipe } from "../../../engine/geometry/primitive.ts";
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
 * (addObjectWithGeometry). Receita validada pelo engine (primitive.ts), sem reparo.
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
  // Receita = argumentos menos name/transform; a validação do engine é a canônica.
  const { name, transform: requestedTransform, ...proposedRecipe } = input;
  // Cópia writer-owned (D-M6-2): tuples do caller nunca aliasam a entrada de history;
  // mutação posterior do request não corrompe undo/redo de create (mesma classe de F01/F03).
  const recipe = readPrimitiveRecipe(proposedRecipe);
  if (!recipe.success) {
    return mutationFailure(
      "INVALID_INPUT",
      recipe.message,
      recipe.fieldPath.replace(/^recipe\.?/, "/arguments/").replace(/\/$/, ""),
    );
  }
  const evaluated = evaluatePrimitive(recipe.value);
  if (!evaluated.success) {
    return mutationFailure("INVALID_INPUT", evaluated.message, "/arguments");
  }
  const proposedTransform = requestedTransform ?? IDENTITY_TRANSFORM;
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
    name,
    geometryIdentifier,
    parentIdentifier: null,
    transform,
    visible: true,
    locked: false,
  };
  const geometry: PrimitiveGeometry = {
    identifier: geometryIdentifier,
    kind: "primitive",
    recipe: recipe.value,
  };
  return {
    success: true,
    kind: "authoring",
    patch: { kind: "addObjectWithGeometry", object, geometry },
    output: { objectIdentifier, geometryIdentifier },
    diagnostics: [],
  };
};
