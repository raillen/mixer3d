import type { EditorSessionData, ViewState } from "../../../editor/sessions/editor-session.ts";
import { getGeometryById } from "../../../engine/document/document-lookup.ts";
import { evaluateDocumentGeometry } from "../../../engine/document/evaluate-document-geometry.ts";
import { calculateWorldBounds } from "../../../engine/geometry/world-bounds.ts";
import type { Bounds3 } from "../../../engine/mathematics/bounds.ts";
import { frameBounds, isCameraState } from "../../../engine/mathematics/camera.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { projectView } from "../../queries/view-projection.ts";
import {
  mutationFailure,
  type MutationContext,
  type MutationHandler,
  type MutationOutcome,
} from "./mutation-handler.ts";

/**
 * view.set / view.frame (v0.2): comandos de sessão, sem revision nem Undo. A UI
 * despacha view.set ao fim de um gesto de câmera, não por frame.
 */
export const setView: MutationHandler = (context, input) => {
  if (!isRecord(input)) {
    return mutationFailure("INVALID_INPUT", "arguments deve ser um objeto.", "/arguments");
  }
  const { camera, shading, tool } = input;
  if (camera !== undefined && !isCameraState(camera)) {
    return mutationFailure(
      "INVALID_INPUT",
      "camera inválida: position e target finitos e distintos.",
      "/arguments/camera",
    );
  }
  const current = context.session.view;
  return viewOutcome(context, {
    camera:
      camera === undefined
        ? current.camera
        : {
            position: [camera.position[0], camera.position[1], camera.position[2]],
            target: [camera.target[0], camera.target[1], camera.target[2]],
            projection: camera.projection,
          },
    // Enums validados pelo inputSchema canônico antes do handler.
    shading: (shading as ViewState["shading"] | undefined) ?? current.shading,
    tool: (tool as ViewState["tool"] | undefined) ?? current.tool,
  });
};

export const frameView: MutationHandler = (context, input) => {
  if (!isRecord(input) || !Array.isArray(input.objectIdentifiers)) {
    return mutationFailure(
      "INVALID_INPUT",
      "objectIdentifiers deve ser array.",
      "/arguments/objectIdentifiers",
    );
  }
  const requested: readonly unknown[] = input.objectIdentifiers;
  const document = context.document?.document ?? null;
  const objects = document?.objects ?? [];
  const missing = requested.find(
    (identifier) => !objects.some((object) => object.identifier === identifier),
  );
  if (missing !== undefined) {
    return mutationFailure(
      "NOT_FOUND",
      "objeto a enquadrar não existe no documento ativo.",
      "/arguments/objectIdentifiers",
    );
  }
  const targets = objects.filter((object) =>
    requested.length === 0 ? object.visible : requested.includes(object.identifier),
  );
  let union: Bounds3 | null = null;
  for (const object of targets) {
    const geometry =
      document === null ? null : getGeometryById(document, object.geometryIdentifier);
    const evaluated = geometry === null ? null : evaluateDocumentGeometry(geometry);
    if (evaluated?.success !== true) {
      continue;
    }
    const world = calculateWorldBounds(evaluated.value, object.transform);
    if (world.success) {
      union = union === null ? world.value : mergeBounds(union, world.value);
    }
  }
  const camera = frameBounds(
    context.session.view.camera,
    union ?? { minimum: [-1, -1, -1], maximum: [1, 1, 1] },
  );
  if (!isCameraState(camera)) {
    return mutationFailure(
      "RESOURCE_LIMIT",
      "objetos grandes ou distantes demais para enquadrar.",
      "/arguments/objectIdentifiers",
    );
  }
  return viewOutcome(context, { ...context.session.view, camera });
};

function viewOutcome(context: MutationContext, view: ViewState): MutationOutcome {
  const session: EditorSessionData = Object.freeze({
    ...context.session,
    view: Object.freeze(view),
  });
  return {
    success: true,
    kind: "session",
    session,
    output: projectView(view),
    diagnostics: [],
  };
}

function mergeBounds(left: Bounds3, right: Bounds3): Bounds3 {
  return {
    minimum: [
      Math.min(left.minimum[0], right.minimum[0]),
      Math.min(left.minimum[1], right.minimum[1]),
      Math.min(left.minimum[2], right.minimum[2]),
    ],
    maximum: [
      Math.max(left.maximum[0], right.maximum[0]),
      Math.max(left.maximum[1], right.maximum[1]),
      Math.max(left.maximum[2], right.maximum[2]),
    ],
  };
}
