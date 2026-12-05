import { floatAt, intAt, numberAt, identifierAt } from "./dense-array-access.ts";
import {
  editableMeshFailure,
  editableMeshSuccess,
  type CreateIdentifier,
  type EditableMesh,
  type EditableMeshResult,
  type ElementRemapEntry,
} from "./editable-mesh.ts";
import { faceHalfEdgeLoop } from "./navigate-editable-mesh.ts";

export interface SplitFaceResult {
  readonly mesh: EditableMesh;
  readonly remap: readonly ElementRemapEntry[];
  readonly createdFaceIdentifiers: readonly string[];
  readonly createdHalfEdgeIdentifiers: readonly string[];
  readonly createdEdgeIdentifiers: readonly string[];
  readonly deletedIdentifiers: readonly string[];
}

/**
 * Divide uma face entre dois corners não adjacentes (corte diagonal), o
 * primeiro operador topológico do kernel e a prova do remap de elementos.
 * A peça A mantém slot e identificador da face original; a peça B é anexada.
 * Atributos dos corners existentes são preservados; os dois corners novos da
 * diagonal herdam UV/material do corner de origem no mesmo vértice.
 * Buffers tocados são copiados e crescidos; buffers intocados são compartilhados
 * com a malha de entrada, que nunca é mutada. Custo O(tamanho da malha).
 *
 * shortcut: copy-on-edit integral; trocar por patch in-place quando um operador
 * precisar editar malhas grandes repetidamente (ADR-002).
 * Limite: contenção da diagonal em faces côncavas NÃO é verificada; o chamador
 * precisa passar uma diagonal que esteja dentro do polígono.
 */
export function splitFaceBetweenCorners(
  mesh: EditableMesh,
  faceSlot: number,
  cornerIndexA: number,
  cornerIndexB: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<SplitFaceResult> {
  if (!Number.isInteger(faceSlot) || faceSlot < 0 || faceSlot >= mesh.faceIds.length) {
    return editableMeshFailure("INVALID_INPUT", "faceSlot", `Face slot ${faceSlot} out of range.`);
  }
  const loop = faceHalfEdgeLoop(mesh, faceSlot);
  const invalidCorners = validateSplitCorners(cornerIndexA, cornerIndexB, loop.length);
  if (invalidCorners) {
    return invalidCorners;
  }

  const first = Math.min(cornerIndexA, cornerIndexB);
  const second = Math.max(cornerIndexA, cornerIndexB);
  const halfEdgeAtFirst = numberAt(loop, first);
  const halfEdgeAtSecond = numberAt(loop, second);
  const halfEdgeBeforeFirst = numberAt(loop, (first + loop.length - 1) % loop.length);
  const halfEdgeBeforeSecond = numberAt(loop, (second + loop.length - 1) % loop.length);
  const diagonalA = mesh.halfEdgeIds.length;
  const diagonalB = diagonalA + 1;
  const newFaceSlot = mesh.faceIds.length;
  const newEdgeSlot = mesh.edgeIds.length;

  const grown = growEditedBuffers(mesh);
  wireDiagonalLoop(grown, {
    halfEdgeAtFirst,
    halfEdgeAtSecond,
    halfEdgeBeforeFirst,
    halfEdgeBeforeSecond,
    diagonalA,
    diagonalB,
  });
  for (const [cornerIndex, slot] of loop.entries()) {
    grown.face[slot] = cornerIndex >= first && cornerIndex < second ? faceSlot : newFaceSlot;
  }
  grown.faceHalfEdge[faceSlot] = halfEdgeAtFirst;
  grown.faceHalfEdge[newFaceSlot] = halfEdgeAtSecond;
  placeDiagonal(
    grown,
    mesh,
    diagonalA,
    intAt(mesh.halfEdgeOrigin, halfEdgeAtSecond),
    faceSlot,
    newEdgeSlot,
    halfEdgeAtSecond,
  );
  placeDiagonal(
    grown,
    mesh,
    diagonalB,
    intAt(mesh.halfEdgeOrigin, halfEdgeAtFirst),
    newFaceSlot,
    newEdgeSlot,
    halfEdgeAtFirst,
  );

  const newFaceIdentifier = createIdentifier();
  const diagonalIdentifierA = createIdentifier();
  const diagonalIdentifierB = createIdentifier();
  const newEdgeIdentifier = createIdentifier();
  const oldFaceIdentifier = identifierAt(mesh.faceIds, faceSlot);

  return editableMeshSuccess({
    mesh: {
      ...mesh,
      halfEdgeIds: [...mesh.halfEdgeIds, diagonalIdentifierA, diagonalIdentifierB],
      halfEdgeOrigin: grown.origin,
      halfEdgeTwin: grown.twin,
      halfEdgeNext: grown.next,
      halfEdgePrevious: grown.previous,
      halfEdgeFace: grown.face,
      halfEdgeEdge: grown.edge,
      edgeIds: [...mesh.edgeIds, newEdgeIdentifier],
      faceIds: [...mesh.faceIds, newFaceIdentifier],
      faceHalfEdge: grown.faceHalfEdge,
      cornerUv: grown.cornerUv,
      cornerMaterial: grown.cornerMaterial,
    },
    remap: [
      { oldIdentifier: oldFaceIdentifier, newIdentifiers: [oldFaceIdentifier, newFaceIdentifier] },
    ],
    createdFaceIdentifiers: [newFaceIdentifier],
    createdHalfEdgeIdentifiers: [diagonalIdentifierA, diagonalIdentifierB],
    createdEdgeIdentifiers: [newEdgeIdentifier],
    deletedIdentifiers: [],
  });
}

interface EditedBuffers {
  readonly origin: Int32Array;
  readonly twin: Int32Array;
  readonly next: Int32Array;
  readonly previous: Int32Array;
  readonly face: Int32Array;
  readonly edge: Int32Array;
  readonly faceHalfEdge: Int32Array;
  readonly cornerUv: Float64Array;
  readonly cornerMaterial: Int32Array;
}

function growEditedBuffers(mesh: EditableMesh): EditedBuffers {
  return {
    origin: grownInt32(mesh.halfEdgeOrigin, 2),
    twin: grownInt32(mesh.halfEdgeTwin, 2),
    next: grownInt32(mesh.halfEdgeNext, 2),
    previous: grownInt32(mesh.halfEdgePrevious, 2),
    face: grownInt32(mesh.halfEdgeFace, 2),
    edge: grownInt32(mesh.halfEdgeEdge, 2),
    faceHalfEdge: grownInt32(mesh.faceHalfEdge, 1),
    cornerUv: grownFloat64(mesh.cornerUv, 4),
    cornerMaterial: grownInt32(mesh.cornerMaterial, 2),
  };
}

function grownInt32(source: Int32Array, extraLength: number): Int32Array {
  const grown = new Int32Array(source.length + extraLength);
  grown.set(source);
  return grown;
}

function grownFloat64(source: Float64Array, extraLength: number): Float64Array {
  const grown = new Float64Array(source.length + extraLength);
  grown.set(source);
  return grown;
}

interface DiagonalAnchors {
  readonly halfEdgeAtFirst: number;
  readonly halfEdgeAtSecond: number;
  readonly halfEdgeBeforeFirst: number;
  readonly halfEdgeBeforeSecond: number;
  readonly diagonalA: number;
  readonly diagonalB: number;
}

/**
 * Rewires the two face loops around the new diagonal half-edge pair.
 * Piece A keeps half-edges first..second-1 and closes with diagonalA
 * (second -> first); piece B keeps the rest and closes with diagonalB
 * (first -> second). The half-edges AT the split corners belong to the
 * piece their original destination falls into.
 */
function wireDiagonalLoop(buffers: EditedBuffers, anchors: DiagonalAnchors): void {
  buffers.next[anchors.halfEdgeBeforeSecond] = anchors.diagonalA;
  buffers.previous[anchors.diagonalA] = anchors.halfEdgeBeforeSecond;
  buffers.next[anchors.diagonalA] = anchors.halfEdgeAtFirst;
  buffers.previous[anchors.halfEdgeAtFirst] = anchors.diagonalA;
  buffers.next[anchors.halfEdgeBeforeFirst] = anchors.diagonalB;
  buffers.previous[anchors.diagonalB] = anchors.halfEdgeBeforeFirst;
  buffers.next[anchors.diagonalB] = anchors.halfEdgeAtSecond;
  buffers.previous[anchors.halfEdgeAtSecond] = anchors.diagonalB;
  buffers.twin[anchors.diagonalA] = anchors.diagonalB;
  buffers.twin[anchors.diagonalB] = anchors.diagonalA;
}

/** Fills one diagonal half-edge; attributes inherit from the source corner. */
function placeDiagonal(
  buffers: EditedBuffers,
  mesh: EditableMesh,
  diagonalSlot: number,
  originVertex: number,
  faceSlot: number,
  edgeSlot: number,
  sourceCornerHalfEdge: number,
): void {
  buffers.origin[diagonalSlot] = originVertex;
  buffers.face[diagonalSlot] = faceSlot;
  buffers.edge[diagonalSlot] = edgeSlot;
  buffers.cornerUv[diagonalSlot * 2] = floatAt(mesh.cornerUv, sourceCornerHalfEdge * 2);
  buffers.cornerUv[diagonalSlot * 2 + 1] = floatAt(mesh.cornerUv, sourceCornerHalfEdge * 2 + 1);
  buffers.cornerMaterial[diagonalSlot] = intAt(mesh.cornerMaterial, sourceCornerHalfEdge);
}

function validateSplitCorners(
  cornerIndexA: number,
  cornerIndexB: number,
  cornerCount: number,
): EditableMeshResult<never> | null {
  for (const cornerIndex of [cornerIndexA, cornerIndexB]) {
    if (!Number.isInteger(cornerIndex) || cornerIndex < 0 || cornerIndex >= cornerCount) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "cornerIndex",
        `Corner ${cornerIndex} out of range.`,
      );
    }
  }
  const distance = Math.abs(cornerIndexA - cornerIndexB);
  if (distance === 0 || distance === 1 || distance === cornerCount - 1) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "cornerIndex",
      "Split corners must be distinct and non-adjacent in the face loop.",
    );
  }
  return null;
}
