import { getGeometryById, getObjectById } from "../../engine/document/document-lookup.ts";
import { evaluateDocumentGeometry } from "../../engine/document/evaluate-document-geometry.ts";
import { calculateWorldBounds } from "../../engine/geometry/world-bounds.ts";
import { projectBounds, projectSceneObject } from "./object-projection.ts";
import {
  queryFailure,
  readRequiredObjectIdentifier,
  toQueryFailure,
  type QueryHandler,
} from "./query-handler.ts";

/** Objeto + geometria avaliada + topologia + bounds; ID inexistente → NOT_FOUND. */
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
  const evaluated = evaluateDocumentGeometry(geometry);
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
      geometry: {
        vertices: evaluated.value.vertices.map((vertex) => [...vertex]),
        faces: evaluated.value.faces.map((face) => ({
          vertexIndices: [...face.vertexIndices],
          normal: [...face.normal] as [number, number, number],
        })),
      },
      topology: evaluated.value.topology,
      localBounds: projectBounds(evaluated.value.localBounds),
      worldBounds: projectBounds(worldBounds.value),
    },
    diagnostics: [],
  };
};
