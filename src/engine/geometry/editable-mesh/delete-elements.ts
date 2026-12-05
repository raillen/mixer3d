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

export type DeleteElementDomain = "face" | "vertex";

/**
 * Exclui faces ou vértices selecionados (MIX-020), removendo faces incidentes a
 * vértices excluídos e vértices que fiquem órfãos. Preserva identidades dos
 * elementos sobreviventes, nunca reutiliza IDs deletados e rejeita deixar a
 * malha vazia ou gerar bowtie não manifold de borda.
 */
export function deleteEditableMeshElements(
  mesh: EditableMesh,
  domain: DeleteElementDomain,
  elementIdentifiers: readonly string[],
  createIdentifier: CreateIdentifier,
): EditableMeshResult<MeshEditResult> {
  if (elementIdentifiers.length === 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "elementIdentifiers",
      "Selecione ao menos um elemento para excluir.",
    );
  }
  const targetIds = domain === "face" ? mesh.faceIds : mesh.vertexIds;
  const seen = new Set<string>();
  const targetSlots = new Set<number>();
  for (const identifier of elementIdentifiers) {
    if (seen.has(identifier)) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "elementIdentifiers",
        `Elemento "${identifier}" repetido na seleção.`,
      );
    }
    seen.add(identifier);
    const slot = targetIds.indexOf(identifier);
    if (slot === -1) {
      return editableMeshFailure(
        "INVALID_INPUT",
        "elementIdentifiers",
        `Elemento "${identifier}" não existe no domínio "${domain}".`,
      );
    }
    targetSlots.add(slot);
  }

  const soup = extractPreservedSoup(mesh);
  const survivingFaces: PreservedFaceLoop[] = [];
  const deletedIdentifiers: string[] = [];
  const remap: ElementRemapEntry[] = [];

  for (let faceSlot = 0; faceSlot < soup.faces.length; faceSlot += 1) {
    const face = soup.faces[faceSlot];
    if (face === undefined) {
      continue;
    }
    const shouldDelete =
      domain === "face"
        ? targetSlots.has(faceSlot)
        : face.vertexIndices.some((vertexSlot) => targetSlots.has(vertexSlot));
    if (shouldDelete) {
      deletedIdentifiers.push(face.faceIdentifier);
      remap.push({ oldIdentifier: face.faceIdentifier, newIdentifiers: [] });
    } else {
      survivingFaces.push(face);
    }
  }

  if (survivingFaces.length === 0) {
    return editableMeshFailure(
      "INVALID_INPUT",
      "elementIdentifiers",
      "Não é possível excluir todas as faces da malha.",
    );
  }

  const usedVertices = new Set<number>();
  for (const face of survivingFaces) {
    for (const vertexSlot of face.vertexIndices) {
      usedVertices.add(vertexSlot);
    }
  }

  const compactSlotOf = new Map<number, number>();
  const compactPositions: (readonly [number, number, number])[] = [];
  const compactVertexIds: string[] = [];
  for (let vertexSlot = 0; vertexSlot < soup.vertexIds.length; vertexSlot += 1) {
    const vertexId = identifierAt(mesh.vertexIds, vertexSlot);
    if (!usedVertices.has(vertexSlot)) {
      deletedIdentifiers.push(vertexId);
      remap.push({ oldIdentifier: vertexId, newIdentifiers: [] });
      continue;
    }
    const position = soup.positions[vertexSlot];
    if (position === undefined) {
      continue;
    }
    compactSlotOf.set(vertexSlot, compactPositions.length);
    compactPositions.push(position);
    compactVertexIds.push(vertexId);
  }

  const compactFaces: PreservedFaceLoop[] = survivingFaces.map((face) => ({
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
    mesh: assembled.value.mesh,
    remap,
    createdVertexIdentifiers: [],
    createdEdgeIdentifiers: assembled.value.createdEdgeIdentifiers,
    createdFaceIdentifiers: [],
    createdHalfEdgeIdentifiers: assembled.value.createdHalfEdgeIdentifiers,
    deletedIdentifiers,
  });
}
