import { getGeometryById, getObjectById } from "../../engine/document/document-lookup.ts";
import { evaluatePrimitive } from "../../engine/geometry/primitive.ts";
import { calculateWorldBounds } from "../../engine/geometry/world-bounds.ts";
import { projectBounds, projectSceneObject } from "./object-projection.ts";
import {
  queryFailure,
  readRequiredObjectIdentifier,
  toQueryFailure,
  type QueryHandler,
} from "./query-handler.ts";

/** Objeto + receita + topologia + bounds avaliados; ID inexistente → NOT_FOUND. */
export const inspectObject: QueryHandler = (context, input) => {
  const identifier = readRequiredObjectIdentifier(input);
  if (!identifier.success) {
    return toQueryFailure(identifier);
  }
  const document = context.document?.document ?? null;
  if (document === null) {
    return queryFailure(
      "NOT_FOUND",
      `objeto "${identifier.value}" não existe: nenhum documento aberto.`,
      "/objectIdentifier",
    );
  }
  const object = getObjectById(document, identifier.value);
  if (object === null) {
    return queryFailure(
      "NOT_FOUND",
      `objeto "${identifier.value}" não existe.`,
      "/objectIdentifier",
    );
  }
  const geometry = getGeometryById(document, object.geometryIdentifier);
  if (geometry === null) {
    return queryFailure(
      "INVALID_DOCUMENT",
      `geometria "${object.geometryIdentifier}" do objeto não existe.`,
      "/objectIdentifier",
    );
  }
  const evaluated = evaluatePrimitive(geometry.recipe);
  if (!evaluated.success) {
    return queryFailure("INVALID_INPUT", evaluated.message, "/objectIdentifier");
  }
  const worldBounds = calculateWorldBounds(evaluated.value, object.transform);
  if (!worldBounds.success) {
    return queryFailure("INVALID_INPUT", worldBounds.message, "/objectIdentifier");
  }
  return {
    success: true,
    output: {
      object: projectSceneObject(object),
      recipe: { ...geometry.recipe },
      topology: evaluated.value.topology,
      localBounds: projectBounds(evaluated.value.localBounds),
      worldBounds: projectBounds(worldBounds.value),
    },
    diagnostics: [],
  };
};
