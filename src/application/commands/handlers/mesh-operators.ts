import { bevelEditableMeshEdges } from "../../../engine/geometry/editable-mesh/bevel-edges.ts";
import { bridgeEditableMeshLoops } from "../../../engine/geometry/editable-mesh/bridge-loops.ts";
import {
  deleteEditableMeshElements,
  type DeleteElementDomain,
} from "../../../engine/geometry/editable-mesh/delete-elements.ts";
import { extrudeEditableMeshFaces } from "../../../engine/geometry/editable-mesh/extrude-faces.ts";
import {
  insetEditableMeshFaces,
  type InsetMode,
} from "../../../engine/geometry/editable-mesh/inset-faces.ts";
import { loopCutEditableMesh } from "../../../engine/geometry/editable-mesh/loop-cut.ts";
import {
  mergeEditableMeshVertices,
  type MergeVerticesMode,
} from "../../../engine/geometry/editable-mesh/merge-vertices.ts";
import { splitFaceBetweenCorners } from "../../../engine/geometry/editable-mesh/split-face.ts";
import { evaluateEditableMesh } from "../../../engine/geometry/editable-mesh/evaluate-editable-mesh.ts";
import type { Vector3 } from "../../../engine/mathematics/vector3.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import {
  buildMeshMutationOutcome,
  buildMeshNoChangeOutcome,
  mapEditableMeshFailure,
  resolveEditableMeshTarget,
} from "./editable-mesh-target.ts";
import { mutationFailure, type MutationHandler } from "./mutation-handler.ts";

/** mesh.extrudeFaces: extrusão topológica ao longo da normal ou direção explícita (1 Undo). */
export const extrudeFaces: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const faceIdentifiers = readStringList(record.faceIdentifiers);
  const distance = record.distance;
  const direction = readOptionalVector3(record.direction);
  if (faceIdentifiers === null || typeof distance !== "number" || direction === "invalid") {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para mesh.extrudeFaces.",
      "/arguments",
    );
  }
  const result = extrudeEditableMeshFaces(
    target.mesh,
    faceIdentifiers,
    distance,
    () => context.createIdentifier("geometry"),
    direction ?? undefined,
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  return buildMeshMutationOutcome(target, result.value);
};

/** mesh.insetFaces: inset topológico em modo region ou individual (1 Undo). */
export const insetFaces: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const faceIdentifiers = readStringList(record.faceIdentifiers);
  const offset = record.offset;
  const rawMode = record.mode ?? "region";
  if (
    faceIdentifiers === null ||
    typeof offset !== "number" ||
    (rawMode !== "region" && rawMode !== "individual")
  ) {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para mesh.insetFaces.",
      "/arguments",
    );
  }
  const mode: InsetMode = rawMode;
  const result = insetEditableMeshFaces(target.mesh, faceIdentifiers, offset, mode, () =>
    context.createIdentifier("geometry"),
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  return buildMeshMutationOutcome(target, result.value);
};

/** mesh.mergeVertices: center/first/last/byDistance com política explícita para degeneradas. */
export const mergeVertices: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const vertexIdentifiers = readStringList(record.vertexIdentifiers);
  const mode = record.mode;
  const tolerance = record.tolerance;
  const removeDegenerateFaces = record.removeDegenerateFaces;
  if (
    vertexIdentifiers === null ||
    !isMergeMode(mode) ||
    (tolerance !== undefined && typeof tolerance !== "number") ||
    (removeDegenerateFaces !== undefined && typeof removeDegenerateFaces !== "boolean")
  ) {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para mesh.mergeVertices.",
      "/arguments",
    );
  }
  const result = mergeEditableMeshVertices(
    target.mesh,
    {
      vertexIdentifiers,
      mode,
      ...(tolerance === undefined ? {} : { tolerance }),
      ...(removeDegenerateFaces === undefined ? {} : { removeDegenerateFaces }),
    },
    () => context.createIdentifier("geometry"),
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  if (!result.value.changed) {
    return buildMeshNoChangeOutcome(target);
  }
  return buildMeshMutationOutcome(target, result.value);
};

/** mesh.deleteElements: remoção de faces ou vértices com cascata e guarda de borda. */
export const deleteElements: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const domain = record.domain;
  const elementIdentifiers = readStringList(record.elementIdentifiers);
  if ((domain !== "face" && domain !== "vertex") || elementIdentifiers === null) {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para mesh.deleteElements.",
      "/arguments",
    );
  }
  const deleteDomain: DeleteElementDomain = domain;
  const result = deleteEditableMeshElements(target.mesh, deleteDomain, elementIdentifiers, () =>
    context.createIdentifier("geometry"),
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  return buildMeshMutationOutcome(target, result.value);
};

/** mesh.splitFace: corte diagonal de face entre dois corners não adjacentes. */
export const splitFace: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const faceIdentifier = record.faceIdentifier;
  const cornerIndexA = record.cornerIndexA;
  const cornerIndexB = record.cornerIndexB;
  if (
    !isSchemaText(faceIdentifier) ||
    typeof cornerIndexA !== "number" ||
    typeof cornerIndexB !== "number"
  ) {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para mesh.splitFace.",
      "/arguments",
    );
  }
  const faceSlot = target.mesh.faceIds.indexOf(faceIdentifier);
  if (faceSlot === -1) {
    return mutationFailure(
      "INVALID_INPUT",
      `Face "${faceIdentifier}" não existe.`,
      "/arguments/faceIdentifier",
      [target.object.identifier],
    );
  }
  const result = splitFaceBetweenCorners(target.mesh, faceSlot, cornerIndexA, cornerIndexB, () =>
    context.createIdentifier("geometry"),
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  // Garante que nenhuma das duas peças resultantes ficou degenerada ou autointersectante.
  const evaluated = evaluateEditableMesh(result.value.mesh);
  if (!evaluated.success) {
    return mutationFailure("INVALID_INPUT", evaluated.message, "/arguments/cornerIndexA", [
      target.object.identifier,
      faceIdentifier,
    ]);
  }
  return buildMeshMutationOutcome(target, result.value);
};

/** mesh.bevelEdges: chanfro de arestas manifold com 1..4 segmentos (1 Undo). */
export const bevelEdges: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const edgeIdentifiers = readStringList(record.edgeIdentifiers);
  const width = record.width;
  const segments = record.segments ?? 1;
  if (
    edgeIdentifiers === null ||
    typeof width !== "number" ||
    typeof segments !== "number" ||
    !Number.isInteger(segments)
  ) {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para mesh.bevelEdges.",
      "/arguments",
    );
  }
  const result = bevelEditableMeshEdges(target.mesh, edgeIdentifiers, width, segments, () =>
    context.createIdentifier("geometry"),
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  const evaluated = evaluateEditableMesh(result.value.mesh);
  if (!evaluated.success) {
    return mutationFailure("INVALID_INPUT", evaluated.message, "/arguments/width", [
      target.object.identifier,
    ]);
  }
  return buildMeshMutationOutcome(target, result.value);
};

/** mesh.loopCut: anel de corte através de quads adjacentes com parada em borda/não-quad (1 Undo). */
export const loopCut: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const edgeIdentifier = record.edgeIdentifier;
  const ratio = record.ratio ?? 0.5;
  if (!isSchemaText(edgeIdentifier) || typeof ratio !== "number") {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para mesh.loopCut.",
      "/arguments",
    );
  }
  const result = loopCutEditableMesh(target.mesh, edgeIdentifier, ratio, () =>
    context.createIdentifier("geometry"),
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  const evaluated = evaluateEditableMesh(result.value.mesh);
  if (!evaluated.success) {
    return mutationFailure("INVALID_INPUT", evaluated.message, "/arguments/ratio", [
      target.object.identifier,
    ]);
  }
  const outcome = buildMeshMutationOutcome(target, result.value);
  if (!outcome.success || outcome.kind !== "authoring") {
    return outcome;
  }
  return {
    ...outcome,
    output: {
      ...outcome.output,
      cutQuadCount: result.value.cutQuadCount,
      stopReason: result.value.stopReason,
    },
  };
};

/** mesh.bridge: ponte fechada de quads conectando dois laços de borda disjuntos (1 Undo). */
export const bridge: MutationHandler = (context, input) => {
  const resolved = resolveEditableMeshTarget(context, input);
  if (!resolved.success) {
    return resolved.outcome;
  }
  const { target, record } = resolved;
  const firstEdgeIdentifiers = readStringList(record.firstEdgeIdentifiers);
  const secondEdgeIdentifiers = readStringList(record.secondEdgeIdentifiers);
  const twist = record.twist ?? 0;
  if (
    firstEdgeIdentifiers === null ||
    secondEdgeIdentifiers === null ||
    typeof twist !== "number" ||
    !Number.isInteger(twist)
  ) {
    return mutationFailure("INVALID_INPUT", "Parâmetros inválidos para mesh.bridge.", "/arguments");
  }
  const result = bridgeEditableMeshLoops(
    target.mesh,
    firstEdgeIdentifiers,
    secondEdgeIdentifiers,
    twist,
    () => context.createIdentifier("geometry"),
  );
  if (!result.success) {
    return mapEditableMeshFailure(result, target.object.identifier);
  }
  const evaluated = evaluateEditableMesh(result.value.mesh);
  if (!evaluated.success) {
    return mutationFailure("INVALID_INPUT", evaluated.message, "/arguments/firstEdgeIdentifiers", [
      target.object.identifier,
    ]);
  }
  return buildMeshMutationOutcome(target, result.value);
};

function readStringList(value: unknown): readonly string[] | null {
  if (!Array.isArray(value) || !value.every(isSchemaText)) {
    return null;
  }
  return value;
}

function readOptionalVector3(value: unknown): Vector3 | null | "invalid" {
  if (value === undefined) {
    return null;
  }
  if (!Array.isArray(value) || value.length !== 3) {
    return "invalid";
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
    return "invalid";
  }
  return [x, y, z];
}

function isMergeMode(value: unknown): value is MergeVerticesMode {
  return value === "center" || value === "first" || value === "last" || value === "byDistance";
}
