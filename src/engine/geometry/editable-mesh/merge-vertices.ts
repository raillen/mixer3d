import {
  editableMeshFailure,
  editableMeshSuccess,
  type CreateIdentifier,
  type EditableMesh,
  type EditableMeshResult,
  type ElementRemapEntry,
  type MeshEditResult,
} from "./editable-mesh.ts";
import {
  assembleEditableMeshWithIdentifiers,
  extractPreservedSoup,
  type PreservedFaceLoop,
} from "./assemble-editable-mesh.ts";
import { identifierAt } from "./dense-array-access.ts";

export type MergeVerticesMode = "center" | "first" | "last" | "byDistance";

export interface MergeVerticesOptions {
  readonly mode: MergeVerticesMode;
  readonly vertexIdentifiers: readonly string[];
  readonly tolerance?: number;
  readonly removeDegenerateFaces?: boolean;
}

export interface MergeVerticesResult extends MeshEditResult {
  readonly changed: boolean;
}

/**
 * Mescla vértices (MIX-020): modos center/first/last para seleção explícita (>=2
 * vértices) ou byDistance com tolerância estrita. Remoção de faces degeneradas
 * (<3 cantos após mesclagem) exige `removeDegenerateFaces: true` (política explícita,
 * nunca silenciosa). Rejeita colapso total da malha ou resultado non-manifold.
 */
export function mergeEditableMeshVertices(
  mesh: EditableMesh,
  options: MergeVerticesOptions,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MergeVerticesResult> {
  const uniqueSlots = resolveUniqueVertexSlots(mesh, options.vertexIdentifiers);
  if (!uniqueSlots.success) {
    return uniqueSlots;
  }

  const soup = extractPreservedSoup(mesh);
  const clusters = buildMergeClusters(mesh, soup.positions, options, uniqueSlots.value);
  if (!clusters.success) {
    return clusters;
  }
  if (clusters.value.length === 0) {
    return editableMeshSuccess({
      changed: false,
      mesh,
      remap: [],
      createdVertexIdentifiers: [],
      createdEdgeIdentifiers: [],
      createdFaceIdentifiers: [],
      createdHalfEdgeIdentifiers: [],
      deletedIdentifiers: [],
    });
  }

  const replacementOf = soup.vertexIds.map((_, slot) => slot);
  const nextPositions: (readonly [number, number, number])[] = [...soup.positions];
  const removedVertexIds = new Set<string>();
  const remap: ElementRemapEntry[] = [];

  for (const cluster of clusters.value) {
    nextPositions[cluster.targetSlot] = cluster.targetPosition;
    const targetId = identifierAt(mesh.vertexIds, cluster.targetSlot);
    for (const removedSlot of cluster.removedSlots) {
      replacementOf[removedSlot] = cluster.targetSlot;
      const removedId = identifierAt(mesh.vertexIds, removedSlot);
      removedVertexIds.add(removedId);
      remap.push({ oldIdentifier: removedId, newIdentifiers: [targetId] });
    }
  }

  const removeDegenerates = options.removeDegenerateFaces ?? false;
  const deletedIdentifiers: string[] = [...removedVertexIds];
  const collapsedFaces: PreservedFaceLoop[] = [];

  for (const face of soup.faces) {
    const collapsed = collapseFaceCorners(face, replacementOf);
    if (collapsed.vertexIndices.length < 3) {
      if (!removeDegenerates) {
        return editableMeshFailure(
          "INVALID_INPUT",
          "removeDegenerateFaces",
          `Mesclagem deixa a face "${face.faceIdentifier}" degenerada (< 3 cantos); habilite removeDegenerateFaces para removê-la explicitamente.`,
        );
      }
      deletedIdentifiers.push(face.faceIdentifier);
      remap.push({ oldIdentifier: face.faceIdentifier, newIdentifiers: [] });
      continue;
    }
    const uniqueInFace = new Set(collapsed.vertexIndices);
    if (uniqueInFace.size !== collapsed.vertexIndices.length) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "vertexIdentifiers",
        `Mesclagem pinça vértices não consecutivos da face "${face.faceIdentifier}".`,
      );
    }
    collapsedFaces.push(collapsed);
  }

  if (collapsedFaces.length === 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "vertexIdentifiers",
      "Mesclagem removeria todas as faces da malha.",
    );
  }

  const usedSlots = new Set<number>();
  for (const face of collapsedFaces) {
    for (const slot of face.vertexIndices) {
      usedSlots.add(slot);
    }
  }

  const compactSlotOf = new Map<number, number>();
  const compactPositions: (readonly [number, number, number])[] = [];
  const compactVertexIds: string[] = [];
  for (let slot = 0; slot < soup.vertexIds.length; slot += 1) {
    const vertexId = identifierAt(mesh.vertexIds, slot);
    if (!usedSlots.has(slot)) {
      if (!removedVertexIds.has(vertexId)) {
        deletedIdentifiers.push(vertexId);
        remap.push({ oldIdentifier: vertexId, newIdentifiers: [] });
      }
      continue;
    }
    const pos = nextPositions[slot];
    if (pos === undefined) {
      continue;
    }
    compactSlotOf.set(slot, compactPositions.length);
    compactPositions.push(pos);
    compactVertexIds.push(vertexId);
  }

  const compactFaces: PreservedFaceLoop[] = collapsedFaces.map((face) => ({
    ...face,
    vertexIndices: face.vertexIndices.map((slot) => compactSlotOf.get(slot) ?? slot),
  }));

  const assembled = assembleEditableMeshWithIdentifiers(
    { positions: compactPositions, vertexIds: compactVertexIds, faces: compactFaces },
    mesh,
    createIdentifier,
  );
  if (!assembled.success) {
    return assembled;
  }

  return editableMeshSuccess({
    changed: true,
    mesh: assembled.value.mesh,
    remap,
    createdVertexIdentifiers: [],
    createdEdgeIdentifiers: assembled.value.createdEdgeIdentifiers,
    createdFaceIdentifiers: [],
    createdHalfEdgeIdentifiers: assembled.value.createdHalfEdgeIdentifiers,
    deletedIdentifiers,
  });
}

interface MergeCluster {
  readonly targetSlot: number;
  readonly targetPosition: readonly [number, number, number];
  readonly removedSlots: readonly number[];
}

function resolveUniqueVertexSlots(
  mesh: EditableMesh,
  vertexIdentifiers: readonly string[],
): EditableMeshResult<readonly number[]> {
  const seen = new Set<string>();
  const slots: number[] = [];
  for (const identifier of vertexIdentifiers) {
    if (seen.has(identifier)) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "vertexIdentifiers",
        `Vértice "${identifier}" repetido.`,
      );
    }
    seen.add(identifier);
    const slot = mesh.vertexIds.indexOf(identifier);
    if (slot === -1) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "vertexIdentifiers",
        `Vértice "${identifier}" não existe.`,
      );
    }
    slots.push(slot);
  }
  return editableMeshSuccess(slots);
}

function buildMergeClusters(
  mesh: EditableMesh,
  positions: readonly (readonly [number, number, number])[],
  options: MergeVerticesOptions,
  selectedSlots: readonly number[],
): EditableMeshResult<readonly MergeCluster[]> {
  if (options.mode !== "byDistance") {
    if (selectedSlots.length < 2) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "vertexIdentifiers",
        "Selecione pelo menos 2 vértices para mesclar.",
      );
    }
    const targetSlot =
      options.mode === "last"
        ? (selectedSlots.at(-1) ?? selectedSlots[0] ?? 0)
        : (selectedSlots[0] ?? 0);
    const targetPosition =
      options.mode === "center"
        ? centroidOf(positions, selectedSlots)
        : (positions[targetSlot] ?? [0, 0, 0]);
    const removedSlots = selectedSlots.filter((slot) => slot !== targetSlot);
    return editableMeshSuccess([{ targetSlot, targetPosition, removedSlots }]);
  }

  const tolerance = options.tolerance;
  if (tolerance === undefined || !Number.isFinite(tolerance) || tolerance <= 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "tolerance",
      "Modo byDistance exige tolerância finita > 0.",
    );
  }
  const candidates =
    selectedSlots.length > 0 ? [...selectedSlots] : mesh.vertexIds.map((_, slot) => slot);
  const clusters: MergeCluster[] = [];
  const visited = new Set<number>();
  const toleranceSquared = tolerance * tolerance;

  for (const seed of candidates) {
    if (visited.has(seed)) {
      continue;
    }
    const group: number[] = [seed];
    visited.add(seed);
    // Fecho transitivo por proximidade dentro do conjunto candidato.
    let cursor = 0;
    while (cursor < group.length) {
      const current = group[cursor] ?? seed;
      cursor += 1;
      const pA = positions[current];
      if (pA === undefined) {
        continue;
      }
      for (const candidate of candidates) {
        if (visited.has(candidate)) {
          continue;
        }
        const pB = positions[candidate];
        if (pB === undefined) {
          continue;
        }
        const dx = pA[0] - pB[0];
        const dy = pA[1] - pB[1];
        const dz = pA[2] - pB[2];
        if (dx * dx + dy * dy + dz * dz <= toleranceSquared) {
          visited.add(candidate);
          group.push(candidate);
        }
      }
    }
    if (group.length > 1) {
      group.sort((a, b) => a - b);
      const targetSlot = group[0] ?? seed;
      clusters.push({
        targetSlot,
        targetPosition: centroidOf(positions, group),
        removedSlots: group.slice(1),
      });
    }
  }
  return editableMeshSuccess(clusters);
}

function collapseFaceCorners(
  face: PreservedFaceLoop,
  replacementOf: readonly number[],
): PreservedFaceLoop {
  const vertices: number[] = [];
  const uvs: (readonly [number, number])[] = [];
  const materials: number[] = [];
  for (let i = 0; i < face.vertexIndices.length; i += 1) {
    const mapped = replacementOf[face.vertexIndices[i] ?? 0] ?? 0;
    const prev = vertices.at(-1);
    if (mapped === prev) {
      continue;
    }
    vertices.push(mapped);
    uvs.push(face.cornerUv?.[i] ?? [0, 0]);
    materials.push(face.cornerMaterial?.[i] ?? -1);
  }
  if (vertices.length > 1 && vertices[0] === vertices.at(-1)) {
    vertices.pop();
    uvs.pop();
    materials.pop();
  }
  return {
    faceIdentifier: face.faceIdentifier,
    vertexIndices: vertices,
    cornerUv: uvs,
    cornerMaterial: materials,
  };
}

function centroidOf(
  positions: readonly (readonly [number, number, number])[],
  slots: readonly number[],
): readonly [number, number, number] {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const slot of slots) {
    const p = positions[slot] ?? [0, 0, 0];
    sx += p[0];
    sy += p[1];
    sz += p[2];
  }
  const count = slots.length || 1;
  return [sx / count, sy / count, sz / count];
}
