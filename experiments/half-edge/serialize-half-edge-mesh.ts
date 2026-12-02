import {
  halfEdgeFailure,
  halfEdgeSuccess,
  type HalfEdgeMesh,
  type HalfEdgeResult,
} from "./half-edge-mesh.ts";
import { validateHalfEdgeMesh } from "./navigate-half-edge-mesh.ts";

/**
 * JSON roundtrip for the spike record. The wire form is plain arrays plus a
 * schema version; TypedArrays are reconstructed on read. Deserialization
 * validates unknown input at the boundary and reuses the structural
 * invariant check — it never repairs corrupt data.
 */
export function serializeHalfEdgeMesh(mesh: HalfEdgeMesh): string {
  return JSON.stringify({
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
  });
}

export function deserializeHalfEdgeMesh(text: string): HalfEdgeResult<HalfEdgeMesh> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return halfEdgeFailure(
      "INVALID_INPUT",
      "json",
      `Not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return halfEdgeFailure("INVALID_INPUT", "json", "Serialized mesh must be a JSON object.");
  }
  const record: Record<string, unknown> = { ...parsed };
  if (record.schemaVersion !== 1) {
    return halfEdgeFailure("INVALID_INPUT", "schemaVersion", "Unsupported schema version.");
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

  const mesh: HalfEdgeMesh = {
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
  const problems = validateHalfEdgeMesh(mesh);
  if (problems.length > 0) {
    return halfEdgeFailure("INVALID_INPUT", "mesh", problems.join(" "));
  }
  return halfEdgeSuccess(mesh);
}

function expectStringArray(value: unknown, field: string): HalfEdgeResult<string[]> {
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === "string")) {
    return halfEdgeFailure("INVALID_INPUT", field, "Expected an array of strings.");
  }
  return halfEdgeSuccess(value);
}

function expectNumberArray(value: unknown, field: string): HalfEdgeResult<number[]> {
  if (
    !Array.isArray(value) ||
    !value.every((item): item is number => typeof item === "number" && Number.isFinite(item))
  ) {
    return halfEdgeFailure("INVALID_INPUT", field, "Expected an array of finite numbers.");
  }
  return halfEdgeSuccess(value);
}

/** Topology indices and material slots must be integers; Int32Array would truncate. */
function expectIntegerArray(value: unknown, field: string): HalfEdgeResult<number[]> {
  if (
    !Array.isArray(value) ||
    !value.every((item): item is number => typeof item === "number" && Number.isInteger(item))
  ) {
    return halfEdgeFailure("INVALID_INPUT", field, "Expected an array of integers.");
  }
  return halfEdgeSuccess(value);
}

interface IdentifierArrays {
  readonly vertexIds: string[];
  readonly halfEdgeIds: string[];
  readonly edgeIds: string[];
  readonly faceIds: string[];
}

function readIdentifierArrays(record: Record<string, unknown>): HalfEdgeResult<IdentifierArrays> {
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
  return halfEdgeSuccess({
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
): HalfEdgeResult<TopologyNumberArrays> {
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
  return halfEdgeSuccess({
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
): HalfEdgeResult<GeometryNumberArrays> {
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
  return halfEdgeSuccess({
    vertexPositions: vertexPositions.value,
    cornerUv: cornerUv.value,
    cornerMaterial: cornerMaterial.value,
  });
}
