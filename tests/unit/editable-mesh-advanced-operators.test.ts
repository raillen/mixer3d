import { describe, expect, it } from "vitest";
import { bevelEditableMeshEdges } from "../../src/engine/geometry/editable-mesh/bevel-edges.ts";
import { bridgeEditableMeshLoops } from "../../src/engine/geometry/editable-mesh/bridge-loops.ts";
import { buildEditableMesh } from "../../src/engine/geometry/editable-mesh/build-editable-mesh.ts";
import { deleteEditableMeshElements } from "../../src/engine/geometry/editable-mesh/delete-elements.ts";
import { diagnoseEditableMesh } from "../../src/engine/geometry/editable-mesh/diagnose-editable-mesh.ts";
import type {
  EditableMesh,
  PolygonSoup,
} from "../../src/engine/geometry/editable-mesh/editable-mesh.ts";
import { evaluateEditableMesh } from "../../src/engine/geometry/editable-mesh/evaluate-editable-mesh.ts";
import { loopCutEditableMesh } from "../../src/engine/geometry/editable-mesh/loop-cut.ts";
import {
  boundaryLoops,
  validateEditableMesh,
} from "../../src/engine/geometry/editable-mesh/navigate-editable-mesh.ts";
import { serializeEditableMesh } from "../../src/engine/geometry/editable-mesh/serialize-editable-mesh.ts";

function makeIdentifierFactory(prefix = "adv"): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}-${next}`;
  };
}

function idAt(ids: readonly string[], slot: number): string {
  const identifier = ids[slot];
  if (identifier === undefined) {
    throw new Error(`Missing identifier at slot ${slot}`);
  }
  return identifier;
}

function buildCubeMesh(offsetX = 0): { mesh: EditableMesh; nextId: () => string } {
  const nextId = makeIdentifierFactory(`cube${offsetX}`);
  const soup: PolygonSoup = {
    positions: [
      [-0.5 + offsetX, -0.5, -0.5],
      [0.5 + offsetX, -0.5, -0.5],
      [0.5 + offsetX, 0.5, -0.5],
      [-0.5 + offsetX, 0.5, -0.5],
      [-0.5 + offsetX, -0.5, 0.5],
      [0.5 + offsetX, -0.5, 0.5],
      [0.5 + offsetX, 0.5, 0.5],
      [-0.5 + offsetX, 0.5, 0.5],
    ],
    faces: [
      { vertexIndices: [0, 3, 2, 1] }, // -Z
      { vertexIndices: [4, 5, 6, 7] }, // +Z
      { vertexIndices: [0, 1, 5, 4] }, // -Y
      { vertexIndices: [2, 3, 7, 6] }, // +Y
      { vertexIndices: [0, 4, 7, 3] }, // -X
      { vertexIndices: [1, 2, 6, 5] }, // +X
    ],
  };
  const built = buildEditableMesh(soup, nextId);
  if (!built.success) {
    throw new Error(built.message);
  }
  return { mesh: built.value, nextId };
}

function buildTwoDisconnectedOpenBoxes(): {
  mesh: EditableMesh;
  firstLoopEdges: readonly string[];
  secondLoopEdges: readonly string[];
  nextId: () => string;
} {
  const nextId = makeIdentifierFactory("bridge");
  // Dois cubos abertos nas faces opostas (-X/+X internas): cubo A em [-2, -1], cubo B em [1, 2].
  const soup: PolygonSoup = {
    positions: [
      [-2, -0.5, -0.5],
      [-1, -0.5, -0.5],
      [-1, 0.5, -0.5],
      [-2, 0.5, -0.5],
      [-2, -0.5, 0.5],
      [-1, -0.5, 0.5],
      [-1, 0.5, 0.5],
      [-2, 0.5, 0.5],
      [1, -0.5, -0.5],
      [2, -0.5, -0.5],
      [2, 0.5, -0.5],
      [1, 0.5, -0.5],
      [1, -0.5, 0.5],
      [2, -0.5, 0.5],
      [2, 0.5, 0.5],
      [1, 0.5, 0.5],
    ],
    faces: [
      // Cubo A sem face +X (x = -1)
      { vertexIndices: [0, 3, 2, 1] },
      { vertexIndices: [4, 5, 6, 7] },
      { vertexIndices: [0, 1, 5, 4] },
      { vertexIndices: [2, 3, 7, 6] },
      { vertexIndices: [0, 4, 7, 3] },
      // Cubo B sem face -X (x = 1)
      { vertexIndices: [8, 11, 10, 9] },
      { vertexIndices: [12, 13, 14, 15] },
      { vertexIndices: [8, 9, 13, 12] },
      { vertexIndices: [10, 11, 15, 14] },
      { vertexIndices: [9, 10, 14, 13] },
    ],
  };
  const built = buildEditableMesh(soup, nextId);
  if (!built.success) {
    throw new Error(built.message);
  }
  const mesh = built.value;
  const loops = boundaryLoops(mesh);
  expect(loops).toHaveLength(2);
  const edgeIdsForLoop = (loop: readonly number[]): string[] =>
    loop.map((h) => idAt(mesh.edgeIds, mesh.halfEdgeEdge[h] ?? 0));
  return {
    mesh,
    firstLoopEdges: edgeIdsForLoop(loops[0] ?? []),
    secondLoopEdges: edgeIdsForLoop(loops[1] ?? []),
    nextId,
  };
}

function buildQuadPlusTriMesh(): {
  mesh: EditableMesh;
  quadEdgeId: string;
  nextId: () => string;
} {
  const nextId = makeIdentifierFactory("mix");
  const soup: PolygonSoup = {
    positions: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
      [2, 0.5, 0],
    ],
    faces: [{ vertexIndices: [0, 1, 2, 3] }, { vertexIndices: [1, 4, 2] }],
  };
  const built = buildEditableMesh(soup, nextId);
  if (!built.success) {
    throw new Error(built.message);
  }
  const mesh = built.value;
  // Aresta inferior do quad (0 -> 1) atravessa para cima até 3 -> 2 e para na borda.
  const quadEdgeIndex = mesh.edgeIds.findIndex((_, slot) => {
    for (let h = 0; h < mesh.halfEdgeIds.length; h += 1) {
      if (mesh.halfEdgeEdge[h] === slot) {
        const u = mesh.halfEdgeOrigin[h];
        const v = mesh.halfEdgeOrigin[mesh.halfEdgeNext[h] ?? 0];
        if ((u === 0 && v === 1) || (u === 1 && v === 0)) {
          return true;
        }
      }
    }
    return false;
  });
  return { mesh, quadEdgeId: idAt(mesh.edgeIds, quadEdgeIndex), nextId };
}

describe("bevelEditableMeshEdges", () => {
  it("aplica bevel em 1 aresta do cubo mantendo malha fechada e avaliável", () => {
    const { mesh, nextId } = buildCubeMesh();
    const before = serializeEditableMesh(mesh);
    const edgeId = idAt(mesh.edgeIds, 0);
    const res = bevelEditableMeshEdges(mesh, [edgeId], 0.2, 1, nextId);
    expect(res.success).toBe(true);
    expect(serializeEditableMesh(mesh)).toBe(before);
    if (!res.success) {
      return;
    }
    expect(validateEditableMesh(res.value.mesh)).toEqual([]);
    expect(boundaryLoops(res.value.mesh)).toEqual([]);
    expect(res.value.mesh.faceIds).toHaveLength(7);
    expect(res.value.mesh.vertexIds).toHaveLength(10);
    const doctor = diagnoseEditableMesh(res.value.mesh, "cube");
    expect(doctor.valid).toBe(true);
    expect(doctor.findings).toEqual([]);
    expect(evaluateEditableMesh(res.value.mesh).success).toBe(true);
  });

  it("aplica bevel em 3 arestas de canto com face triangular de canto e segments = 2", () => {
    const { mesh, nextId } = buildCubeMesh();
    // 3 arestas incidentes no vértice 0
    const incidentEdges = new Set<string>();
    for (let h = 0; h < mesh.halfEdgeIds.length; h += 1) {
      if (mesh.halfEdgeOrigin[h] === 0) {
        incidentEdges.add(idAt(mesh.edgeIds, mesh.halfEdgeEdge[h] ?? 0));
      }
    }
    const edges = [...incidentEdges];
    expect(edges).toHaveLength(3);

    const single = bevelEditableMeshEdges(mesh, edges, 0.2, 1, nextId);
    expect(single.success).toBe(true);
    if (!single.success) {
      return;
    }
    expect(validateEditableMesh(single.value.mesh)).toEqual([]);
    expect(boundaryLoops(single.value.mesh)).toEqual([]);
    // 6 originais + 3 faixas de bevel + 1 canto no vértice 0
    expect(single.value.mesh.faceIds).toHaveLength(10);

    const multi = bevelEditableMeshEdges(mesh, edges, 0.2, 2, nextId);
    expect(multi.success).toBe(true);
    if (!multi.success) {
      return;
    }
    expect(validateEditableMesh(multi.value.mesh)).toEqual([]);
    expect(boundaryLoops(multi.value.mesh)).toEqual([]);
    expect(multi.value.mesh.faceIds).toHaveLength(13);
    const doctor = diagnoseEditableMesh(multi.value.mesh, "cube");
    expect(doctor.valid).toBe(true);
    expect(doctor.findings).toEqual([]);
  });

  it("rejeita largura excessiva sem clamping silencioso e rejeita segments inválido", () => {
    const { mesh, nextId } = buildCubeMesh();
    const edgeId = idAt(mesh.edgeIds, 0);
    const tooWide = bevelEditableMeshEdges(mesh, [edgeId], 2.5, 1, nextId);
    expect(tooWide.success).toBe(false);
    const badSegments = bevelEditableMeshEdges(mesh, [edgeId], 0.2, 6, nextId);
    expect(badSegments.success).toBe(false);
  });
});

describe("loopCutEditableMesh", () => {
  it("corta o anel fechado de 4 quads em um cubo gerando 10 faces e malha fechada", () => {
    const { mesh, nextId } = buildCubeMesh();
    const edgeId = idAt(mesh.edgeIds, 0);
    const cut = loopCutEditableMesh(mesh, edgeId, 0.5, nextId);
    expect(cut.success).toBe(true);
    if (!cut.success) {
      return;
    }
    expect(cut.value.cutQuadCount).toBe(4);
    expect(cut.value.stopReason).toBe("closedLoop");
    expect(validateEditableMesh(cut.value.mesh)).toEqual([]);
    expect(boundaryLoops(cut.value.mesh)).toEqual([]);
    expect(cut.value.mesh.faceIds).toHaveLength(10);
    expect(cut.value.mesh.vertexIds).toHaveLength(12);
    expect(evaluateEditableMesh(cut.value.mesh).success).toBe(true);
  });

  it("para em borda aberta sem T-junction e evita erro topológico ao encontrar triângulo", () => {
    const { mesh, quadEdgeId, nextId } = buildQuadPlusTriMesh();
    // Corta aresta horizontal (0->1) em direção a (3->2): atravessa apenas o quad e para na borda.
    const horizontalCut = loopCutEditableMesh(mesh, quadEdgeId, 0.25, nextId);
    expect(horizontalCut.success).toBe(true);
    if (!horizontalCut.success) {
      return;
    }
    expect(horizontalCut.value.cutQuadCount).toBe(1);
    expect(horizontalCut.value.stopReason).toBe("boundary");
    expect(validateEditableMesh(horizontalCut.value.mesh)).toEqual([]);

    // Encontra a aresta compartilhada entre quad e triângulo (1 -> 2)
    let sharedEdgeId = "";
    for (let h = 0; h < mesh.halfEdgeIds.length; h += 1) {
      const twin = mesh.halfEdgeTwin[h] ?? 0;
      if (mesh.halfEdgeFace[h] !== -1 && mesh.halfEdgeFace[twin] !== -1) {
        sharedEdgeId = idAt(mesh.edgeIds, mesh.halfEdgeEdge[h] ?? 0);
        break;
      }
    }
    const stopOnTri = loopCutEditableMesh(mesh, sharedEdgeId, 0.5, nextId);
    expect(stopOnTri.success).toBe(true);
    if (!stopOnTri.success) {
      return;
    }
    expect(stopOnTri.value.cutQuadCount).toBe(1);
    expect(stopOnTri.value.stopReason).toBe("nonQuadOrPole");
    expect(validateEditableMesh(stopOnTri.value.mesh)).toEqual([]);
  });

  it("rejeita ratio fora de (0, 1)", () => {
    const { mesh, nextId } = buildCubeMesh();
    const resZero = loopCutEditableMesh(mesh, idAt(mesh.edgeIds, 0), 0, nextId);
    const resOne = loopCutEditableMesh(mesh, idAt(mesh.edgeIds, 0), 1, nextId);
    expect(resZero.success).toBe(false);
    expect(resOne.success).toBe(false);
  });
});

describe("bridgeEditableMeshLoops", () => {
  it("conecta dois laços fechados de borda aberta formando túnel fechado sem bordas", () => {
    const { mesh, firstLoopEdges, secondLoopEdges, nextId } = buildTwoDisconnectedOpenBoxes();
    const bridged = bridgeEditableMeshLoops(mesh, firstLoopEdges, secondLoopEdges, 0, nextId);
    expect(bridged.success).toBe(true);
    if (!bridged.success) {
      return;
    }
    expect(validateEditableMesh(bridged.value.mesh)).toEqual([]);
    expect(boundaryLoops(bridged.value.mesh)).toEqual([]);
    expect(bridged.value.createdFaceIdentifiers).toHaveLength(4);
    expect(bridged.value.mesh.faceIds).toHaveLength(14);
    const doctor = diagnoseEditableMesh(bridged.value.mesh, "bridge");
    expect(doctor.valid).toBe(true);
    expect(doctor.findings).toEqual([]);
    expect(evaluateEditableMesh(bridged.value.mesh).success).toBe(true);
  });

  it("suporta twist inteiro e rejeita laços com contagens incompatíveis ou parciais", () => {
    const { mesh, firstLoopEdges, secondLoopEdges, nextId } = buildTwoDisconnectedOpenBoxes();
    const twisted = bridgeEditableMeshLoops(mesh, firstLoopEdges, secondLoopEdges, 1, nextId);
    expect(twisted.success).toBe(true);
    if (twisted.success) {
      expect(validateEditableMesh(twisted.value.mesh)).toEqual([]);
      expect(boundaryLoops(twisted.value.mesh)).toEqual([]);
    }

    const partial = bridgeEditableMeshLoops(
      mesh,
      firstLoopEdges.slice(0, 3),
      secondLoopEdges.slice(0, 3),
      0,
      nextId,
    );
    expect(partial.success).toBe(false);

    // Excluir uma face de um cubo fechado e tentar bridge com laço único falha
    const { mesh: cube, nextId: cubeId } = buildCubeMesh();
    const open = deleteEditableMeshElements(cube, "face", [idAt(cube.faceIds, 0)], cubeId);
    expect(open.success).toBe(true);
    if (open.success) {
      const onlyLoop = (boundaryLoops(open.value.mesh)[0] ?? []).map((h) =>
        idAt(open.value.mesh.edgeIds, open.value.mesh.halfEdgeEdge[h] ?? 0),
      );
      const selfOverlap = bridgeEditableMeshLoops(open.value.mesh, onlyLoop, onlyLoop, 0, cubeId);
      expect(selfOverlap.success).toBe(false);
    }
  });
});
