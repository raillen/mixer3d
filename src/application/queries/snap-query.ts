import { DEFAULT_SPATIAL_SESSION } from "../../editor/sessions/spatial-session.ts";
import { getGeometryById } from "../../engine/document/document-lookup.ts";
import { evaluateDocumentGeometry } from "../../engine/document/evaluate-document-geometry.ts";
import { findSnapCandidate, type SnapObjectGeometry } from "../../engine/geometry/spatial-snap.ts";
import { transformPoint } from "../../engine/mathematics/transform.ts";
import { isRecord } from "../../engine/mathematics/value-guards.ts";
import type { Vector3 } from "../../engine/mathematics/vector3.ts";
import { isSchemaText } from "../../engine/validation/document-structure.ts";
import { projectSpatialState } from "../commands/handlers/snap-workplane.ts";
import { queryFailure, type QueryHandler } from "./query-handler.ts";

/** snap.get (v0.4): lê configuração corrente de snap e workplane sem mutar sessão. */
export const getSnapState: QueryHandler = (context) => {
  const spatial = context.spatial ?? DEFAULT_SPATIAL_SESSION;
  return {
    success: true,
    output: projectSpatialState(spatial),
    diagnostics: [],
  };
};

/**
 * snap.findCandidate (v0.4): resolve o melhor candidato de snap em world space
 * considerando objetos visíveis (ou filtro explícito) e plano de trabalho ativo.
 */
export const findSnapCandidateQuery: QueryHandler = (context, input) => {
  if (!isRecord(input)) {
    return queryFailure("INVALID_INPUT", "arguments deve ser um objeto.", "/arguments");
  }
  const queryPoint = readVector3(input.queryPoint);
  if (queryPoint === null) {
    return queryFailure(
      "INVALID_INPUT",
      "queryPoint deve ser vetor [x, y, z] finito.",
      "/arguments/queryPoint",
    );
  }
  const filterIds = readOptionalStringList(input.objectIdentifiers);
  if (filterIds === "invalid") {
    return queryFailure(
      "INVALID_INPUT",
      "objectIdentifiers deve ser lista de IDs válidos.",
      "/arguments/objectIdentifiers",
    );
  }

  const spatial = context.spatial ?? DEFAULT_SPATIAL_SESSION;
  const document = context.document?.document ?? null;
  const snapObjects: SnapObjectGeometry[] = [];

  if (document !== null) {
    for (const object of document.objects) {
      if (!object.visible) {
        continue;
      }
      if (filterIds !== null && !filterIds.includes(object.identifier)) {
        continue;
      }
      const geometry = getGeometryById(document, object.geometryIdentifier);
      if (geometry === null) {
        continue;
      }
      const evaluated = evaluateDocumentGeometry(geometry);
      if (!evaluated.success) {
        continue;
      }
      const worldVertices: Vector3[] = [];
      let validTransform = true;
      for (const localVertex of evaluated.value.vertices) {
        const worldVertex = transformPoint(localVertex, object.transform);
        if (!worldVertex.success) {
          validTransform = false;
          break;
        }
        worldVertices.push(worldVertex.value);
      }
      if (!validTransform) {
        continue;
      }
      snapObjects.push({
        objectIdentifier: object.identifier,
        vertices: worldVertices,
        edges: evaluated.value.edges,
        faces: evaluated.value.faces.map((face) => face.vertexIndices),
      });
    }
  }

  const resolved = findSnapCandidate(queryPoint, snapObjects, spatial.workplane, spatial.snap);
  if (!resolved.success) {
    return queryFailure("INVALID_INPUT", resolved.message, "/arguments/queryPoint");
  }
  return {
    success: true,
    output: {
      snapped: resolved.value.snapped,
      kind: resolved.value.kind,
      sourceObjectIdentifier: resolved.value.sourceObjectIdentifier,
      sourceElementIndex: resolved.value.sourceElementIndex,
      position: [...resolved.value.position],
      distance: resolved.value.distance,
    },
    diagnostics: [],
  };
};

function readVector3(value: unknown): Vector3 | null {
  if (!Array.isArray(value) || value.length !== 3) {
    return null;
  }
  const items: readonly unknown[] = value;
  const x = items[0];
  const y = items[1];
  const z = items[2];
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof z !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z)
  ) {
    return null;
  }
  return [x, y, z];
}

function readOptionalStringList(value: unknown): readonly string[] | null | "invalid" {
  if (value === undefined) {
    return null;
  }
  if (!Array.isArray(value) || !value.every(isSchemaText)) {
    return "invalid";
  }
  return value;
}
