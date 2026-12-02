import type { JsonObject, JsonValue } from "../application/commands/command-descriptor.ts";
import type { RenderObjectModel } from "../rendering/render-scene-model.ts";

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
  const recipe = output.recipe;
  const topology = output.topology;
  if (!isRecordValue(object) || !isRecordValue(recipe) || !isRecordValue(topology)) {
    return null;
  }
  const identifier = readText(object.identifier);
  const name = readText(object.name);
  const geometryIdentifier = readText(object.geometryIdentifier);
  const visible = readBoolean(object.visible);
  const locked = readBoolean(object.locked);
  const transform = parseTransform(object.transform);
  const kind = readText(recipe.kind);
  const dimensions = readVector3(recipe.dimensions);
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
    kind !== "cube" ||
    dimensions === null ||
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
    recipe: { kind: "cube", dimensions },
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
