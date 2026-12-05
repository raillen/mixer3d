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
