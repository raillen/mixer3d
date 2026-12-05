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
import { triangulatePolygonFace } from "../triangulate-polygon.ts";
import type { Vector3 } from "../../mathematics/vector3.ts";

export type InsetMode = "region" | "individual";

/**
 * Inset topológico de faces (MIX-020): desloca cantos no plano para dentro da face
 * ou da borda da região selecionada, criando anel de quads e preservando a face
 * interna com ID original no remap old→many. Rejeita offset <= 0, colapso de
 * arestas, inversão de normal ou autointerseção sem mutar.
 */
export function insetEditableMeshFaces(
  mesh: EditableMesh,
  faceIdentifiers: readonly string[],
  offset: number,
  mode: InsetMode,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MeshEditResult> {
  if (faceIdentifiers.length === 0) {
    return editableMeshFailure("INVALID_INPUT", "faceIdentifiers", "Selecione ao menos uma face.");
  }
  if (!Number.isFinite(offset) || offset <= 0) {
    return editableMeshFailure("INVALID_INPUT", "offset", "Offset de inset deve ser finito e > 0.");
  }
  const slots = resolveUniqueFaceSlots(mesh, faceIdentifiers);
  if (!slots.success) {
    return slots;
  }

  return mode === "individual"
    ? insetIndividualFaces(mesh, slots.value, offset, createIdentifier)
    : insetRegionFaces(mesh, slots.value, offset, createIdentifier);
}

function insetIndividualFaces(
  mesh: EditableMesh,
  selectedFaceSlots: readonly number[],
  offset: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MeshEditResult> {
  const soup = extractPreservedSoup(mesh);
  const nextPositions: (readonly [number, number, number])[] = [...soup.positions];
  const nextVertexIds: string[] = [...soup.vertexIds];
  const nextFaces: PreservedFaceLoop[] = [...soup.faces];
  const createdVertexIdentifiers: string[] = [];
  const createdFaceIdentifiers: string[] = [];
  const remap: ElementRemapEntry[] = [];

  for (const faceSlot of selectedFaceSlots) {
    const face = soup.faces[faceSlot];
    if (face === undefined) {
      continue;
    }
    const normal = computeNewellNormal(soup.positions, face.vertexIndices);
    if (normal === null) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "faceIdentifiers",
        `Face "${face.faceIdentifier}" é degenerada para inset.`,
      );
    }

    const innerVertices: number[] = [];
    const cornerCount = face.vertexIndices.length;
    for (let i = 0; i < cornerCount; i += 1) {
      const prevPoint =
        soup.positions[face.vertexIndices[(i + cornerCount - 1) % cornerCount] ?? 0];
      const currPoint = soup.positions[face.vertexIndices[i] ?? 0];
      const nextPoint = soup.positions[face.vertexIndices[(i + 1) % cornerCount] ?? 0];
      if (prevPoint === undefined || currPoint === undefined || nextPoint === undefined) {
        return editableMeshFailure("INVALID_INPUT", "faceIdentifiers", "Vértice ausente no inset.");
      }
      const insetPoint = computeMiterOffsetPoint(prevPoint, currPoint, nextPoint, normal, offset);
      if (!insetPoint.success) {
        return insetPoint;
      }
      const newVertexSlot = nextPositions.length;
      const newVertexId = createIdentifier();
      nextPositions.push(insetPoint.value);
      nextVertexIds.push(newVertexId);
      createdVertexIdentifiers.push(newVertexId);
      innerVertices.push(newVertexSlot);
    }

    const innerCheck = validateInsetLoopGeometry(
      nextPositions,
      innerVertices,
      soup.positions,
      face.vertexIndices,
      normal,
      face.faceIdentifier,
    );
    if (innerCheck !== null) {
      return innerCheck;
    }

    nextFaces[faceSlot] = { ...face, vertexIndices: innerVertices };
    const createdForFace: string[] = [face.faceIdentifier];
    for (let i = 0; i < cornerCount; i += 1) {
      const nextI = (i + 1) % cornerCount;
      const p0 = face.vertexIndices[i] ?? 0;
      const p1 = face.vertexIndices[nextI] ?? 0;
      const q0 = innerVertices[i] ?? 0;
      const q1 = innerVertices[nextI] ?? 0;
      const rimId = createIdentifier();
      createdFaceIdentifiers.push(rimId);
      createdForFace.push(rimId);
      const materialSlot = face.cornerMaterial?.[i] ?? -1;
      nextFaces.push({
        faceIdentifier: rimId,
        vertexIndices: [p0, p1, q1, q0],
        cornerUv: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        cornerMaterial: [materialSlot, materialSlot, materialSlot, materialSlot],
      });
    }
    remap.push({ oldIdentifier: face.faceIdentifier, newIdentifiers: createdForFace });
  }

  const assembled = assembleEditableMeshWithIdentifiers(
    { positions: nextPositions, vertexIds: nextVertexIds, faces: nextFaces },
    mesh,
    createIdentifier,
  );
  if (!assembled.success) {
    return assembled;
  }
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

function insetRegionFaces(
  mesh: EditableMesh,
  selectedFaceSlots: readonly number[],
  offset: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MeshEditResult> {
  const soup = extractPreservedSoup(mesh);
  const selectedSet = new Set<number>(selectedFaceSlots);
  const boundaryEdges = collectBoundaryRing(mesh, selectedFaceSlots, selectedSet);
  if (boundaryEdges.length === 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "faceIdentifiers",
      "Inset em região exige contorno aberto; use modo individual para seleção fechada.",
    );
  }

  const prevByVertex = new Map<number, RegionBoundaryEdge>();
  const nextByVertex = new Map<number, RegionBoundaryEdge>();
  for (const edge of boundaryEdges) {
    if (nextByVertex.has(edge.originVertex) || prevByVertex.has(edge.destinationVertex)) {
      return editableMeshFailure(
        "NON_MANIFOLD_VERTEX",
        "faceIdentifiers",
        "Fronteira da região forma vértice não manifold no inset.",
      );
    }
    nextByVertex.set(edge.originVertex, edge);
    prevByVertex.set(edge.destinationVertex, edge);
  }

  const nextPositions: (readonly [number, number, number])[] = [...soup.positions];
  const nextVertexIds: string[] = [...soup.vertexIds];
  const createdVertexIdentifiers: string[] = [];
  const createdFaceIdentifiers: string[] = [];
  const innerVertexOf = new Map<number, number>();

  for (const [vertexSlot, outEdge] of nextByVertex) {
    const inEdge = prevByVertex.get(vertexSlot);
    if (inEdge === undefined) {
      return editableMeshFailure(
        "NON_MANIFOLD_VERTEX",
        "faceIdentifiers",
        "Laço de contorno aberto não fechado na região de inset.",
      );
    }
    const prevPos = soup.positions[inEdge.originVertex];
    const currPos = soup.positions[vertexSlot];
    const nextPos = soup.positions[outEdge.destinationVertex];
    const vertexNormal = averageSelectedVertexNormal(
      soup.positions,
      soup.faces,
      vertexSlot,
      selectedSet,
    );
    if (
      prevPos === undefined ||
      currPos === undefined ||
      nextPos === undefined ||
      vertexNormal === null
    ) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "faceIdentifiers",
        "Geometria inválida na borda de inset.",
      );
    }
    const insetPos = computeMiterOffsetPoint(prevPos, currPos, nextPos, vertexNormal, offset);
    if (!insetPos.success) {
      return insetPos;
    }
    const newVertexSlot = nextPositions.length;
    const newVertexId = createIdentifier();
    nextPositions.push(insetPos.value);
    nextVertexIds.push(newVertexId);
    createdVertexIdentifiers.push(newVertexId);
    innerVertexOf.set(vertexSlot, newVertexSlot);
  }

  const nextFaces: PreservedFaceLoop[] = soup.faces.map((face, faceSlot) => {
    if (!selectedSet.has(faceSlot)) {
      return face;
    }
    return {
      ...face,
      vertexIndices: face.vertexIndices.map(
        (vertexSlot) => innerVertexOf.get(vertexSlot) ?? vertexSlot,
      ),
    };
  });

  for (const faceSlot of selectedFaceSlots) {
    const oldFace = soup.faces[faceSlot];
    const newFace = nextFaces[faceSlot];
    if (oldFace === undefined || newFace === undefined) {
      continue;
    }
    const normal = computeNewellNormal(soup.positions, oldFace.vertexIndices);
    if (normal === null) {
      return editableMeshFailure("INVALID_INPUT", "faceIdentifiers", "Face degenerada no inset.");
    }
    const check = validateInsetLoopGeometry(
      nextPositions,
      newFace.vertexIndices,
      soup.positions,
      oldFace.vertexIndices,
      normal,
      oldFace.faceIdentifier,
    );
    if (check !== null) {
      return check;
    }
  }

  const rimsBySourceFace = new Map<string, string[]>();
  for (const edge of boundaryEdges) {
    const q0 = innerVertexOf.get(edge.originVertex);
    const q1 = innerVertexOf.get(edge.destinationVertex);
    if (q0 === undefined || q1 === undefined) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "faceIdentifiers",
        "Vértice interno ausente no inset.",
      );
    }
    const rimId = createIdentifier();
    createdFaceIdentifiers.push(rimId);
    const list = rimsBySourceFace.get(edge.sourceFaceId) ?? [];
    list.push(rimId);
    rimsBySourceFace.set(edge.sourceFaceId, list);
    nextFaces.push({
      faceIdentifier: rimId,
      vertexIndices: [edge.originVertex, edge.destinationVertex, q1, q0],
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

  const remap: ElementRemapEntry[] = selectedFaceSlots.map((faceSlot) => {
    const faceId = identifierAt(mesh.faceIds, faceSlot);
    return {
      oldIdentifier: faceId,
      newIdentifiers: [faceId, ...(rimsBySourceFace.get(faceId) ?? [])],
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

interface RegionBoundaryEdge {
  readonly sourceFaceId: string;
  readonly originVertex: number;
  readonly destinationVertex: number;
  readonly cornerMaterial: number;
}

function collectBoundaryRing(
  mesh: EditableMesh,
  selectedFaceSlots: readonly number[],
  selectedSet: ReadonlySet<number>,
): RegionBoundaryEdge[] {
  const edges: RegionBoundaryEdge[] = [];
  for (const faceSlot of selectedFaceSlots) {
    const sourceFaceId = identifierAt(mesh.faceIds, faceSlot);
    for (const halfEdgeSlot of faceHalfEdgeLoop(mesh, faceSlot)) {
      const twin = intAt(mesh.halfEdgeTwin, halfEdgeSlot);
      const twinFace = intAt(mesh.halfEdgeFace, twin);
      if (twinFace === -1 || !selectedSet.has(twinFace)) {
        edges.push({
          sourceFaceId,
          originVertex: intAt(mesh.halfEdgeOrigin, halfEdgeSlot),
          destinationVertex: intAt(mesh.halfEdgeOrigin, intAt(mesh.halfEdgeNext, halfEdgeSlot)),
          cornerMaterial: intAt(mesh.cornerMaterial, halfEdgeSlot),
        });
      }
    }
  }
  return edges;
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
        `Face "${identifier}" repetida.`,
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

function computeMiterOffsetPoint(
  prev: Vector3,
  curr: Vector3,
  next: Vector3,
  normal: Vector3,
  offset: number,
): EditableMeshResult<readonly [number, number, number]> {
  const dPrev = normalizeVector([curr[0] - prev[0], curr[1] - prev[1], curr[2] - prev[2]]);
  const dNext = normalizeVector([next[0] - curr[0], next[1] - curr[1], next[2] - curr[2]]);
  if (dPrev === null || dNext === null) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "offset",
      "Aresta degenerada impede o cálculo de inset.",
    );
  }
  const inPrev = normalizeVector(cross(normal, dPrev));
  const inNext = normalizeVector(cross(normal, dNext));
  if (inPrev === null || inNext === null) {
    return editableMeshFailure("INVALID_INPUT", "offset", "Direção interna degenerada no inset.");
  }
  const denom = 1 + (inPrev[0] * inNext[0] + inPrev[1] * inNext[1] + inPrev[2] * inNext[2]);
  if (denom <= 1e-6) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "offset",
      "Ângulo agudo extremo impede miter no inset.",
    );
  }
  const scale = offset / denom;
  const result: readonly [number, number, number] = [
    curr[0] + scale * (inPrev[0] + inNext[0]),
    curr[1] + scale * (inPrev[1] + inNext[1]),
    curr[2] + scale * (inPrev[2] + inNext[2]),
  ];
  if (!result.every(Number.isFinite)) {
    return editableMeshFailure("INVALID_INPUT", "offset", "Offset excedeu o limite finito.");
  }
  return editableMeshSuccess(result);
}

function validateInsetLoopGeometry(
  newPositions: readonly Vector3[],
  newLoop: readonly number[],
  oldPositions: readonly Vector3[],
  oldLoop: readonly number[],
  expectedNormal: Vector3,
  faceId: string,
): EditableMeshResult<never> | null {
  const count = newLoop.length;
  for (let i = 0; i < count; i += 1) {
    const nextI = (i + 1) % count;
    const pA = oldPositions[oldLoop[i] ?? 0];
    const pB = oldPositions[oldLoop[nextI] ?? 0];
    const qA = newPositions[newLoop[i] ?? 0];
    const qB = newPositions[newLoop[nextI] ?? 0];
    if (pA === undefined || pB === undefined || qA === undefined || qB === undefined) {
      return editableMeshFailure("INVALID_INPUT", "offset", "Vértice ausente após inset.");
    }
    const dot =
      (qB[0] - qA[0]) * (pB[0] - pA[0]) +
      (qB[1] - qA[1]) * (pB[1] - pA[1]) +
      (qB[2] - qA[2]) * (pB[2] - pA[2]);
    if (dot <= 1e-12) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "offset",
        `Offset do inset provoca colapso ou inversão na face "${faceId}".`,
      );
    }
  }
  const newNormal = computeNewellNormal(newPositions, newLoop);
  if (newNormal === null) {
    return editableMeshFailure("INVALID_INPUT", "offset", `Inset colapsou a face "${faceId}".`);
  }
  const normalAlignment =
    newNormal[0] * expectedNormal[0] +
    newNormal[1] * expectedNormal[1] +
    newNormal[2] * expectedNormal[2];
  if (normalAlignment <= 0.5) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "offset",
      `Inset inverteu a orientação da face "${faceId}".`,
    );
  }
  const triangulated = triangulatePolygonFace(newPositions, newLoop, newNormal);
  if (!triangulated.success) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "offset",
      `Inset produziu contorno autointersectante na face "${faceId}".`,
    );
  }
  return null;
}

function averageSelectedVertexNormal(
  positions: readonly Vector3[],
  faces: readonly PreservedFaceLoop[],
  vertexSlot: number,
  selectedSet: ReadonlySet<number>,
): Vector3 | null {
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const faceSlot of selectedSet) {
    const face = faces[faceSlot];
    if (!face?.vertexIndices.includes(vertexSlot)) {
      continue;
    }
    const normal = computeNewellNormal(positions, face.vertexIndices);
    if (normal !== null) {
      sx += normal[0];
      sy += normal[1];
      sz += normal[2];
    }
  }
  return normalizeVector([sx, sy, sz]);
}

function cross(a: Vector3, b: Vector3): Vector3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalizeVector(v: Vector3): Vector3 | null {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 && Number.isFinite(len) ? [v[0] / len, v[1] / len, v[2] / len] : null;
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
  return normalizeVector([x, y, z]);
}
