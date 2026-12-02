import { intAt, numberAt } from "./dense-array-access.ts";
import {
  halfEdgeFailure,
  halfEdgeSuccess,
  type CreateIdentifier,
  type HalfEdgeMesh,
  type HalfEdgeResult,
  type PolygonSoup,
} from "./half-edge-mesh.ts";

/**
 * Builds a half-edge mesh from a polygon soup with shared vertex indices.
 * N-gons are first-class: one half-edge per face corner, no triangulation.
 * Rejections (validation never repairs):
 * - INVALID_INPUT: non-finite coordinates, bad indices, faces with <3 corners,
 *   repeated vertex inside a face, mismatched corner attributes.
 * - NON_MANIFOLD_EDGE: more than two faces incident to one undirected edge
 *   (also catches duplicate faces).
 * - NON_MANIFOLD_VERTEX: two boundary loops touching one vertex (border bowtie).
 * Known limit: an interior vertex bowtie (two closed fans sharing only a
 * vertex) is accepted; vertexHalfEdge picks one fan and vertex navigation
 * does not cross fans. Production operators must reject or handle it.
 */
export function buildHalfEdgeMesh(
  soup: PolygonSoup,
  createIdentifier: CreateIdentifier,
): HalfEdgeResult<HalfEdgeMesh> {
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

  return halfEdgeSuccess({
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

/** Build-time scratch buffers; the final record is dense TypedArrays. */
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

function validatePolygonSoup(soup: PolygonSoup): HalfEdgeResult<never> | null {
  for (const [index, position] of soup.positions.entries()) {
    // Widened view: runtime input may violate the static tuple type.
    const components: readonly number[] = position;
    if (components.length !== 3 || !components.every((component) => Number.isFinite(component))) {
      return halfEdgeFailure(
        "INVALID_INPUT",
        `positions[${index}]`,
        "Position must be a finite xyz triple.",
      );
    }
  }
  for (const [faceIndex, face] of soup.faces.entries()) {
    const path = `faces[${faceIndex}]`;
    if (face.vertexIndices.length < 3) {
      return halfEdgeFailure("INVALID_INPUT", path, "Face must have at least 3 corners.");
    }
    const seen = new Set<number>();
    for (const vertexIndex of face.vertexIndices) {
      if (
        !Number.isInteger(vertexIndex) ||
        vertexIndex < 0 ||
        vertexIndex >= soup.positions.length
      ) {
        return halfEdgeFailure("INVALID_INPUT", path, `Vertex index ${vertexIndex} out of range.`);
      }
      if (seen.has(vertexIndex)) {
        return halfEdgeFailure(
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
): HalfEdgeResult<never> | null {
  const cornerCount = face.vertexIndices.length;
  if (face.cornerUv) {
    if (face.cornerUv.length !== cornerCount) {
      return halfEdgeFailure("INVALID_INPUT", path, "cornerUv length must match corner count.");
    }
    if (
      !face.cornerUv.every((uv) => {
        const pair: readonly number[] = uv;
        return pair.length === 2 && pair.every(Number.isFinite);
      })
    ) {
      return halfEdgeFailure("INVALID_INPUT", path, "Corner UV must be a finite pair.");
    }
  }
  if (face.cornerMaterial) {
    if (face.cornerMaterial.length !== cornerCount) {
      return halfEdgeFailure(
        "INVALID_INPUT",
        path,
        "cornerMaterial length must match corner count.",
      );
    }
    if (!face.cornerMaterial.every((slot) => Number.isInteger(slot) && slot >= 0)) {
      return halfEdgeFailure(
        "INVALID_INPUT",
        path,
        "Corner material must be a non-negative integer slot.",
      );
    }
  }
  return null;
}

/** Pass 1: one half-edge per face corner, face loops closed, directed edges registered. */
function createFaceHalfEdges(
  soup: PolygonSoup,
  scratch: BuildScratch,
  createIdentifier: CreateIdentifier,
): HalfEdgeResult<never> | null {
  const vertexCount = soup.positions.length;
  for (const [faceIndex, face] of soup.faces.entries()) {
    const cornerCount = face.vertexIndices.length;
    const firstSlot = scratch.origin.length;
    scratch.faceHalfEdge.push(firstSlot);
    for (const [cornerIndex, origin] of face.vertexIndices.entries()) {
      const destination = numberAt(face.vertexIndices, (cornerIndex + 1) % cornerCount);
      const key = directedKey(origin, destination, vertexCount);
      if (scratch.directed.has(key)) {
        return halfEdgeFailure(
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

/** Pass 2: twin pairing; unpaired directed edges receive a boundary half-edge. */
function pairTwinsAndBorders(
  scratch: BuildScratch,
  createIdentifier: CreateIdentifier,
  vertexCount: number,
): HalfEdgeResult<never> | null {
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
      return halfEdgeFailure(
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

/** Pass 3: boundary half-edges form closed loops around each border. */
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
