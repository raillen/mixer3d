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
  collectRemovedIdentifiers,
  extractPreservedSoup,
  type PreservedFaceLoop,
} from "./assemble-editable-mesh.ts";
import { identifierAt, intAt } from "./dense-array-access.ts";
import { faceHalfEdgeLoop, halfEdgeDestination } from "./navigate-editable-mesh.ts";

export type LoopCutStopReason = "closedLoop" | "boundary" | "nonQuadOrPole";

export interface LoopCutResult extends MeshEditResult {
  readonly cutQuadCount: number;
  readonly stopReason: LoopCutStopReason;
}

/**
 * Loop cut ao longo de anel/faixa de quads (v0.4, MIX-021): parte da aresta
 * selecionada em `ratio` estritamente em (0, 1), propaga nos dois sentidos
 * através de faces de 4 cantos, para em borda aberta ou face não-quad (inserindo
 * ponto médio na face vizinha para evitar T-junction) e devolve ElementRemap.
 */
export function loopCutEditableMesh(
  mesh: EditableMesh,
  edgeIdentifier: string,
  ratio: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<LoopCutResult> {
  if (!Number.isFinite(ratio) || ratio <= 1e-4 || ratio >= 1 - 1e-4) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "ratio",
      "Proporção do loop cut deve estar estritamente entre 0 e 1.",
    );
  }
  const startEdgeSlot = mesh.edgeIds.indexOf(edgeIdentifier);
  if (startEdgeSlot === -1) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "edgeIdentifier",
      `Aresta "${edgeIdentifier}" não existe.`,
    );
  }
  const initialPair = findEdgeHalfEdges(mesh, startEdgeSlot);
  if (initialPair === null) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "edgeIdentifier",
      `Aresta "${edgeIdentifier}" sem half-edges válidos.`,
    );
  }
  const primaryHalfEdge =
    intAt(mesh.halfEdgeFace, initialPair[0]) !== -1 ? initialPair[0] : initialPair[1];
  const twinHalfEdge = intAt(mesh.halfEdgeTwin, primaryHalfEdge);

  const cutQuads = new Map<number, { readonly hEnter: number; readonly hExit: number }>();
  const edgeSplitT = new Map<number, number>();
  let stopReason: LoopCutStopReason = "closedLoop";

  const recordEdgeSplit = (halfEdgeSlot: number, fractionFromOrigin: number): void => {
    const edgeSlot = intAt(mesh.halfEdgeEdge, halfEdgeSlot);
    if (edgeSplitT.has(edgeSlot)) {
      return;
    }
    const origin = intAt(mesh.halfEdgeOrigin, halfEdgeSlot);
    const dest = halfEdgeDestination(mesh, halfEdgeSlot);
    const tCanonical = origin < dest ? fractionFromOrigin : 1 - fractionFromOrigin;
    edgeSplitT.set(edgeSlot, tCanonical);
  };

  const walkDirection = (entryHalfEdge: number, entryFraction: number): void => {
    let currentH = entryHalfEdge;
    const currentT = entryFraction;
    const maxWalkSteps = mesh.faceIds.length + 1;
    for (let step = 0; step < maxWalkSteps; step += 1) {
      const faceSlot = intAt(mesh.halfEdgeFace, currentH);
      if (faceSlot === -1) {
        stopReason = "boundary";
        break;
      }
      if (cutQuads.has(faceSlot)) {
        break;
      }
      const loop = faceHalfEdgeLoop(mesh, faceSlot);
      if (loop.length !== 4) {
        stopReason = "nonQuadOrPole";
        break;
      }
      const h1 = intAt(mesh.halfEdgeNext, currentH);
      const h2 = intAt(mesh.halfEdgeNext, h1);
      cutQuads.set(faceSlot, { hEnter: currentH, hExit: h2 });
      recordEdgeSplit(currentH, currentT);
      recordEdgeSplit(h2, 1 - currentT);

      const nextH = intAt(mesh.halfEdgeTwin, h2);
      if (nextH === primaryHalfEdge || nextH === twinHalfEdge) {
        break;
      }
      currentH = nextH;
    }
  };

  walkDirection(primaryHalfEdge, ratio);
  walkDirection(twinHalfEdge, 1 - ratio);

  if (cutQuads.size === 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "edgeIdentifier",
      `Aresta "${edgeIdentifier}" não possui faces quadrilaterais adjacentes para loop cut.`,
    );
  }

  const soup = extractPreservedSoup(mesh);
  const nextPositions = [...soup.positions];
  const nextVertexIds = [...soup.vertexIds];
  const createdVertexIds: string[] = [];
  const createdFaceIds: string[] = [];
  const remap: ElementRemapEntry[] = [];

  // Cria 1 vértice novo para cada aresta cortada.
  const splitVertexByEdge = new Map<number, number>();
  for (const [edgeSlot, tCanonical] of edgeSplitT) {
    const pair = findEdgeHalfEdges(mesh, edgeSlot);
    if (pair === null) {
      continue;
    }
    const h = pair[0];
    const u = intAt(mesh.halfEdgeOrigin, h);
    const v = halfEdgeDestination(mesh, h);
    const low = u < v ? u : v;
    const high = u < v ? v : u;
    const pLow = soup.positions[low] ?? [0, 0, 0];
    const pHigh = soup.positions[high] ?? [0, 0, 0];
    const newPos: readonly [number, number, number] = [
      pLow[0] + (pHigh[0] - pLow[0]) * tCanonical,
      pLow[1] + (pHigh[1] - pLow[1]) * tCanonical,
      pLow[2] + (pHigh[2] - pLow[2]) * tCanonical,
    ];
    const newVertexSlot = nextPositions.length;
    const newVertexId = createIdentifier();
    createdVertexIds.push(newVertexId);
    nextPositions.push(newPos);
    nextVertexIds.push(newVertexId);
    splitVertexByEdge.set(edgeSlot, newVertexSlot);
  }

  // Mapeia (faceSlot, cornerHalfEdge) -> índice de corner na face (0..n-1)
  const nextFaces: PreservedFaceLoop[] = [];
  for (let faceSlot = 0; faceSlot < soup.faces.length; faceSlot += 1) {
    const face = soup.faces[faceSlot];
    if (face === undefined) {
      continue;
    }
    const halfEdges = faceHalfEdgeLoop(mesh, faceSlot);
    const cut = cutQuads.get(faceSlot);
    if (cut !== undefined && halfEdges.length === 4) {
      const enterCorner = halfEdges.indexOf(cut.hEnter);
      const exitCorner = (enterCorner + 2) % 4;
      const enterNext = (enterCorner + 1) % 4;
      const exitNext = (enterCorner + 3) % 4;

      const vA = face.vertexIndices[enterCorner] ?? 0;
      const vB = face.vertexIndices[enterNext] ?? 0;
      const vC = face.vertexIndices[exitCorner] ?? 0;
      const vD = face.vertexIndices[exitNext] ?? 0;
      const mid1 = splitVertexByEdge.get(intAt(mesh.halfEdgeEdge, cut.hEnter));
      const mid2 = splitVertexByEdge.get(intAt(mesh.halfEdgeEdge, cut.hExit));
      if (mid1 === undefined || mid2 === undefined) {
        return editableMeshFailure(
          "INVALID_INPUT",
          "edgeIdentifier",
          "Falha ao resolver cortes da face.",
        );
      }
      const uvA = face.cornerUv?.[enterCorner] ?? [0, 0];
      const uvB = face.cornerUv?.[enterNext] ?? [0, 0];
      const uvC = face.cornerUv?.[exitCorner] ?? [0, 0];
      const uvD = face.cornerUv?.[exitNext] ?? [0, 0];
      const uvMid1 = midpointUv(
        uvA,
        uvB,
        edgeSplitT.get(intAt(mesh.halfEdgeEdge, cut.hEnter)) ?? 0.5,
        vA < vB,
      );
      const uvMid2 = midpointUv(
        uvC,
        uvD,
        edgeSplitT.get(intAt(mesh.halfEdgeEdge, cut.hExit)) ?? 0.5,
        vC < vD,
      );
      const matA = face.cornerMaterial?.[enterCorner] ?? -1;
      const matB = face.cornerMaterial?.[enterNext] ?? -1;
      const matC = face.cornerMaterial?.[exitCorner] ?? -1;
      const matD = face.cornerMaterial?.[exitNext] ?? -1;

      const newFaceId = createIdentifier();
      createdFaceIds.push(newFaceId);
      nextFaces.push({
        faceIdentifier: face.faceIdentifier,
        vertexIndices: [vA, mid1, mid2, vD],
        cornerUv: [uvA, uvMid1, uvMid2, uvD],
        cornerMaterial: [matA, matA, matC, matD],
      });
      nextFaces.push({
        faceIdentifier: newFaceId,
        vertexIndices: [mid1, vB, vC, mid2],
        cornerUv: [uvMid1, uvB, uvC, uvMid2],
        cornerMaterial: [matB, matB, matC, matC],
      });
      remap.push({
        oldIdentifier: face.faceIdentifier,
        newIdentifiers: [face.faceIdentifier, newFaceId],
      });
      continue;
    }

    // Face de parada não-quad que compartilha aresta cortada recebe vértice intermediário para evitar T-junction.
    const nextLoop: number[] = [];
    const nextUvs: (readonly [number, number])[] = [];
    const nextMats: number[] = [];
    for (let i = 0; i < halfEdges.length; i += 1) {
      const h = halfEdges[i] ?? 0;
      const v = face.vertexIndices[i] ?? 0;
      const vNext = face.vertexIndices[(i + 1) % halfEdges.length] ?? 0;
      const uv = face.cornerUv?.[i] ?? [0, 0];
      const uvNext = face.cornerUv?.[(i + 1) % halfEdges.length] ?? [0, 0];
      const mat = face.cornerMaterial?.[i] ?? -1;
      nextLoop.push(v);
      nextUvs.push(uv);
      nextMats.push(mat);
      const edgeSlot = intAt(mesh.halfEdgeEdge, h);
      const splitVert = splitVertexByEdge.get(edgeSlot);
      if (splitVert !== undefined) {
        const t = edgeSplitT.get(edgeSlot) ?? 0.5;
        nextLoop.push(splitVert);
        nextUvs.push(midpointUv(uv, uvNext, t, v < vNext));
        nextMats.push(mat);
      }
    }
    nextFaces.push({
      faceIdentifier: face.faceIdentifier,
      vertexIndices: nextLoop,
      cornerUv: nextUvs,
      cornerMaterial: nextMats,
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
  for (const edgeSlot of splitVertexByEdge.keys()) {
    remap.push({
      oldIdentifier: identifierAt(mesh.edgeIds, edgeSlot),
      newIdentifiers: [],
    });
  }
  return editableMeshSuccess({
    mesh: assembled.value.mesh,
    remap,
    createdVertexIdentifiers: createdVertexIds,
    createdEdgeIdentifiers: assembled.value.createdEdgeIdentifiers,
    createdFaceIdentifiers: createdFaceIds,
    createdHalfEdgeIdentifiers: assembled.value.createdHalfEdgeIdentifiers,
    deletedIdentifiers: collectRemovedIdentifiers(mesh, assembled.value.mesh),
    cutQuadCount: cutQuads.size,
    stopReason,
  });
}

function findEdgeHalfEdges(mesh: EditableMesh, edgeSlot: number): readonly [number, number] | null {
  for (let h = 0; h < mesh.halfEdgeIds.length; h += 1) {
    if (intAt(mesh.halfEdgeEdge, h) === edgeSlot) {
      return [h, intAt(mesh.halfEdgeTwin, h)];
    }
  }
  return null;
}

function midpointUv(
  uvA: readonly [number, number],
  uvB: readonly [number, number],
  tCanonical: number,
  forward: boolean,
): readonly [number, number] {
  const t = forward ? tCanonical : 1 - tCanonical;
  return [uvA[0] + (uvB[0] - uvA[0]) * t, uvA[1] + (uvB[1] - uvA[1]) * t];
}
