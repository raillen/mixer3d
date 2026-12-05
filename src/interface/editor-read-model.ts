import type { JsonObject, JsonValue } from "../application/commands/command-descriptor.ts";
import type { ViewState } from "../editor/sessions/editor-session.ts";
import { isCameraState } from "../engine/mathematics/camera.ts";
import type { RenderGeometryModel, RenderObjectModel } from "../rendering/render-scene-model.ts";

/**
 * Read models da interface (MIX-010): projeções tipadas dos outputs de query
 * do dispatcher. A interface nunca copia nem muta o Document; parsing defensivo
 * na fronteira JsonObject→tipo (o schema do dispatcher é a autoridade; falha de
 * forma aqui vira diagnóstico, nunca estado silenciosamente errado).
 */
export type TransformView = RenderObjectModel["transform"];

export interface BoundsView {
  readonly minimum: readonly [number, number, number];
  readonly maximum: readonly [number, number, number];
}

export interface TopologyView {
  readonly vertexCount: number;
  readonly edgeCount: number;
  readonly faceCount: number;
  readonly triangleCount: number;
}

export interface MeshTopologyVertexView {
  readonly identifier: string | null;
  readonly index: number;
  readonly position: readonly [number, number, number];
}

export interface MeshTopologyEdgeView {
  readonly identifier: string | null;
  readonly index: number;
  readonly vertexIndices: readonly [number, number];
  readonly vertexIdentifiers: readonly [string | null, string | null];
  readonly isBoundary: boolean;
}

export interface MeshTopologyFaceView {
  readonly identifier: string | null;
  readonly index: number;
  readonly vertexIndices: readonly number[];
  readonly vertexIdentifiers: readonly (string | null)[];
  readonly normal: readonly [number, number, number];
  readonly isBoundaryAdjacent: boolean;
}

export interface MeshTopologyView {
  readonly objectIdentifier: string;
  readonly geometryIdentifier: string;
  readonly sourceKind: "primitive" | "editableMesh";
  readonly topology: TopologyView;
  readonly boundaryLoopCount: number;
  readonly vertices: readonly MeshTopologyVertexView[];
  readonly edges: readonly MeshTopologyEdgeView[];
  readonly faces: readonly MeshTopologyFaceView[];
}

export type SnapModeView = "vertex" | "midpoint" | "edge" | "faceCenter" | "grid";
export type AnglePresetDegreesView = 5 | 15 | 30 | 45 | 90;
export type WorkplanePresetView = "worldXZ" | "worldXY" | "worldYZ" | "custom";

export interface SnapView {
  readonly enabled: boolean;
  readonly modes: readonly SnapModeView[];
  readonly gridStep: number;
  readonly angleStepDegrees: AnglePresetDegreesView;
  readonly distanceTolerance: number;
}

export interface WorkplaneView {
  readonly preset: WorkplanePresetView;
  readonly origin: readonly [number, number, number];
  readonly right: readonly [number, number, number];
  readonly up: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}

export interface SpatialView {
  readonly snap: SnapView;
  readonly workplane: WorkplaneView;
}

export interface InspectedObject extends RenderObjectModel {
  readonly geometryIdentifier: string;
  readonly locked: boolean;
  readonly topology: TopologyView;
  readonly localBounds: BoundsView;
  readonly worldBounds: BoundsView;
}

export interface ProjectSummaryView {
  readonly documentIdentifier: string;
  readonly name: string;
  readonly units: "meters" | "generic";
  readonly objectCount: number;
  readonly geometryCount: number;
  readonly dirty: boolean;
}

export interface SelectionView {
  readonly objectIdentifiers: readonly string[];
  readonly activeObjectIdentifier: string | null;
}

export interface HistoryView {
  readonly undoCount: number;
  readonly redoCount: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

export function parseProjectSummary(output: JsonObject): ProjectSummaryView | null {
  const documentIdentifier = readText(output.documentIdentifier);
  const name = readText(output.name);
  const units = readText(output.units);
  const objectCount = readNumber(output.objectCount);
  const geometryCount = readNumber(output.geometryCount);
  const dirty = readBoolean(output.dirty);
  if (
    documentIdentifier === null ||
    name === null ||
    (units !== "meters" && units !== "generic") ||
    objectCount === null ||
    geometryCount === null ||
    dirty === null
  ) {
    return null;
  }
  return { documentIdentifier, name, units, objectCount, geometryCount, dirty };
}

export function parseObjectList(
  output: JsonObject,
): { identifiers: readonly string[]; total: number } | null {
  const items = output.items;
  const total = readNumber(output.total);
  if (!isJsonArray(items) || total === null) {
    return null;
  }
  const identifiers: string[] = [];
  for (const item of items) {
    if (!isRecordValue(item)) {
      return null;
    }
    const identifier = readText(item.identifier);
    if (identifier === null) {
      return null;
    }
    identifiers.push(identifier);
  }
  return { identifiers, total };
}

export function parseInspectedObject(output: JsonObject): InspectedObject | null {
  const object = output.object;
  const geometry = output.geometry;
  const topology = output.topology;
  if (!isRecordValue(object) || !isRecordValue(geometry) || !isRecordValue(topology)) {
    return null;
  }
  const identifier = readText(object.identifier);
  const name = readText(object.name);
  const geometryIdentifier = readText(object.geometryIdentifier);
  const visible = readBoolean(object.visible);
  const locked = readBoolean(object.locked);
  const transform = parseTransform(object.transform);
  const parsedGeometry = parseRenderGeometry(geometry);
  const localBounds = parseBounds(output.localBounds);
  const worldBounds = parseBounds(output.worldBounds);
  const vertexCount = readNumber(topology.vertexCount);
  const edgeCount = readNumber(topology.edgeCount);
  const faceCount = readNumber(topology.faceCount);
  const triangleCount = readNumber(topology.triangleCount);
  if (
    identifier === null ||
    name === null ||
    geometryIdentifier === null ||
    visible === null ||
    locked === null ||
    transform === null ||
    parsedGeometry === null ||
    localBounds === null ||
    worldBounds === null ||
    vertexCount === null ||
    edgeCount === null ||
    faceCount === null ||
    triangleCount === null
  ) {
    return null;
  }
  return {
    identifier,
    name,
    geometryIdentifier,
    visible,
    locked,
    transform,
    geometry: parsedGeometry,
    topology: { vertexCount, edgeCount, faceCount, triangleCount },
    localBounds,
    worldBounds,
  };
}

export function parseSelection(output: JsonObject): SelectionView | null {
  const identifiers = output.objectIdentifiers;
  const active = output.activeObjectIdentifier;
  if (!isJsonArray(identifiers) || (active !== null && typeof active !== "string")) {
    return null;
  }
  const objectIdentifiers: string[] = [];
  for (const identifier of identifiers) {
    if (typeof identifier !== "string") {
      return null;
    }
    objectIdentifiers.push(identifier);
  }
  return { objectIdentifiers, activeObjectIdentifier: active };
}

export type ViewView = ViewState;

export interface MeasurementView {
  readonly units: "meters" | "generic";
  readonly localSize: readonly [number, number, number];
  readonly worldSize: readonly [number, number, number];
  readonly separation: {
    readonly distance: number;
    readonly delta: readonly [number, number, number];
  } | null;
}

export function parseView(output: JsonObject): ViewView | null {
  const camera: unknown = output.camera;
  const shading = output.shading;
  const tool = output.tool;
  if (
    !isCameraState(camera) ||
    (shading !== "solid" && shading !== "clay" && shading !== "wireframe") ||
    (tool !== "select" && tool !== "translate" && tool !== "rotate" && tool !== "scale")
  ) {
    return null;
  }
  return { camera, shading, tool };
}

export function parseMeasurement(output: JsonObject): MeasurementView | null {
  const units = output.units;
  const localSize = readVector3(output.localSize);
  const worldSize = readVector3(output.worldSize);
  if ((units !== "meters" && units !== "generic") || localSize === null || worldSize === null) {
    return null;
  }
  const raw = output.separation;
  if (!isRecordValue(raw)) {
    return { units, localSize, worldSize, separation: null };
  }
  const distance = readNumber(raw.distance);
  const delta = readVector3(raw.delta);
  return distance === null || delta === null
    ? null
    : { units, localSize, worldSize, separation: { distance, delta } };
}

export function parseMeshTopology(output: JsonObject): MeshTopologyView | null {
  const objectIdentifier = readText(output.objectIdentifier);
  const geometryIdentifier = readText(output.geometryIdentifier);
  const sourceKind = output.sourceKind;
  const boundaryLoopCount = readNumber(output.boundaryLoopCount);
  const rawTopology = output.topology;
  const rawVertices = output.vertices;
  const rawEdges = output.edges;
  const rawFaces = output.faces;
  if (
    objectIdentifier === null ||
    geometryIdentifier === null ||
    (sourceKind !== "primitive" && sourceKind !== "editableMesh") ||
    boundaryLoopCount === null ||
    !isRecordValue(rawTopology) ||
    !isJsonArray(rawVertices) ||
    !isJsonArray(rawEdges) ||
    !isJsonArray(rawFaces)
  ) {
    return null;
  }
  const vertexCount = readNumber(rawTopology.vertexCount);
  const edgeCount = readNumber(rawTopology.edgeCount);
  const faceCount = readNumber(rawTopology.faceCount);
  const triangleCount = readNumber(rawTopology.triangleCount);
  if (vertexCount === null || edgeCount === null || faceCount === null || triangleCount === null) {
    return null;
  }

  const vertices: MeshTopologyVertexView[] = [];
  for (const item of rawVertices) {
    if (!isRecordValue(item)) {
      return null;
    }
    const identifier = item.identifier === null ? null : readText(item.identifier);
    const index = readNumber(item.index);
    const position = readVector3(item.position);
    if ((item.identifier !== null && identifier === null) || index === null || position === null) {
      return null;
    }
    vertices.push({ identifier, index, position });
  }

  const edges: MeshTopologyEdgeView[] = [];
  for (const item of rawEdges) {
    if (!isRecordValue(item)) {
      return null;
    }
    const identifier = item.identifier === null ? null : readText(item.identifier);
    const index = readNumber(item.index);
    const isBoundary = readBoolean(item.isBoundary);
    if (
      (item.identifier !== null && identifier === null) ||
      index === null ||
      isBoundary === null ||
      !isJsonArray(item.vertexIndices) ||
      item.vertexIndices.length !== 2 ||
      !isJsonArray(item.vertexIdentifiers) ||
      item.vertexIdentifiers.length !== 2
    ) {
      return null;
    }
    const indexA = readNumber(item.vertexIndices[0]);
    const indexB = readNumber(item.vertexIndices[1]);
    if (indexA === null || indexB === null) {
      return null;
    }
    const rawIdA = item.vertexIdentifiers[0];
    const rawIdB = item.vertexIdentifiers[1];
    const idA = rawIdA === null ? null : readText(rawIdA);
    const idB = rawIdB === null ? null : readText(rawIdB);
    if ((rawIdA !== null && idA === null) || (rawIdB !== null && idB === null)) {
      return null;
    }
    edges.push({
      identifier,
      index,
      vertexIndices: [indexA, indexB],
      vertexIdentifiers: [idA, idB],
      isBoundary,
    });
  }

  const faces: MeshTopologyFaceView[] = [];
  for (const item of rawFaces) {
    if (!isRecordValue(item)) {
      return null;
    }
    const identifier = item.identifier === null ? null : readText(item.identifier);
    const index = readNumber(item.index);
    const normal = readVector3(item.normal);
    const isBoundaryAdjacent = readBoolean(item.isBoundaryAdjacent);
    if (
      (item.identifier !== null && identifier === null) ||
      index === null ||
      normal === null ||
      isBoundaryAdjacent === null ||
      !isJsonArray(item.vertexIndices) ||
      !isJsonArray(item.vertexIdentifiers)
    ) {
      return null;
    }
    const vertexIndices: number[] = [];
    for (const rawIndex of item.vertexIndices) {
      const parsedIndex = readNumber(rawIndex);
      if (parsedIndex === null) {
        return null;
      }
      vertexIndices.push(parsedIndex);
    }
    const vertexIdentifiers: (string | null)[] = [];
    for (const rawVertexId of item.vertexIdentifiers) {
      if (rawVertexId === null) {
        vertexIdentifiers.push(null);
      } else {
        const parsedId = readText(rawVertexId);
        if (parsedId === null) {
          return null;
        }
        vertexIdentifiers.push(parsedId);
      }
    }
    faces.push({
      identifier,
      index,
      vertexIndices,
      vertexIdentifiers,
      normal,
      isBoundaryAdjacent,
    });
  }

  return {
    objectIdentifier,
    geometryIdentifier,
    sourceKind,
    topology: { vertexCount, edgeCount, faceCount, triangleCount },
    boundaryLoopCount,
    vertices,
    edges,
    faces,
  };
}

export function parseSpatialState(output: JsonObject): SpatialView | null {
  const rawSnap = output.snap;
  const rawWorkplane = output.workplane;
  if (!isRecordValue(rawSnap) || !isRecordValue(rawWorkplane)) {
    return null;
  }
  const enabled = readBoolean(rawSnap.enabled);
  const gridStep = readNumber(rawSnap.gridStep);
  const angleStep = rawSnap.angleStepDegrees;
  const distanceTolerance = readNumber(rawSnap.distanceTolerance);
  const rawModes = rawSnap.modes;
  if (
    enabled === null ||
    gridStep === null ||
    (angleStep !== 5 &&
      angleStep !== 15 &&
      angleStep !== 30 &&
      angleStep !== 45 &&
      angleStep !== 90) ||
    distanceTolerance === null ||
    !isJsonArray(rawModes)
  ) {
    return null;
  }
  const modes: SnapModeView[] = [];
  for (const mode of rawModes) {
    if (
      mode !== "vertex" &&
      mode !== "midpoint" &&
      mode !== "edge" &&
      mode !== "faceCenter" &&
      mode !== "grid"
    ) {
      return null;
    }
    modes.push(mode);
  }
  const preset = rawWorkplane.preset;
  const origin = readVector3(rawWorkplane.origin);
  const right = readVector3(rawWorkplane.right);
  const up = readVector3(rawWorkplane.up);
  const normal = readVector3(rawWorkplane.normal);
  if (
    (preset !== "worldXZ" && preset !== "worldXY" && preset !== "worldYZ" && preset !== "custom") ||
    origin === null ||
    right === null ||
    up === null ||
    normal === null
  ) {
    return null;
  }
  return {
    snap: {
      enabled,
      modes,
      gridStep,
      angleStepDegrees: angleStep,
      distanceTolerance,
    },
    workplane: { preset, origin, right, up, normal },
  };
}

export function parseHistory(output: JsonObject): HistoryView | null {
  const undoCount = readNumber(output.undoCount);
  const redoCount = readNumber(output.redoCount);
  const canUndo = readBoolean(output.canUndo);
  const canRedo = readBoolean(output.canRedo);
  if (undoCount === null || redoCount === null || canUndo === null || canRedo === null) {
    return null;
  }
  return { undoCount, redoCount, canUndo, canRedo };
}

export function parseTransform(value: JsonValue | undefined): TransformView | null {
  if (!isRecordValue(value)) {
    return null;
  }
  const translation = readVector3(value.translation);
  const rotation = readVector4(value.rotation);
  const scale = readVector3(value.scale);
  if (translation === null || rotation === null || scale === null) {
    return null;
  }
  return { translation, rotation, scale };
}

function parseRenderGeometry(value: JsonObject): RenderGeometryModel | null {
  if (!isJsonArray(value.vertices) || !isJsonArray(value.faces)) {
    return null;
  }
  const vertices: [number, number, number][] = [];
  for (const vertex of value.vertices) {
    const parsed = readVector3(vertex);
    if (parsed === null) {
      return null;
    }
    vertices.push([parsed[0], parsed[1], parsed[2]]);
  }
  const faces: { vertexIndices: number[]; normal: [number, number, number] }[] = [];
  for (const face of value.faces) {
    if (!isRecordValue(face)) {
      return null;
    }
    const normal = readVector3(face.normal);
    if (normal === null || !isJsonArray(face.vertexIndices)) {
      return null;
    }
    const vertexIndices: number[] = [];
    for (const index of face.vertexIndices) {
      if (
        typeof index !== "number" ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= vertices.length
      ) {
        return null;
      }
      vertexIndices.push(index);
    }
    faces.push({ vertexIndices, normal: [normal[0], normal[1], normal[2]] });
  }
  return { vertices, faces };
}

function parseBounds(value: JsonValue | undefined): BoundsView | null {
  if (!isRecordValue(value)) {
    return null;
  }
  const minimum = readVector3(value.minimum);
  const maximum = readVector3(value.maximum);
  if (minimum === null || maximum === null) {
    return null;
  }
  return { minimum, maximum };
}

function isRecordValue(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Array.isArray nativo narrowing para any[]; guarda tipada preserva JsonValue. */
function isJsonArray(value: JsonValue | undefined): value is readonly JsonValue[] {
  return Array.isArray(value);
}

function readText(value: JsonValue | undefined): string | null {
  return typeof value === "string" ? value : null;
}

function readNumber(value: JsonValue | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readBoolean(value: JsonValue | undefined): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function readVector3(value: JsonValue | undefined): readonly [number, number, number] | null {
  const tuple = readNumberTuple(value, 3);
  if (tuple === null) {
    return null;
  }
  const [first, second, third] = tuple;
  if (first === undefined || second === undefined || third === undefined) {
    return null;
  }
  return [first, second, third];
}

function readVector4(
  value: JsonValue | undefined,
): readonly [number, number, number, number] | null {
  const tuple = readNumberTuple(value, 4);
  if (tuple === null) {
    return null;
  }
  const [first, second, third, fourth] = tuple;
  if (first === undefined || second === undefined || third === undefined || fourth === undefined) {
    return null;
  }
  return [first, second, third, fourth];
}

function readNumberTuple(value: JsonValue | undefined, length: number): readonly number[] | null {
  if (!isJsonArray(value) || value.length !== length) {
    return null;
  }
  const numbers: number[] = [];
  for (const element of value) {
    const parsed = readNumber(element);
    if (parsed === null) {
      return null;
    }
    numbers.push(parsed);
  }
  return numbers;
}
