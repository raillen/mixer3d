import { intAt, numberAt } from "./dense-array-access.ts";
import {
  editableMeshFailure,
  editableMeshSuccess,
  type CreateIdentifier,
  type EditableMesh,
  type EditableMeshResult,
  type PolygonSoup,
} from "./editable-mesh.ts";

/**
 * Constrói a malha half-edge a partir de um polygon soup com vértices
 * compartilhados. N-gons são cidadãos de primeira classe: um half-edge por
 * corner de face, sem triangulação. Validação nunca repara:
 * - INVALID_INPUT: coordenada não finita, índice inválido, face com menos de 3
 *   corners, vértice repetido na face, atributos de corner desalinhados.
 * - NON_MANIFOLD_EDGE: mais de duas faces na mesma aresta não orientada (também
 *   pega faces duplicadas).
 * - NON_MANIFOLD_VERTEX: dois laços de borda tocando o mesmo vértice (bowtie de
 *   borda).
 * Limite conhecido: bowtie interior (duas leques fechados compartilhando apenas
 * um vértice) é aceito; `vertexHalfEdge` escolhe um leque e a navegação por
 * vértice não cruza leques. Operadores que dependem disso devem rejeitar ou
 * tratar o caso explicitamente.
 */
export function buildEditableMesh(
  soup: PolygonSoup,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<EditableMesh> {
  const invalid = validatePolygonSoup(soup);
  if (invalid) {
    return invalid;
  }

  const vertexCount = soup.positions.length;
  const scratch: BuildScratch = {
    origin: [],
    twin: [],
    next: [],
    previous: [],
    face: [],
    edge: [],
    halfEdgeIds: [],
    edgeIds: [],
    uv: [],
    material: [],
    directed: new Map<number, number>(),
    vertexHalfEdge: new Int32Array(vertexCount).fill(-1),
    boundaryOutgoing: new Int32Array(vertexCount).fill(-1),
    boundaryIncoming: new Int32Array(vertexCount).fill(-1),
    faceHalfEdge: [],
  };

  const faceFailure = createFaceHalfEdges(soup, scratch, createIdentifier);
  if (faceFailure) {
    return faceFailure;
  }
  const pairingFailure = pairTwinsAndBorders(scratch, createIdentifier, vertexCount);
  if (pairingFailure) {
    return pairingFailure;
  }
  linkBoundaryLoops(scratch);

  return editableMeshSuccess({
    vertexPositions: new Float64Array(soup.positions.flat()),
    vertexIds: soup.positions.map(() => createIdentifier()),
    vertexHalfEdge: scratch.vertexHalfEdge,
    halfEdgeIds: scratch.halfEdgeIds,
    halfEdgeOrigin: Int32Array.from(scratch.origin),
    halfEdgeTwin: Int32Array.from(scratch.twin),
    halfEdgeNext: Int32Array.from(scratch.next),
    halfEdgePrevious: Int32Array.from(scratch.previous),
    halfEdgeFace: Int32Array.from(scratch.face),
    halfEdgeEdge: Int32Array.from(scratch.edge),
    edgeIds: scratch.edgeIds,
    faceIds: soup.faces.map(() => createIdentifier()),
    faceHalfEdge: Int32Array.from(scratch.faceHalfEdge),
    cornerUv: Float64Array.from(scratch.uv),
    cornerMaterial: Int32Array.from(scratch.material),
  });
}

/** Buffers mutáveis da construção; o registro final é de TypedArrays densos. */
interface BuildScratch {
  readonly origin: number[];
  readonly twin: number[];
  readonly next: number[];
  readonly previous: number[];
  readonly face: number[];
  readonly edge: number[];
  readonly halfEdgeIds: string[];
  readonly edgeIds: string[];
  readonly uv: number[];
  readonly material: number[];
  readonly directed: Map<number, number>;
  readonly vertexHalfEdge: Int32Array;
  readonly boundaryOutgoing: Int32Array;
  readonly boundaryIncoming: Int32Array;
  readonly faceHalfEdge: number[];
}

function directedKey(origin: number, destination: number, vertexCount: number): number {
  return origin * vertexCount + destination;
}

function validatePolygonSoup(soup: PolygonSoup): EditableMeshResult<never> | null {
  for (const [index, position] of soup.positions.entries()) {
    // Visão alargada: a entrada em runtime pode violar a tupla estática.
    const components: readonly number[] = position;
    if (components.length !== 3 || !components.every((component) => Number.isFinite(component))) {
      return editableMeshFailure(
        "INVALID_INPUT",
        `positions[${index}]`,
        "Position must be a finite xyz triple.",
      );
    }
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
    const attributeFailure = validateCornerAttributes(face, path);
    if (attributeFailure) {
      return attributeFailure;
    }
  }
  return null;
}

function validateCornerAttributes(
  face: PolygonSoup["faces"][number],
  path: string,
): EditableMeshResult<never> | null {
  const cornerCount = face.vertexIndices.length;
  if (face.cornerUv) {
    if (face.cornerUv.length !== cornerCount) {
      return editableMeshFailure("INVALID_INPUT", path, "cornerUv length must match corner count.");
    }
    if (
      !face.cornerUv.every((uv) => {
        const pair: readonly number[] = uv;
        return pair.length === 2 && pair.every(Number.isFinite);
      })
    ) {
      return editableMeshFailure("INVALID_INPUT", path, "Corner UV must be a finite pair.");
    }
  }
  if (face.cornerMaterial) {
    if (face.cornerMaterial.length !== cornerCount) {
      return editableMeshFailure(
        "INVALID_INPUT",
        path,
        "cornerMaterial length must match corner count.",
      );
    }
    if (!face.cornerMaterial.every((slot) => Number.isInteger(slot) && slot >= 0)) {
      return editableMeshFailure(
        "INVALID_INPUT",
        path,
        "Corner material must be a non-negative integer slot.",
      );
    }
  }
  return null;
}

/** Passo 1: um half-edge por corner, laços de face fechados, arestas dirigidas registradas. */
function createFaceHalfEdges(
  soup: PolygonSoup,
  scratch: BuildScratch,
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
          `Directed edge ${origin}->${destination} already belongs to a face; edge would carry more than two faces.`,
        );
      }
      const slot = scratch.origin.length;
      scratch.directed.set(key, slot);
      scratch.origin.push(origin);
      scratch.twin.push(-1);
      scratch.face.push(faceIndex);
      scratch.edge.push(-1);
      scratch.halfEdgeIds.push(createIdentifier());
      const uv = face.cornerUv?.[cornerIndex];
      scratch.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
      scratch.material.push(face.cornerMaterial?.[cornerIndex] ?? -1);
      if (intAt(scratch.vertexHalfEdge, origin) === -1) {
        scratch.vertexHalfEdge[origin] = slot;
      }
      scratch.next.push(firstSlot + ((cornerIndex + 1) % cornerCount));
      scratch.previous.push(firstSlot + ((cornerIndex + cornerCount - 1) % cornerCount));
    }
  }
  return null;
}

/** Passo 2: pareamento de twins; arestas dirigidas sem par ganham half-edge de borda. */
function pairTwinsAndBorders(
  scratch: BuildScratch,
  createIdentifier: CreateIdentifier,
  vertexCount: number,
): EditableMeshResult<never> | null {
  const faceHalfEdgeCount = scratch.origin.length;
  for (let slot = 0; slot < faceHalfEdgeCount; slot += 1) {
    if (numberAt(scratch.twin, slot) !== -1) {
      continue;
    }
    const origin = numberAt(scratch.origin, slot);
    const destination = numberAt(scratch.origin, numberAt(scratch.next, slot));
    const reverse = scratch.directed.get(directedKey(destination, origin, vertexCount));
    const edgeSlot = scratch.edgeIds.length;
    scratch.edgeIds.push(createIdentifier());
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
    scratch.halfEdgeIds.push(createIdentifier());
    scratch.uv.push(0, 0);
    scratch.material.push(-1);
    scratch.next.push(-1);
    scratch.previous.push(-1);
    scratch.directed.set(directedKey(destination, origin, vertexCount), boundarySlot);
    if (intAt(scratch.boundaryOutgoing, destination) !== -1) {
      return editableMeshFailure(
        "NON_MANIFOLD_VERTEX",
        `vertices[${destination}]`,
        "Two boundary loops meet at this vertex (border bowtie).",
      );
    }
    scratch.boundaryOutgoing[destination] = boundarySlot;
    scratch.boundaryIncoming[origin] = boundarySlot;
  }
  return null;
}

/** Passo 3: half-edges de borda formam laços fechados em volta de cada borda. */
function linkBoundaryLoops(scratch: BuildScratch): void {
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
