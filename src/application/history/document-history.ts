import type {
  DocumentData,
  DocumentGeometry,
  ObjectTransform,
  SceneObject,
} from "../../engine/document/document-data.ts";
import { getGeometryById, getObjectById } from "../../engine/document/document-lookup.ts";
import { invalid, success, type MathematicsResult } from "../../engine/mathematics/result.ts";
import { canonicalByteLength, canonicalJsonString } from "../transactions/canonical-json-string.ts";

/**
 * Patches discriminados da fundação v0.1 (dispatcher-and-transactions §Patches).
 * `addObjectWithGeometry` guarda objeto+geometria completos; seu inverso remove os IDs.
 * `replaceObjectTransform` e `replaceGeometry` guardam before/after. `removeObjectWithGeometry`
 * é o inverso do add (apenas IDs); nunca é armazenado nas stacks — undo o aplica
 * transitoriamente e redo reaplica o patch forward original. Aplicar/inverter são funções
 * puras validadas.
 */
export interface AddObjectWithGeometryPatch {
  readonly kind: "addObjectWithGeometry";
  readonly object: SceneObject;
  readonly geometry: DocumentGeometry;
}

export interface ReplaceObjectTransformPatch {
  readonly kind: "replaceObjectTransform";
  readonly objectIdentifier: string;
  readonly before: ObjectTransform;
  readonly after: ObjectTransform;
}

export interface ReplaceGeometryPatch {
  readonly kind: "replaceGeometry";
  readonly geometryIdentifier: string;
  readonly before: DocumentGeometry;
  readonly after: DocumentGeometry;
}

export interface RemoveObjectWithGeometryPatch {
  readonly kind: "removeObjectWithGeometry";
  readonly objectIdentifier: string;
  readonly geometryIdentifier: string;
}

/** Patch autoral armazenado no histórico (forward); remove é apenas inverso transitório. */
export type AuthoringPatch =
  AddObjectWithGeometryPatch | ReplaceObjectTransformPatch | ReplaceGeometryPatch;
export type DocumentPatch = AuthoringPatch | RemoveObjectWithGeometryPatch;

export interface HistoryEntry {
  readonly identifier: string;
  readonly patch: AuthoringPatch;
  /** Bytes UTF-8 do JSON canônico do patch (before/after incluídos), ADR-004. */
  readonly byteCost: number;
}

export interface DocumentHistory {
  readonly undoStack: readonly HistoryEntry[];
  readonly redoStack: readonly HistoryEntry[];
  /** Soma incremental dos byteCost de todas as entradas armazenadas (undo + redo). */
  readonly byteCost: number;
}

/** Limites vinculantes ADR-004; injetáveis em teste para exercitar fronteiras exatas. */
export interface HistoryLimits {
  readonly byteBudget: number;
  readonly entryCap: number;
}

export const HISTORY_BYTE_BUDGET = 64 * 1024 * 1024;
export const HISTORY_ENTRY_CAP = 10_000;
export const DEFAULT_HISTORY_LIMITS: HistoryLimits = {
  byteBudget: HISTORY_BYTE_BUDGET,
  entryCap: HISTORY_ENTRY_CAP,
};

export function createEmptyHistory(): DocumentHistory {
  return { undoStack: [], redoStack: [], byteCost: 0 };
}

export function createHistoryEntry(identifier: string, patch: AuthoringPatch): HistoryEntry {
  return { identifier, patch, byteCost: canonicalByteLength(patch) };
}

export type PushResult =
  | { readonly ok: true; readonly history: DocumentHistory }
  | { readonly ok: false; readonly reason: "byteBudget" | "entryCap" };

/**
 * Nova mutação autoral: empilha entrada e invalida redo. Overflow nunca descarta
 * silenciosamente — devolve reason para decisão do host (RESOURCE_LIMIT + NEEDS_CONFIRMATION).
 * O orçamento é avaliado sobre o estado prospectivo (redo já invalidado pela nova mutação).
 */
export function pushEntry(
  history: DocumentHistory,
  entry: HistoryEntry,
  limits: HistoryLimits = DEFAULT_HISTORY_LIMITS,
): PushResult {
  const undoStack = [...history.undoStack, entry];
  const redoBytes = sumBytes(history.redoStack);
  const byteCost = history.byteCost - redoBytes + entry.byteCost;
  if (undoStack.length > limits.entryCap) {
    return { ok: false, reason: "entryCap" };
  }
  if (byteCost > limits.byteBudget) {
    return { ok: false, reason: "byteBudget" };
  }
  return { ok: true, history: { undoStack, redoStack: [], byteCost } };
}

/** Decisão do host "aplicar sem Undo": invalida redo, não empilha entrada, preserva undo. */
export function applyWithoutEntry(history: DocumentHistory): DocumentHistory {
  const redoBytes = sumBytes(history.redoStack);
  return {
    undoStack: history.undoStack,
    redoStack: [],
    byteCost: history.byteCost - redoBytes,
  };
}

export interface StackMove {
  readonly entry: HistoryEntry;
  readonly history: DocumentHistory;
}

/** Undo: topo de undo → redo; byteCost total inalterado (entrada continua armazenada). */
export function moveTopToRedo(history: DocumentHistory): StackMove | null {
  const entry = history.undoStack[history.undoStack.length - 1];
  if (entry === undefined) {
    return null;
  }
  return {
    entry,
    history: {
      undoStack: history.undoStack.slice(0, -1),
      redoStack: [...history.redoStack, entry],
      byteCost: history.byteCost,
    },
  };
}

/** Redo: topo de redo → undo; reaplica forward, sem nova entrada. */
export function moveTopToUndo(history: DocumentHistory): StackMove | null {
  const entry = history.redoStack[history.redoStack.length - 1];
  if (entry === undefined) {
    return null;
  }
  return {
    entry,
    history: {
      undoStack: [...history.undoStack, entry],
      redoStack: history.redoStack.slice(0, -1),
      byteCost: history.byteCost,
    },
  };
}

export function historyOutput(history: DocumentHistory): {
  undoCount: number;
  redoCount: number;
  canUndo: boolean;
  canRedo: boolean;
} {
  return {
    undoCount: history.undoStack.length,
    redoCount: history.redoStack.length,
    canUndo: history.undoStack.length > 0,
    canRedo: history.redoStack.length > 0,
  };
}

/** Inverso puro do patch forward: add→remove, replace→before/after trocados. */
export function invertPatch(patch: AuthoringPatch): DocumentPatch {
  if (patch.kind === "addObjectWithGeometry") {
    return {
      kind: "removeObjectWithGeometry",
      objectIdentifier: patch.object.identifier,
      geometryIdentifier: patch.geometry.identifier,
    };
  }
  if (patch.kind === "replaceGeometry") {
    return {
      kind: "replaceGeometry",
      geometryIdentifier: patch.geometryIdentifier,
      before: patch.after,
      after: patch.before,
    };
  }
  return {
    kind: "replaceObjectTransform",
    objectIdentifier: patch.objectIdentifier,
    before: patch.after,
    after: patch.before,
  };
}

/**
 * Aplica patch com precondições de identidade/snapshot. Não muta o documento recebido;
 * devolve novo DocumentData (o dispatcher valida+congela via validateDocumentData antes
 * do commit). Falha de precondição é INVALID_INPUT (patch incompatível com o estado).
 */
export function applyPatch(
  document: DocumentData,
  patch: DocumentPatch,
): MathematicsResult<DocumentData> {
  if (patch.kind === "addObjectWithGeometry") {
    return applyAdd(document, patch);
  }
  if (patch.kind === "removeObjectWithGeometry") {
    return applyRemove(document, patch);
  }
  if (patch.kind === "replaceGeometry") {
    return applyReplaceGeometry(document, patch);
  }
  return applyReplace(document, patch);
}

function applyAdd(
  document: DocumentData,
  patch: AddObjectWithGeometryPatch,
): MathematicsResult<DocumentData> {
  const identifiers = new Set([
    ...document.objects.map((object) => object.identifier),
    ...document.geometries.map((geometry) => geometry.identifier),
  ]);
  if (identifiers.has(patch.object.identifier) || identifiers.has(patch.geometry.identifier)) {
    return invalid("patch", "addObjectWithGeometry: identifier já existe no documento.");
  }
  return success({
    ...document,
    objects: [...document.objects, patch.object],
    geometries: [...document.geometries, patch.geometry],
  });
}

function applyRemove(
  document: DocumentData,
  patch: RemoveObjectWithGeometryPatch,
): MathematicsResult<DocumentData> {
  const object = getObjectById(document, patch.objectIdentifier);
  if (object?.geometryIdentifier !== patch.geometryIdentifier) {
    return invalid("patch", "removeObjectWithGeometry: objeto/geometria não conferem.");
  }
  return success({
    ...document,
    objects: document.objects.filter(
      (candidate) => candidate.identifier !== patch.objectIdentifier,
    ),
    geometries: document.geometries.filter(
      (candidate) => candidate.identifier !== patch.geometryIdentifier,
    ),
  });
}

function applyReplace(
  document: DocumentData,
  patch: ReplaceObjectTransformPatch,
): MathematicsResult<DocumentData> {
  const object = getObjectById(document, patch.objectIdentifier);
  if (object === null) {
    return invalid("patch", "replaceObjectTransform: objeto não existe.");
  }
  if (!transformsEqual(object.transform, patch.before)) {
    return invalid("patch", "replaceObjectTransform: snapshot before não confere com o estado.");
  }
  return success({
    ...document,
    objects: document.objects.map((candidate) =>
      candidate.identifier === patch.objectIdentifier
        ? { ...candidate, transform: patch.after }
        : candidate,
    ),
  });
}

function applyReplaceGeometry(
  document: DocumentData,
  patch: ReplaceGeometryPatch,
): MathematicsResult<DocumentData> {
  const geometry = getGeometryById(document, patch.geometryIdentifier);
  if (geometry === null) {
    return invalid("patch", "replaceGeometry: geometria não existe.");
  }
  if (canonicalJsonString(geometry) !== canonicalJsonString(patch.before)) {
    return invalid("patch", "replaceGeometry: snapshot before não confere com o estado.");
  }
  return success({
    ...document,
    geometries: document.geometries.map((candidate) =>
      candidate.identifier === patch.geometryIdentifier ? patch.after : candidate,
    ),
  });
}

/** Igualdade estrita de TRS (valores armazenados); usada na precondição do replace. */
export function transformsEqual(left: ObjectTransform, right: ObjectTransform): boolean {
  return (
    tuplesEqual(left.translation, right.translation) &&
    tuplesEqual(left.rotation, right.rotation) &&
    tuplesEqual(left.scale, right.scale)
  );
}

function tuplesEqual(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function sumBytes(entries: readonly HistoryEntry[]): number {
  return entries.reduce((total, entry) => total + entry.byteCost, 0);
}
