import {
  editableMeshFailure,
  editableMeshSuccess,
  type EditableMesh,
  type EditableMeshResult,
} from "./editable-mesh.ts";
import { validateEditableMesh } from "./navigate-editable-mesh.ts";

/**
 * Forma de wire JSON-safe do registro de malha: arrays simples (não TypedArray)
 * para poder congelar no Document e serializar. TypedArrays são reconstruídos
 * na leitura. A desserialização valida entrada desconhecida na fronteira e
 * reaproveita a checagem de invariantes — nunca repara dados corrompidos.
 */
export interface EditableMeshWire {
  readonly schemaVersion: 1;
  readonly vertexPositions: readonly number[];
  readonly vertexIds: readonly string[];
  readonly vertexHalfEdge: readonly number[];
  readonly halfEdgeIds: readonly string[];
  readonly halfEdgeOrigin: readonly number[];
  readonly halfEdgeTwin: readonly number[];
  readonly halfEdgeNext: readonly number[];
  readonly halfEdgePrevious: readonly number[];
  readonly halfEdgeFace: readonly number[];
  readonly halfEdgeEdge: readonly number[];
  readonly edgeIds: readonly string[];
  readonly faceIds: readonly string[];
  readonly faceHalfEdge: readonly number[];
  readonly cornerUv: readonly number[];
  readonly cornerMaterial: readonly number[];
}

export function toEditableMeshWire(mesh: EditableMesh): EditableMeshWire {
  return {
    schemaVersion: 1,
    vertexPositions: Array.from(mesh.vertexPositions),
    vertexIds: mesh.vertexIds,
    vertexHalfEdge: Array.from(mesh.vertexHalfEdge),
    halfEdgeIds: mesh.halfEdgeIds,
    halfEdgeOrigin: Array.from(mesh.halfEdgeOrigin),
    halfEdgeTwin: Array.from(mesh.halfEdgeTwin),
    halfEdgeNext: Array.from(mesh.halfEdgeNext),
    halfEdgePrevious: Array.from(mesh.halfEdgePrevious),
    halfEdgeFace: Array.from(mesh.halfEdgeFace),
    halfEdgeEdge: Array.from(mesh.halfEdgeEdge),
    edgeIds: mesh.edgeIds,
    faceIds: mesh.faceIds,
    faceHalfEdge: Array.from(mesh.faceHalfEdge),
    cornerUv: Array.from(mesh.cornerUv),
    cornerMaterial: Array.from(mesh.cornerMaterial),
  };
}

export function serializeEditableMesh(mesh: EditableMesh): string {
  return JSON.stringify(toEditableMeshWire(mesh));
}

export function deserializeEditableMesh(text: string): EditableMeshResult<EditableMesh> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "json",
      `Not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return readEditableMeshWire(parsed);
}

export function readEditableMeshWire(value: unknown): EditableMeshResult<EditableMesh> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return editableMeshFailure("INVALID_INPUT", "json", "Serialized mesh must be a JSON object.");
  }
  const record: Record<string, unknown> = { ...value };
  if (record.schemaVersion !== 1) {
    return editableMeshFailure("INVALID_INPUT", "schemaVersion", "Unsupported schema version.");
  }

  const identifiers = readIdentifierArrays(record);
  if (!identifiers.success) {
    return identifiers;
  }
  const topology = readTopologyNumberArrays(record);
  if (!topology.success) {
    return topology;
  }
  const geometry = readGeometryNumberArrays(record);
  if (!geometry.success) {
    return geometry;
  }

  const mesh: EditableMesh = {
    vertexPositions: new Float64Array(geometry.value.vertexPositions),
    vertexIds: identifiers.value.vertexIds,
    vertexHalfEdge: new Int32Array(topology.value.vertexHalfEdge),
    halfEdgeIds: identifiers.value.halfEdgeIds,
    halfEdgeOrigin: new Int32Array(topology.value.halfEdgeOrigin),
    halfEdgeTwin: new Int32Array(topology.value.halfEdgeTwin),
    halfEdgeNext: new Int32Array(topology.value.halfEdgeNext),
    halfEdgePrevious: new Int32Array(topology.value.halfEdgePrevious),
    halfEdgeFace: new Int32Array(topology.value.halfEdgeFace),
    halfEdgeEdge: new Int32Array(topology.value.halfEdgeEdge),
    edgeIds: identifiers.value.edgeIds,
    faceIds: identifiers.value.faceIds,
    faceHalfEdge: new Int32Array(topology.value.faceHalfEdge),
    cornerUv: new Float64Array(geometry.value.cornerUv),
    cornerMaterial: new Int32Array(geometry.value.cornerMaterial),
  };
  const problems = validateEditableMesh(mesh);
  if (problems.length > 0) {
    return editableMeshFailure("INVALID_INPUT", "mesh", problems.join(" "));
  }
  return editableMeshSuccess(mesh);
}

function expectStringArray(value: unknown, field: string): EditableMeshResult<string[]> {
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === "string")) {
    return editableMeshFailure("INVALID_INPUT", field, "Expected an array of strings.");
  }
  return editableMeshSuccess(value);
}

function expectNumberArray(value: unknown, field: string): EditableMeshResult<number[]> {
  if (
    !Array.isArray(value) ||
    !value.every((item): item is number => typeof item === "number" && Number.isFinite(item))
  ) {
    return editableMeshFailure("INVALID_INPUT", field, "Expected an array of finite numbers.");
  }
  return editableMeshSuccess(value);
}

/** Topology indices and material slots must be integers; Int32Array would truncate. */
function expectIntegerArray(value: unknown, field: string): EditableMeshResult<number[]> {
  if (
    !Array.isArray(value) ||
    !value.every((item): item is number => typeof item === "number" && Number.isInteger(item))
  ) {
    return editableMeshFailure("INVALID_INPUT", field, "Expected an array of integers.");
  }
  return editableMeshSuccess(value);
}

interface IdentifierArrays {
  readonly vertexIds: string[];
  readonly halfEdgeIds: string[];
  readonly edgeIds: string[];
  readonly faceIds: string[];
}

function readIdentifierArrays(
  record: Record<string, unknown>,
): EditableMeshResult<IdentifierArrays> {
  const vertexIds = expectStringArray(record.vertexIds, "vertexIds");
  if (!vertexIds.success) {
    return vertexIds;
  }
  const halfEdgeIds = expectStringArray(record.halfEdgeIds, "halfEdgeIds");
  if (!halfEdgeIds.success) {
    return halfEdgeIds;
  }
  const edgeIds = expectStringArray(record.edgeIds, "edgeIds");
  if (!edgeIds.success) {
    return edgeIds;
  }
  const faceIds = expectStringArray(record.faceIds, "faceIds");
  if (!faceIds.success) {
    return faceIds;
  }
  return editableMeshSuccess({
    vertexIds: vertexIds.value,
    halfEdgeIds: halfEdgeIds.value,
    edgeIds: edgeIds.value,
    faceIds: faceIds.value,
  });
}

interface TopologyNumberArrays {
  readonly vertexHalfEdge: number[];
  readonly halfEdgeOrigin: number[];
  readonly halfEdgeTwin: number[];
  readonly halfEdgeNext: number[];
  readonly halfEdgePrevious: number[];
  readonly halfEdgeFace: number[];
  readonly halfEdgeEdge: number[];
  readonly faceHalfEdge: number[];
}

function readTopologyNumberArrays(
  record: Record<string, unknown>,
): EditableMeshResult<TopologyNumberArrays> {
  const vertexHalfEdge = expectIntegerArray(record.vertexHalfEdge, "vertexHalfEdge");
  if (!vertexHalfEdge.success) {
    return vertexHalfEdge;
  }
  const halfEdgeOrigin = expectIntegerArray(record.halfEdgeOrigin, "halfEdgeOrigin");
  if (!halfEdgeOrigin.success) {
    return halfEdgeOrigin;
  }
  const halfEdgeTwin = expectIntegerArray(record.halfEdgeTwin, "halfEdgeTwin");
  if (!halfEdgeTwin.success) {
    return halfEdgeTwin;
  }
  const halfEdgeNext = expectIntegerArray(record.halfEdgeNext, "halfEdgeNext");
  if (!halfEdgeNext.success) {
    return halfEdgeNext;
  }
  const halfEdgePrevious = expectIntegerArray(record.halfEdgePrevious, "halfEdgePrevious");
  if (!halfEdgePrevious.success) {
    return halfEdgePrevious;
  }
  const halfEdgeFace = expectIntegerArray(record.halfEdgeFace, "halfEdgeFace");
  if (!halfEdgeFace.success) {
    return halfEdgeFace;
  }
  const halfEdgeEdge = expectIntegerArray(record.halfEdgeEdge, "halfEdgeEdge");
  if (!halfEdgeEdge.success) {
    return halfEdgeEdge;
  }
  const faceHalfEdge = expectIntegerArray(record.faceHalfEdge, "faceHalfEdge");
  if (!faceHalfEdge.success) {
    return faceHalfEdge;
  }
  return editableMeshSuccess({
    vertexHalfEdge: vertexHalfEdge.value,
    halfEdgeOrigin: halfEdgeOrigin.value,
    halfEdgeTwin: halfEdgeTwin.value,
    halfEdgeNext: halfEdgeNext.value,
    halfEdgePrevious: halfEdgePrevious.value,
    halfEdgeFace: halfEdgeFace.value,
    halfEdgeEdge: halfEdgeEdge.value,
    faceHalfEdge: faceHalfEdge.value,
  });
}

interface GeometryNumberArrays {
  readonly vertexPositions: number[];
  readonly cornerUv: number[];
  readonly cornerMaterial: number[];
}

function readGeometryNumberArrays(
  record: Record<string, unknown>,
): EditableMeshResult<GeometryNumberArrays> {
  const vertexPositions = expectNumberArray(record.vertexPositions, "vertexPositions");
  if (!vertexPositions.success) {
    return vertexPositions;
  }
  const cornerUv = expectNumberArray(record.cornerUv, "cornerUv");
  if (!cornerUv.success) {
    return cornerUv;
  }
  const cornerMaterial = expectIntegerArray(record.cornerMaterial, "cornerMaterial");
  if (!cornerMaterial.success) {
    return cornerMaterial;
  }
  return editableMeshSuccess({
    vertexPositions: vertexPositions.value,
    cornerUv: cornerUv.value,
    cornerMaterial: cornerMaterial.value,
  });
}
