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
import { boundaryLoops } from "./navigate-editable-mesh.ts";

/**
 * Bridge entre dois laços fechados de borda aberta (v0.4, MIX-021): valida que
 * ambos os conjuntos formam laços de borda disjuntos de mesmo comprimento, alinha
 * a menor distância entre pares (com `twist` inteiro opcional) e gera a faixa
 * conectada de quads mantendo invariantes half-edge e winding consistente.
 */
export function bridgeEditableMeshLoops(
  mesh: EditableMesh,
  firstEdgeIdentifiers: readonly string[],
  secondEdgeIdentifiers: readonly string[],
  twist: number,
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MeshEditResult> {
  if (!Number.isInteger(twist)) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "twist",
      "Twist do bridge deve ser um número inteiro.",
    );
  }
  const firstSlots = resolveUniqueEdgeSlots(mesh, firstEdgeIdentifiers, "firstEdgeIdentifiers");
  if (!firstSlots.success) {
    return firstSlots;
  }
  const secondSlots = resolveUniqueEdgeSlots(mesh, secondEdgeIdentifiers, "secondEdgeIdentifiers");
  if (!secondSlots.success) {
    return secondSlots;
  }

  const overlap = firstSlots.value.some((slot) => secondSlots.value.includes(slot));
  if (overlap) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "secondEdgeIdentifiers",
      "Os dois laços do bridge devem ser disjuntos.",
    );
  }

  const allBoundaryLoops = boundaryLoops(mesh);
  const firstLoop = matchCompleteBoundaryLoop(
    mesh,
    allBoundaryLoops,
    firstSlots.value,
    "firstEdgeIdentifiers",
  );
  if (!firstLoop.success) {
    return firstLoop;
  }
  const secondLoop = matchCompleteBoundaryLoop(
    mesh,
    allBoundaryLoops,
    secondSlots.value,
    "secondEdgeIdentifiers",
  );
  if (!secondLoop.success) {
    return secondLoop;
  }

  if (firstLoop.value.length !== secondLoop.value.length) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "secondEdgeIdentifiers",
      `Contagens de arestas incompatíveis no bridge: ${firstLoop.value.length} vs ${secondLoop.value.length}.`,
    );
  }

  const count = firstLoop.value.length;
  const loopAVerts = firstLoop.value.map((halfEdge) => intAt(mesh.halfEdgeOrigin, halfEdge));
  // Inverter o segundo laço alinha a direção oposta para fechar o tubo manifold com twins opostos.
  const loopBVerts = [...secondLoop.value]
    .reverse()
    .map((halfEdge) => intAt(mesh.halfEdgeOrigin, intAt(mesh.halfEdgeNext, halfEdge)));

  const soup = extractPreservedSoup(mesh);
  const bestStart = bestAlignmentOffset(soup.positions, loopAVerts, loopBVerts);
  const offset = (((bestStart + twist) % count) + count) % count;

  const createdFaceIdentifiers: string[] = [];
  const nextFaces: PreservedFaceLoop[] = [...soup.faces];
  const remap: ElementRemapEntry[] = [];

  for (let i = 0; i < count; i += 1) {
    const u0 = loopAVerts[i] ?? 0;
    const u1 = loopAVerts[(i + 1) % count] ?? 0;
    const v0 = loopBVerts[(i + offset) % count] ?? 0;
    const v1 = loopBVerts[(i + 1 + offset) % count] ?? 0;

    if (u0 === v0 || u1 === v1 || u0 === v1 || u1 === v0) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "secondEdgeIdentifiers",
        "Os laços selecionados compartilham vértices e não podem ser conectados por bridge.",
      );
    }

    const faceId = createIdentifier();
    createdFaceIdentifiers.push(faceId);
    nextFaces.push({
      faceIdentifier: faceId,
      vertexIndices: [u0, u1, v1, v0],
      cornerUv: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      cornerMaterial: [-1, -1, -1, -1],
    });
    const hA = firstLoop.value[i] ?? 0;
    remap.push({
      oldIdentifier: identifierAt(mesh.edgeIds, intAt(mesh.halfEdgeEdge, hA)),
      newIdentifiers: [faceId],
    });
  }

  const assembled = assembleEditableMeshWithIdentifiers(
    { positions: soup.positions, vertexIds: soup.vertexIds, faces: nextFaces },
    mesh,
    createIdentifier,
  );
  if (!assembled.success) {
    return assembled;
  }

  return editableMeshSuccess({
    mesh: assembled.value.mesh,
    remap,
    createdVertexIdentifiers: [],
    createdEdgeIdentifiers: assembled.value.createdEdgeIdentifiers,
    createdFaceIdentifiers,
    createdHalfEdgeIdentifiers: assembled.value.createdHalfEdgeIdentifiers,
    deletedIdentifiers: collectRemovedIdentifiers(mesh, assembled.value.mesh),
  });
}

function resolveUniqueEdgeSlots(
  mesh: EditableMesh,
  identifiers: readonly string[],
  fieldPath: string,
): EditableMeshResult<readonly number[]> {
  if (identifiers.length < 3) {
    return editableMeshFailure(
      "INVALID_INPUT",
      fieldPath,
      "Bridge exige laços fechados de borda com pelo menos 3 arestas.",
    );
  }
  const seen = new Set<string>();
  const slots: number[] = [];
  for (const id of identifiers) {
    if (seen.has(id)) {
      return editableMeshFailure("INVALID_INPUT", fieldPath, `Aresta "${id}" repetida.`);
    }
    seen.add(id);
    const slot = mesh.edgeIds.indexOf(id);
    if (slot === -1) {
      return editableMeshFailure("INVALID_INPUT", fieldPath, `Aresta "${id}" não existe.`);
    }
    slots.push(slot);
  }
  return editableMeshSuccess(slots);
}

function matchCompleteBoundaryLoop(
  mesh: EditableMesh,
  loops: readonly (readonly number[])[],
  edgeSlots: readonly number[],
  fieldPath: string,
): EditableMeshResult<readonly number[]> {
  const edgeSet = new Set(edgeSlots);
  for (const loop of loops) {
    const loopEdges = new Set(loop.map((h) => intAt(mesh.halfEdgeEdge, h)));
    if (loopEdges.size === edgeSet.size && [...edgeSet].every((e) => loopEdges.has(e))) {
      return editableMeshSuccess(loop);
    }
  }
  return editableMeshFailure(
    "INVALID_INPUT",
    fieldPath,
    "As arestas informadas devem formar exatamente um laço completo e contínuo de borda aberta.",
  );
}

function bestAlignmentOffset(
  positions: readonly (readonly [number, number, number])[],
  loopA: readonly number[],
  loopB: readonly number[],
): number {
  const count = loopA.length;
  let bestOffset = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let offset = 0; offset < count; offset += 1) {
    let score = 0;
    for (let i = 0; i < count; i += 1) {
      const a = positions[loopA[i] ?? 0] ?? [0, 0, 0];
      const b = positions[loopB[(i + offset) % count] ?? 0] ?? [0, 0, 0];
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const dz = a[2] - b[2];
      score += dx * dx + dy * dy + dz * dz;
    }
    if (score < bestScore) {
      bestScore = score;
      bestOffset = offset;
    }
  }
  return bestOffset;
}
