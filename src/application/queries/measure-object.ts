import type { DocumentData, SceneObject } from "../../engine/document/document-data.ts";
import { getGeometryById, getObjectById } from "../../engine/document/document-lookup.ts";
import { evaluateDocumentGeometry } from "../../engine/document/evaluate-document-geometry.ts";
import { calculateWorldBounds } from "../../engine/geometry/world-bounds.ts";
import type { Bounds3 } from "../../engine/mathematics/bounds.ts";
import { success, invalid, type MathematicsResult } from "../../engine/mathematics/result.ts";
import { isRecord } from "../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../engine/validation/document-structure.ts";
import { queryFailure, type QueryHandler } from "./query-handler.ts";

/**
 * object.measure (v0.2): tamanho local da geometria avaliada e tamanho do AABB world
 * (não confundir os dois após rotação). Com um segundo objeto, delta e distância entre
 * as origens (pivôs). Medir nunca altera dimensões.
 */
export const measureObject: QueryHandler = (context, input) => {
  if (!isRecord(input) || !isSchemaText(input.objectIdentifier)) {
    return queryFailure("INVALID_INPUT", "objectIdentifier obrigatório.", "/objectIdentifier");
  }
  const document = context.document?.document ?? null;
  const object = document === null ? null : getObjectById(document, input.objectIdentifier);
  if (document === null || object === null) {
    return queryFailure(
      "NOT_FOUND",
      `objeto "${input.objectIdentifier}" não existe.`,
      "/objectIdentifier",
    );
  }
  const bounds = measureBounds(document, object);
  if (!bounds.success) {
    return queryFailure("INVALID_INPUT", bounds.message, "/objectIdentifier");
  }
  const output = {
    objectIdentifier: object.identifier,
    units: document.units,
    quality: "exactForRepresentation",
    method: "evaluated-aabb",
    localSize: sizeOf(bounds.value.local),
    worldSize: sizeOf(bounds.value.world),
  };
  const otherIdentifier = input.otherObjectIdentifier;
  if (otherIdentifier === undefined) {
    return { success: true, output, diagnostics: [] };
  }
  const other = isSchemaText(otherIdentifier) ? getObjectById(document, otherIdentifier) : null;
  if (other === null) {
    return queryFailure("NOT_FOUND", "segundo objeto não existe.", "/otherObjectIdentifier");
  }
  const delta = [0, 1, 2].map(
    (axis) => (other.transform.translation[axis] ?? 0) - (object.transform.translation[axis] ?? 0),
  );
  return {
    success: true,
    output: {
      ...output,
      separation: {
        otherObjectIdentifier: other.identifier,
        delta,
        distance: Math.hypot(...delta),
      },
    },
    diagnostics: [],
  };
};

function measureBounds(
  document: DocumentData,
  object: SceneObject,
): MathematicsResult<{ readonly local: Bounds3; readonly world: Bounds3 }> {
  const geometry = getGeometryById(document, object.geometryIdentifier);
  if (geometry === null) {
    return invalid("objectIdentifier", "geometria do objeto não existe.");
  }
  const evaluated = evaluateDocumentGeometry(geometry);
  if (!evaluated.success) {
    return evaluated;
  }
  const world = calculateWorldBounds(evaluated.value, object.transform);
  if (!world.success) {
    return world;
  }
  return success({ local: evaluated.value.localBounds, world: world.value });
}

function sizeOf(bounds: Bounds3): readonly number[] {
  return [0, 1, 2].map((axis) => (bounds.maximum[axis] ?? 0) - (bounds.minimum[axis] ?? 0));
}
