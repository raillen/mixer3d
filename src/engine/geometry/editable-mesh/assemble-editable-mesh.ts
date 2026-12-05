import { floatAt, identifierAt, intAt, numberAt } from "./dense-array-access.ts";
import {
  editableMeshFailure,
  editableMeshSuccess,
  type CreateIdentifier,
  type EditableMesh,
  type EditableMeshResult,
} from "./editable-mesh.ts";
import { faceHalfEdgeLoop, validateEditableMesh } from "./navigate-editable-mesh.ts";

/**
 * Reconstrói a malha half-edge preservando identidades estáveis de vértices, faces
 * e arestas sobreviventes (copy-on-edit, nunca muta `previousMesh`). Novos elementos
 * recebem IDs do gerador explícito; entradas inválidas ou non-manifold são rejeitadas
 * sem reparo.
 */

export interface PreservedFaceLoop {
  readonly faceIdentifier: string;
  readonly vertexIndices: readonly number[];
  readonly cornerUv?: readonly (readonly [number, number])[];
  readonly cornerMaterial?: readonly number[];
}

export interface PreservedPolygonSoup {
  readonly positions: readonly (readonly [number, number, number])[];
  readonly vertexIds: readonly string[];
  readonly faces: readonly PreservedFaceLoop[];
}

export interface AssembledEditableMesh {
  readonly mesh: EditableMesh;
  readonly createdEdgeIdentifiers: readonly string[];
  readonly createdHalfEdgeIdentifiers: readonly string[];
}

export function collectRemovedIdentifiers(
  previousMesh: EditableMesh,
  nextMesh: EditableMesh,
): readonly string[] {
  const survivingVertices = new Set(nextMesh.vertexIds);
  const survivingEdges = new Set(nextMesh.edgeIds);
  const survivingFaces = new Set(nextMesh.faceIds);
  const survivingHalfEdges = new Set(nextMesh.halfEdgeIds);
  const deleted: string[] = [];
  for (const id of previousMesh.vertexIds) {
    if (!survivingVertices.has(id)) {
      deleted.push(id);
    }
  }
  for (const id of previousMesh.edgeIds) {
    if (!survivingEdges.has(id)) {
      deleted.push(id);
    }
  }
  for (const id of previousMesh.faceIds) {
    if (!survivingFaces.has(id)) {
      deleted.push(id);
    }
  }
  for (const id of previousMesh.halfEdgeIds) {
    if (!survivingHalfEdges.has(id)) {
      deleted.push(id);
    }
  }
  return deleted;
}

export function extractPreservedSoup(mesh: EditableMesh): PreservedPolygonSoup {
  const positions: (readonly [number, number, number])[] = [];
  for (let slot = 0; slot < mesh.vertexIds.length; slot += 1) {
    positions.push([
      floatAt(mesh.vertexPositions, slot * 3),
      floatAt(mesh.vertexPositions, slot * 3 + 1),
      floatAt(mesh.vertexPositions, slot * 3 + 2),
    ]);
  }
  const faces: PreservedFaceLoop[] = [];
  for (let faceSlot = 0; faceSlot < mesh.faceIds.length; faceSlot += 1) {
    const loop = faceHalfEdgeLoop(mesh, faceSlot);
    const vertexIndices: number[] = [];
    const cornerUv: (readonly [number, number])[] = [];
    const cornerMaterial: number[] = [];
    for (const halfEdgeSlot of loop) {
      vertexIndices.push(intAt(mesh.halfEdgeOrigin, halfEdgeSlot));
      cornerUv.push([
        floatAt(mesh.cornerUv, halfEdgeSlot * 2),
        floatAt(mesh.cornerUv, halfEdgeSlot * 2 + 1),
      ]);
      cornerMaterial.push(intAt(mesh.cornerMaterial, halfEdgeSlot));
    }
    faces.push({
      faceIdentifier: identifierAt(mesh.faceIds, faceSlot),
      vertexIndices,
      cornerUv,
      cornerMaterial,
    });
  }
  return { positions, vertexIds: [...mesh.vertexIds], faces };
}

export function assembleEditableMeshWithIdentifiers(
  soup: PreservedPolygonSoup,
  previousMesh: EditableMesh,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<AssembledEditableMesh> {
  const invalid = validatePreservedSoup(soup);
  if (invalid !== null) {
    return invalid;
  }

  const reusedEdges = collectExistingEdgeIds(previousMesh);
  const reusedHalfEdges = collectExistingHalfEdgeIds(previousMesh);
  const vertexCount = soup.positions.length;
  const scratch: AssembleScratch = {
    origin: [],
    twin: [],
    next: [],
    previous: [],
    face: [],
    edge: [],
    halfEdgeIds: [],
    edgeIds: [],
    createdEdgeIdentifiers: [],
    createdHalfEdgeIdentifiers: [],
    uv: [],
    material: [],
    directed: new Map<number, number>(),
    vertexHalfEdge: new Int32Array(vertexCount).fill(-1),
    boundaryOutgoing: new Int32Array(vertexCount).fill(-1),
    boundaryIncoming: new Int32Array(vertexCount).fill(-1),
    faceHalfEdge: [],
  };

  const faceFailure = createFaceHalfEdges(soup, scratch, reusedHalfEdges, createIdentifier);
  if (faceFailure !== null) {
    return faceFailure;
  }
  const pairingFailure = pairTwinsAndBorders(
    soup,
    scratch,
    reusedEdges,
    reusedHalfEdges,
    createIdentifier,
    vertexCount,
  );
  if (pairingFailure !== null) {
    return pairingFailure;
  }
  linkBoundaryLoops(scratch);

  const mesh: EditableMesh = {
    vertexPositions: new Float64Array(soup.positions.flat()),
    vertexIds: [...soup.vertexIds],
    vertexHalfEdge: scratch.vertexHalfEdge,
    halfEdgeIds: scratch.halfEdgeIds,
    halfEdgeOrigin: Int32Array.from(scratch.origin),
    halfEdgeTwin: Int32Array.from(scratch.twin),
    halfEdgeNext: Int32Array.from(scratch.next),
    halfEdgePrevious: Int32Array.from(scratch.previous),
    halfEdgeFace: Int32Array.from(scratch.face),
    halfEdgeEdge: Int32Array.from(scratch.edge),
    edgeIds: scratch.edgeIds,
    faceIds: soup.faces.map((face) => face.faceIdentifier),
    faceHalfEdge: Int32Array.from(scratch.faceHalfEdge),
    cornerUv: Float64Array.from(scratch.uv),
    cornerMaterial: Int32Array.from(scratch.material),
  };

  const problems = validateEditableMesh(mesh);
  if (problems.length > 0) {
    return editableMeshFailure("INVALID_INPUT", "mesh", problems.join(" "));
  }
  return editableMeshSuccess({
    mesh,
    createdEdgeIdentifiers: scratch.createdEdgeIdentifiers,
    createdHalfEdgeIdentifiers: scratch.createdHalfEdgeIdentifiers,
  });
}

interface AssembleScratch {
  readonly origin: number[];
  readonly twin: number[];
  readonly next: number[];
  readonly previous: number[];
  readonly face: number[];
  readonly edge: number[];
  readonly halfEdgeIds: string[];
  readonly edgeIds: string[];
  readonly createdEdgeIdentifiers: string[];
  readonly createdHalfEdgeIdentifiers: string[];
  readonly uv: number[];
  readonly material: number[];
  readonly directed: Map<number, number>;
  readonly vertexHalfEdge: Int32Array;
  readonly boundaryOutgoing: Int32Array;
  readonly boundaryIncoming: Int32Array;
  readonly faceHalfEdge: number[];
}

function undirectedEdgeKey(vertexIdA: string, vertexIdB: string): string {
  return vertexIdA < vertexIdB ? `${vertexIdA}\0${vertexIdB}` : `${vertexIdB}\0${vertexIdA}`;
}

function directedCornerKey(faceId: string, originId: string, destinationId: string): string {
  return `${faceId}\0${originId}\0${destinationId}`;
}

function collectExistingEdgeIds(mesh: EditableMesh): Map<string, string> {
  const map = new Map<string, string>();
  for (let slot = 0; slot < mesh.halfEdgeIds.length; slot += 1) {
    const origin = intAt(mesh.halfEdgeOrigin, slot);
    const destination = intAt(mesh.halfEdgeOrigin, intAt(mesh.halfEdgeNext, slot));
    const key = undirectedEdgeKey(
      identifierAt(mesh.vertexIds, origin),
      identifierAt(mesh.vertexIds, destination),
    );
    if (!map.has(key)) {
      map.set(key, identifierAt(mesh.edgeIds, intAt(mesh.halfEdgeEdge, slot)));
    }
  }
  return map;
}

function collectExistingHalfEdgeIds(mesh: EditableMesh): Map<string, string> {
  const map = new Map<string, string>();
  for (let slot = 0; slot < mesh.halfEdgeIds.length; slot += 1) {
    const faceSlot = intAt(mesh.halfEdgeFace, slot);
    const faceId = faceSlot === -1 ? "" : identifierAt(mesh.faceIds, faceSlot);
    const origin = intAt(mesh.halfEdgeOrigin, slot);
    const destination = intAt(mesh.halfEdgeOrigin, intAt(mesh.halfEdgeNext, slot));
    const key = directedCornerKey(
      faceId,
      identifierAt(mesh.vertexIds, origin),
      identifierAt(mesh.vertexIds, destination),
    );
    map.set(key, identifierAt(mesh.halfEdgeIds, slot));
  }
  return map;
}

function directedKey(origin: number, destination: number, vertexCount: number): number {
  return origin * vertexCount + destination;
}

function validatePreservedSoup(soup: PreservedPolygonSoup): EditableMeshResult<never> | null {
  if (soup.positions.length !== soup.vertexIds.length) {
    return editableMeshFailure("INVALID_INPUT", "vertexIds", "vertexIds length mismatch.");
  }
  for (const [index, position] of soup.positions.entries()) {
    const components: readonly number[] = position;
    if (components.length !== 3 || !components.every((component) => Number.isFinite(component))) {
      return editableMeshFailure(
        "INVALID_INPUT",
        `positions[${index}]`,
        "Position must be finite.",
      );
    }
  }
  if (soup.faces.length === 0) {
    return editableMeshFailure("INVALID_INPUT", "faces", "Mesh must have at least one face.");
  }
  for (const [faceIndex, face] of soup.faces.entries()) {
    const path = `faces[${faceIndex}]`;
    if (face.vertexIndices.length < 3) {
      return editableMeshFailure("INVALID_INPUT", path, "Face must have at least 3 corners.");
    }
    const seen = new Set<number>();
    for (const vertexIndex of face.vertexIndices) {
      if (
        !Number.isInteger(vertexIndex) ||
        vertexIndex < 0 ||
        vertexIndex >= soup.positions.length
      ) {
        return editableMeshFailure(
          "INVALID_INPUT",
          path,
          `Vertex index ${vertexIndex} out of range.`,
        );
      }
      if (seen.has(vertexIndex)) {
        return editableMeshFailure(
          "INVALID_INPUT",
          path,
          `Vertex index ${vertexIndex} repeated in face.`,
        );
      }
      seen.add(vertexIndex);
    }
  }
  return null;
}

function createFaceHalfEdges(
  soup: PreservedPolygonSoup,
  scratch: AssembleScratch,
  reusedHalfEdges: ReadonlyMap<string, string>,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<never> | null {
  const vertexCount = soup.positions.length;
  for (const [faceIndex, face] of soup.faces.entries()) {
    const cornerCount = face.vertexIndices.length;
    const firstSlot = scratch.origin.length;
    scratch.faceHalfEdge.push(firstSlot);
    for (const [cornerIndex, origin] of face.vertexIndices.entries()) {
      const destination = numberAt(face.vertexIndices, (cornerIndex + 1) % cornerCount);
      const key = directedKey(origin, destination, vertexCount);
      if (scratch.directed.has(key)) {
        return editableMeshFailure(
          "NON_MANIFOLD_EDGE",
          `faces[${faceIndex}]`,
          `Aresta dirigida ${origin}->${destination} teria mais de duas faces.`,
        );
      }
      const slot = scratch.origin.length;
      scratch.directed.set(key, slot);
      scratch.origin.push(origin);
      scratch.twin.push(-1);
      scratch.face.push(faceIndex);
      scratch.edge.push(-1);
      const cornerKey = directedCornerKey(
        face.faceIdentifier,
        identifierAt(soup.vertexIds, origin),
        identifierAt(soup.vertexIds, destination),
      );
      const existingHalfEdge = reusedHalfEdges.get(cornerKey);
      if (existingHalfEdge !== undefined) {
        scratch.halfEdgeIds.push(existingHalfEdge);
      } else {
        const created = createIdentifier();
        scratch.halfEdgeIds.push(created);
        scratch.createdHalfEdgeIdentifiers.push(created);
      }
      const uv = face.cornerUv?.[cornerIndex];
      scratch.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
      const mat = face.cornerMaterial?.[cornerIndex] ?? -1;
      scratch.material.push(mat >= 0 ? mat : -1);
      if (intAt(scratch.vertexHalfEdge, origin) === -1) {
        scratch.vertexHalfEdge[origin] = slot;
      }
      scratch.next.push(firstSlot + ((cornerIndex + 1) % cornerCount));
      scratch.previous.push(firstSlot + ((cornerIndex + cornerCount - 1) % cornerCount));
    }
  }
  return null;
}

function pairTwinsAndBorders(
  soup: PreservedPolygonSoup,
  scratch: AssembleScratch,
  reusedEdges: ReadonlyMap<string, string>,
  reusedHalfEdges: ReadonlyMap<string, string>,
  createIdentifier: CreateIdentifier,
  vertexCount: number,
): EditableMeshResult<never> | null {
  const faceHalfEdgeCount = scratch.origin.length;
  const allocatedEdgeIds = new Set<string>();
  for (let slot = 0; slot < faceHalfEdgeCount; slot += 1) {
    if (numberAt(scratch.twin, slot) !== -1) {
      continue;
    }
    const origin = numberAt(scratch.origin, slot);
    const destination = numberAt(scratch.origin, numberAt(scratch.next, slot));
    const reverse = scratch.directed.get(directedKey(destination, origin, vertexCount));
    const edgeKey = undirectedEdgeKey(
      identifierAt(soup.vertexIds, origin),
      identifierAt(soup.vertexIds, destination),
    );
    const candidateEdgeId = reusedEdges.get(edgeKey);
    let edgeId: string;
    if (candidateEdgeId !== undefined && !allocatedEdgeIds.has(candidateEdgeId)) {
      edgeId = candidateEdgeId;
    } else {
      edgeId = createIdentifier();
      scratch.createdEdgeIdentifiers.push(edgeId);
    }
    allocatedEdgeIds.add(edgeId);
    const edgeSlot = scratch.edgeIds.length;
    scratch.edgeIds.push(edgeId);
    if (reverse !== undefined) {
      scratch.twin[slot] = reverse;
      scratch.twin[reverse] = slot;
      scratch.edge[slot] = edgeSlot;
      scratch.edge[reverse] = edgeSlot;
      continue;
    }
    const boundarySlot = scratch.origin.length;
    scratch.origin.push(destination);
    scratch.twin.push(slot);
    scratch.twin[slot] = boundarySlot;
    scratch.face.push(-1);
    scratch.edge.push(edgeSlot);
    scratch.edge[slot] = edgeSlot;
    const boundaryKey = directedCornerKey(
      "",
      identifierAt(soup.vertexIds, destination),
      identifierAt(soup.vertexIds, origin),
    );
    const existingBoundaryId = reusedHalfEdges.get(boundaryKey);
    if (existingBoundaryId !== undefined) {
      scratch.halfEdgeIds.push(existingBoundaryId);
    } else {
      const created = createIdentifier();
      scratch.halfEdgeIds.push(created);
      scratch.createdHalfEdgeIdentifiers.push(created);
    }
    scratch.uv.push(0, 0);
    scratch.material.push(-1);
    scratch.next.push(-1);
    scratch.previous.push(-1);
    scratch.directed.set(directedKey(destination, origin, vertexCount), boundarySlot);
    if (intAt(scratch.boundaryOutgoing, destination) !== -1) {
      return editableMeshFailure(
        "NON_MANIFOLD_VERTEX",
        `vertices[${destination}]`,
        "Dois laços de borda tocam o mesmo vértice (bowtie de borda).",
      );
    }
    scratch.boundaryOutgoing[destination] = boundarySlot;
    scratch.boundaryIncoming[origin] = boundarySlot;
  }
  return null;
}

function linkBoundaryLoops(scratch: AssembleScratch): void {
  for (let slot = 0; slot < scratch.origin.length; slot += 1) {
    if (numberAt(scratch.face, slot) !== -1) {
      continue;
    }
    const origin = numberAt(scratch.origin, slot);
    const destination = numberAt(scratch.origin, numberAt(scratch.twin, slot));
    scratch.next[slot] = intAt(scratch.boundaryOutgoing, destination);
    scratch.previous[slot] = intAt(scratch.boundaryIncoming, origin);
  }
}
