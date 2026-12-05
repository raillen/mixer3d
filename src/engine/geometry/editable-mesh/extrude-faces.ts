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
import { identifierAt, intAt } from "./dense-array-access.ts";
import { faceHalfEdgeLoop } from "./navigate-editable-mesh.ts";
import type { Vector3 } from "../../mathematics/vector3.ts";

/**
 * Extrusão topológica de faces (MIX-020): extrude faces selecionadas ao longo
 * da normal média (Newell) ou direção explícita, preservando cap original e
 * gerando quads laterais no contorno da região. Rejeita seleção vazia, IDs
 * duplicados/desconhecidos, distância nula/não finita, direção degenerada ou
 * fronteira non-manifold (bowtie na borda da seleção).
 */
export function extrudeEditableMeshFaces(
  mesh: EditableMesh,
  faceIdentifiers: readonly string[],
  distance: number,
  createIdentifier: CreateIdentifier,
  direction?: Vector3,
): EditableMeshResult<MeshEditResult> {
  if (faceIdentifiers.length === 0) {
    return editableMeshFailure("INVALID_INPUT", "faceIdentifiers", "Selecione ao menos uma face.");
  }
  if (!Number.isFinite(distance) || distance === 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "distance",
      "Distância de extrusão deve ser finita e diferente de zero.",
    );
  }

  const selectedFaceSlots = resolveUniqueFaceSlots(mesh, faceIdentifiers);
  if (!selectedFaceSlots.success) {
    return selectedFaceSlots;
  }

  const soup = extractPreservedSoup(mesh);
  const unitDirection = resolveExtrudeDirection(
    soup.positions,
    soup.faces,
    selectedFaceSlots.value,
    direction,
  );
  if (!unitDirection.success) {
    return unitDirection;
  }

  const delta: Vector3 = [
    unitDirection.value[0] * distance,
    unitDirection.value[1] * distance,
    unitDirection.value[2] * distance,
  ];
  if (!delta.every(Number.isFinite)) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "distance",
      "Deslocamento de extrusão excedeu limite finito.",
    );
  }

  const selectedSet = new Set<number>(selectedFaceSlots.value);
  const boundaryHalfEdges = collectRegionBoundaryHalfEdges(
    mesh,
    selectedFaceSlots.value,
    selectedSet,
  );
  const bowtieCheck = validateRegionBoundaryManifold(mesh, boundaryHalfEdges);
  if (bowtieCheck !== null) {
    return bowtieCheck;
  }

  const nextPositions: (readonly [number, number, number])[] = [...soup.positions];
  const nextVertexIds: string[] = [...soup.vertexIds];
  const createdVertexIdentifiers: string[] = [];
  const createdFaceIdentifiers: string[] = [];
  const boundaryVertexSet = new Set<number>();
  const topVertexOf = new Map<number, number>();

  for (const edge of boundaryHalfEdges) {
    boundaryVertexSet.add(edge.originVertex);
    boundaryVertexSet.add(edge.destinationVertex);
  }

  // Vértices estritamente interiores à região são deslocados; vértices de borda são duplicados.
  const selectedVertices = new Set<number>();
  for (const faceSlot of selectedFaceSlots.value) {
    const face = soup.faces[faceSlot];
    if (face !== undefined) {
      for (const vertexIndex of face.vertexIndices) {
        selectedVertices.add(vertexIndex);
      }
    }
  }
  for (const vertexIndex of selectedVertices) {
    const current = nextPositions[vertexIndex];
    if (current === undefined) {
      continue;
    }
    const moved: readonly [number, number, number] = [
      current[0] + delta[0],
      current[1] + delta[1],
      current[2] + delta[2],
    ];
    if (!moved.every(Number.isFinite)) {
      return editableMeshFailure("INVALID_INPUT", "distance", "Posição extrudida não é finita.");
    }
    if (boundaryVertexSet.has(vertexIndex)) {
      const topSlot = nextPositions.length;
      const topId = createIdentifier();
      nextPositions.push(moved);
      nextVertexIds.push(topId);
      createdVertexIdentifiers.push(topId);
      topVertexOf.set(vertexIndex, topSlot);
    } else {
      nextPositions[vertexIndex] = moved;
      topVertexOf.set(vertexIndex, vertexIndex);
    }
  }

  const lateralBySourceFace = new Map<string, string[]>();
  const nextFaces: PreservedFaceLoop[] = soup.faces.map((face, faceSlot) => {
    if (!selectedSet.has(faceSlot)) {
      return face;
    }
    return {
      ...face,
      vertexIndices: face.vertexIndices.map(
        (vertexIndex) => topVertexOf.get(vertexIndex) ?? vertexIndex,
      ),
    };
  });

  for (const edge of boundaryHalfEdges) {
    const uTop = topVertexOf.get(edge.originVertex);
    const vTop = topVertexOf.get(edge.destinationVertex);
    if (uTop === undefined || vTop === undefined) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "faceIdentifiers",
        "Vértice de borda ausente na extrusão.",
      );
    }
    const lateralFaceId = createIdentifier();
    createdFaceIdentifiers.push(lateralFaceId);
    const list = lateralBySourceFace.get(edge.sourceFaceId) ?? [];
    list.push(lateralFaceId);
    lateralBySourceFace.set(edge.sourceFaceId, list);
    nextFaces.push({
      faceIdentifier: lateralFaceId,
      vertexIndices: [edge.originVertex, edge.destinationVertex, vTop, uTop],
      cornerUv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      cornerMaterial: [
        edge.cornerMaterial,
        edge.cornerMaterial,
        edge.cornerMaterial,
        edge.cornerMaterial,
      ],
    });
  }

  const assembled = assembleEditableMeshWithIdentifiers(
    { positions: nextPositions, vertexIds: nextVertexIds, faces: nextFaces },
    mesh,
    createIdentifier,
  );
  if (!assembled.success) {
    return assembled;
  }

  const remap: ElementRemapEntry[] = selectedFaceSlots.value.map((faceSlot) => {
    const faceId = identifierAt(mesh.faceIds, faceSlot);
    return {
      oldIdentifier: faceId,
      newIdentifiers: [faceId, ...(lateralBySourceFace.get(faceId) ?? [])],
    };
  });

  return editableMeshSuccess({
    mesh: assembled.value.mesh,
    remap,
    createdVertexIdentifiers,
    createdEdgeIdentifiers: assembled.value.createdEdgeIdentifiers,
    createdFaceIdentifiers,
    createdHalfEdgeIdentifiers: assembled.value.createdHalfEdgeIdentifiers,
    deletedIdentifiers: [],
  });
}

interface RegionBoundaryHalfEdge {
  readonly sourceFaceId: string;
  readonly originVertex: number;
  readonly destinationVertex: number;
  readonly cornerMaterial: number;
}

function resolveUniqueFaceSlots(
  mesh: EditableMesh,
  faceIdentifiers: readonly string[],
): EditableMeshResult<readonly number[]> {
  const seen = new Set<string>();
  const slots: number[] = [];
  for (const identifier of faceIdentifiers) {
    if (seen.has(identifier)) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "faceIdentifiers",
        `Face "${identifier}" repetida na seleção.`,
      );
    }
    seen.add(identifier);
    const slot = mesh.faceIds.indexOf(identifier);
    if (slot === -1) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "faceIdentifiers",
        `Face "${identifier}" não existe.`,
      );
    }
    slots.push(slot);
  }
  return editableMeshSuccess(slots);
}

function resolveExtrudeDirection(
  positions: readonly (readonly [number, number, number])[],
  faces: readonly PreservedFaceLoop[],
  selectedFaceSlots: readonly number[],
  explicitDirection: Vector3 | undefined,
): EditableMeshResult<Vector3> {
  if (explicitDirection !== undefined) {
    if (!explicitDirection.every(Number.isFinite)) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "direction",
        "Direção deve ter componentes finitos.",
      );
    }
    const len = Math.hypot(explicitDirection[0], explicitDirection[1], explicitDirection[2]);
    if (len <= 1e-12) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "direction",
        "Direção não pode ter magnitude nula.",
      );
    }
    return editableMeshSuccess([
      explicitDirection[0] / len,
      explicitDirection[1] / len,
      explicitDirection[2] / len,
    ]);
  }
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const faceSlot of selectedFaceSlots) {
    const face = faces[faceSlot];
    if (face === undefined) {
      continue;
    }
    const normal = computeNewellNormal(positions, face.vertexIndices);
    if (normal === null) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "faceIdentifiers",
        `Face "${face.faceIdentifier}" é degenerada para extrusão.`,
      );
    }
    sx += normal[0];
    sy += normal[1];
    sz += normal[2];
  }
  const len = Math.hypot(sx, sy, sz);
  if (len <= 1e-12 || !Number.isFinite(len)) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "faceIdentifiers",
      "Normais das faces selecionadas se anulam; informe direction explícita.",
    );
  }
  return editableMeshSuccess([sx / len, sy / len, sz / len]);
}

function collectRegionBoundaryHalfEdges(
  mesh: EditableMesh,
  selectedFaceSlots: readonly number[],
  selectedSet: ReadonlySet<number>,
): RegionBoundaryHalfEdge[] {
  const result: RegionBoundaryHalfEdge[] = [];
  for (const faceSlot of selectedFaceSlots) {
    const sourceFaceId = identifierAt(mesh.faceIds, faceSlot);
    for (const halfEdgeSlot of faceHalfEdgeLoop(mesh, faceSlot)) {
      const twin = intAt(mesh.halfEdgeTwin, halfEdgeSlot);
      const twinFace = intAt(mesh.halfEdgeFace, twin);
      if (twinFace === -1 || !selectedSet.has(twinFace)) {
        result.push({
          sourceFaceId,
          originVertex: intAt(mesh.halfEdgeOrigin, halfEdgeSlot),
          destinationVertex: intAt(mesh.halfEdgeOrigin, intAt(mesh.halfEdgeNext, halfEdgeSlot)),
          cornerMaterial: intAt(mesh.cornerMaterial, halfEdgeSlot),
        });
      }
    }
  }
  return result;
}

function validateRegionBoundaryManifold(
  mesh: EditableMesh,
  boundaryHalfEdges: readonly RegionBoundaryHalfEdge[],
): EditableMeshResult<never> | null {
  const outgoing = new Map<number, number>();
  const incoming = new Map<number, number>();
  for (const edge of boundaryHalfEdges) {
    const nextOut = (outgoing.get(edge.originVertex) ?? 0) + 1;
    const nextIn = (incoming.get(edge.destinationVertex) ?? 0) + 1;
    if (nextOut > 1 || nextIn > 1) {
      return editableMeshFailure(
        "NON_MANIFOLD_VERTEX",
        "faceIdentifiers",
        `Seleção pinçada no vértice "${identifierAt(mesh.vertexIds, nextOut > 1 ? edge.originVertex : edge.destinationVertex)}".`,
      );
    }
    outgoing.set(edge.originVertex, nextOut);
    incoming.set(edge.destinationVertex, nextIn);
  }
  return null;
}

function computeNewellNormal(
  positions: readonly (readonly [number, number, number])[],
  loop: readonly number[],
): Vector3 | null {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const current = positions[loop[i] ?? 0] ?? [0, 0, 0];
    const next = positions[loop[(i + 1) % loop.length] ?? 0] ?? current;
    x += (current[1] - next[1]) * (current[2] + next[2]);
    y += (current[2] - next[2]) * (current[0] + next[0]);
    z += (current[0] - next[0]) * (current[1] + next[1]);
  }
  const len = Math.hypot(x, y, z);
  return len > 1e-12 && Number.isFinite(len) ? [x / len, y / len, z / len] : null;
}
