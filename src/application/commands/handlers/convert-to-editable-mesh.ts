import { getGeometryById, getObjectById } from "../../../engine/document/document-lookup.ts";
import type { EditableMeshGeometry } from "../../../engine/document/document-data.ts";
import { evaluateDocumentGeometry } from "../../../engine/document/evaluate-document-geometry.ts";
import { buildEditableMesh } from "../../../engine/geometry/editable-mesh/build-editable-mesh.ts";
import { toEditableMeshWire } from "../../../engine/geometry/editable-mesh/serialize-editable-mesh.ts";
import type { PolygonSoup } from "../../../engine/geometry/editable-mesh/editable-mesh.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import type { JsonObject } from "../command-descriptor.ts";
import { mutationFailure, type MutationHandler } from "./mutation-handler.ts";

/**
 * object.convertToEditableMesh: primitiva → malha half-edge com os mesmos IDs de
 * geometria/objeto. Uma entrada de Undo (replaceGeometry). Já editável é noChange
 * (não polui histórico). IDs de elementos vêm do gerador do host, sem reuso.
 */
export const convertToEditableMesh: MutationHandler = (context, input) => {
  const document = context.document?.document ?? null;
  if (document === null) {
    return mutationFailure(
      "NOT_AVAILABLE",
      "object.convertToEditableMesh exige um documento aberto.",
    );
  }
  if (!isRecord(input) || !isSchemaText(input.objectIdentifier)) {
    return mutationFailure(
      "INVALID_INPUT",
      "objectIdentifier deve ser string de 1 a 128 caracteres.",
      "/arguments/objectIdentifier",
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
  const geometry = getGeometryById(document, object.geometryIdentifier);
  if (geometry === null) {
    return mutationFailure(
      "INVALID_DOCUMENT",
      `geometria "${object.geometryIdentifier}" do objeto não existe.`,
      "/arguments/objectIdentifier",
      [object.identifier],
    );
  }
  const output: JsonObject = {
    objectIdentifier: object.identifier,
    geometryIdentifier: geometry.identifier,
  };
  if (geometry.kind === "editableMesh") {
    return { success: true, kind: "noChange", output, diagnostics: [] };
  }
  const evaluated = evaluateDocumentGeometry(geometry);
  if (!evaluated.success) {
    return mutationFailure("INVALID_INPUT", evaluated.message, "/arguments/objectIdentifier");
  }
  const soup: PolygonSoup = {
    positions: evaluated.value.vertices.map((vertex) => [vertex[0], vertex[1], vertex[2]]),
    faces: evaluated.value.faces.map((face) => ({ vertexIndices: [...face.vertexIndices] })),
  };
  const mesh = buildEditableMesh(soup, () => context.createIdentifier("geometry"));
  if (!mesh.success) {
    return mutationFailure("INVALID_INPUT", mesh.message, "/arguments/objectIdentifier");
  }
  const after: EditableMeshGeometry = {
    identifier: geometry.identifier,
    kind: "editableMesh",
    mesh: toEditableMeshWire(mesh.value),
  };
  return {
    success: true,
    kind: "authoring",
    patch: {
      kind: "replaceGeometry",
      geometryIdentifier: geometry.identifier,
      before: geometry,
      after,
    },
    output: {
      ...output,
      vertexCount: mesh.value.vertexIds.length,
      faceCount: mesh.value.faceIds.length,
    },
    diagnostics: [],
  };
};
