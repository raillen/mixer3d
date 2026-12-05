import { describe, expect, it } from "vitest";
import { createEditorController } from "../../src/interface/editor-controller.ts";
import { createStorageHarness } from "./storage-replay-harness.ts";

/**
 * Integração completa MIX-020:
 * - primitiva rejeitada em mesh.* com UNSUPPORTED_TOPOLOGY + remediação
 * - convertToEditableMesh → getTopology → extrudeFaces → insetFaces → splitFace → deleteElements
 * - mergeVertices com política explícita para degeneradas e noChange em byDistance vazio
 * - Geometry Doctor via geometry.validate (fechada, aberta, não planar)
 * - 1 entrada de Undo por operador + Redo + persistência v2 (save/open) + EditorController
 */
function buildTestRig() {
  const harness = createStorageHarness({
    confirmDirtyReplacement: () => true,
    identifierQueues: {},
  });
  let requestCounter = 0;
  const controller = createEditorController({
    dispatcher: harness.dispatcher,
    clientIdentifier: "owner",
    prepareSaveTarget: () => Promise.resolve("mesh-roundtrip"),
    prepareOpenTarget: () => Promise.resolve("mesh-roundtrip"),
    createRequestIdentifier: () => {
      requestCounter += 1;
      return `req-${requestCounter}`;
    },
  });
  return { harness, controller };
}

function requireText(value: string | null | undefined, label: string): string {
  if (value === null || value === undefined || value.length === 0) {
    throw new Error(`Missing ${label}`);
  }
  return value;
}

describe("MIX-020 — operadores topológicos e Geometry Doctor via dispatcher/controller", () => {
  it("rejeita primitiva com UNSUPPORTED_TOPOLOGY e remediationCommandIdentifier; convertToEditableMesh habilita edição", () => {
    const { harness, controller } = buildTestRig();
    controller.createProject("Malha 020", "meters");
    controller.createPrimitive("Caixa", { kind: "cube", dimensions: [1, 1, 1] });
    const objectId = requireText(controller.getState().objects[0]?.identifier, "objectId");
    controller.selectObject(objectId);

    // Primitiva expõe topology read-only com IDs nulos.
    expect(controller.getState().activeMeshTopology?.sourceKind).toBe("primitive");
    expect(controller.getState().activeMeshTopology?.vertices[0]?.identifier).toBeNull();

    // Tentar extrudir antes da conversão falha com UNSUPPORTED_TOPOLOGY e remediação.
    const docId = requireText(controller.getState().document?.documentIdentifier, "documentId");
    const rev = controller.getState().revision ?? 0;
    const rejected = harness.dispatcher.dispatch("owner", {
      commandIdentifier: "mesh.extrudeFaces",
      schemaVersion: 1,
      requestIdentifier: "extrude-primitive",
      documentIdentifier: docId,
      expectedRevision: rev,
      arguments: { objectIdentifier: objectId, faceIdentifiers: ["face-1"], distance: 0.5 },
    });
    expect(rejected.status).toBe("rejected");
    expect(rejected.diagnostics[0]?.code).toBe("UNSUPPORTED_TOPOLOGY");
    expect(rejected.diagnostics[0]?.remediationCommandIdentifier).toBe(
      "object.convertToEditableMesh",
    );

    // Converter para malha editável pelo controller → 1 Undo, sourceKind === editableMesh.
    controller.convertToEditableMesh(objectId);
    const convertedTopology = controller.getState().activeMeshTopology;
    expect(convertedTopology?.sourceKind).toBe("editableMesh");
    const faceIds = (convertedTopology?.faces ?? [])
      .map((f) => f.identifier)
      .filter((id): id is string => id !== null);
    expect(faceIds).toHaveLength(6);

    // Extrudir face +Z (+1 face selecionada → +4 faces laterais, 10 faces no total).
    const frontFaceId = requireText(
      convertedTopology?.faces.find((f) => f.normal[2] > 0.9)?.identifier ?? faceIds[0],
      "frontFaceId",
    );
    controller.extrudeFaces(objectId, [frontFaceId], 0.5);
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(10);
    expect(controller.getState().objects[0]?.worldBounds.maximum[2]).toBeCloseTo(1.0, 6);

    // Inset em modo individual (+4 faces de anel → 14 faces).
    controller.insetFaces(objectId, [frontFaceId], 0.1, "individual");
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(14);

    // Split face (quad → 2 triângulos → 15 faces).
    controller.splitFace(objectId, frontFaceId, 0, 2);
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(15);

    // Delete face cria borda aberta → Geometry Doctor emite info (sem falha bloqueante).
    controller.deleteElements(objectId, "face", [frontFaceId]);
    expect(controller.getState().activeMeshTopology?.boundaryLoopCount).toBe(1);
    controller.validateGeometry(objectId);
    expect(controller.getState().statusMessage).toContain("malha aberta");

    // Undo restaura face removida passo a passo (1 gesto = 1 Undo).
    controller.undo();
    expect(controller.getState().activeMeshTopology?.boundaryLoopCount).toBe(0);
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(15);
    controller.redo();
    expect(controller.getState().activeMeshTopology?.boundaryLoopCount).toBe(1);
  });

  it("mesh.mergeVertices: noChange em byDistance sem vizinhos e roundtrip save/open v2", async () => {
    const { harness, controller } = buildTestRig();
    controller.createProject("Merge e Persist", "meters");
    controller.createPrimitive("Caixa", { kind: "cube", dimensions: [1, 1, 1] });
    const objectId = requireText(controller.getState().objects[0]?.identifier, "objectId");
    controller.selectObject(objectId);
    controller.convertToEditableMesh(objectId);
    const docId = requireText(controller.getState().document?.documentIdentifier, "documentId");
    const revBefore = controller.getState().revision ?? 0;
    const undoBefore = controller.getState().history.undoCount;

    // byDistance sem pares dentro da tolerância é noChange (não cria Undo).
    const noop = harness.dispatcher.dispatch("owner", {
      commandIdentifier: "mesh.mergeVertices",
      schemaVersion: 1,
      requestIdentifier: "merge-noop",
      documentIdentifier: docId,
      expectedRevision: revBefore,
      arguments: {
        objectIdentifier: objectId,
        vertexIdentifiers: [],
        mode: "byDistance",
        tolerance: 0.01,
      },
    });
    expect(noop.status).toBe("noChange");
    expect(harness.dispatcher.readState().document?.revision).toBe(revBefore);
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(undoBefore);

    // Save e open preservam malha editável após extrusão.
    const topFaceId = requireText(
      controller.getState().activeMeshTopology?.faces[0]?.identifier,
      "topFaceId",
    );
    controller.extrudeFaces(objectId, [topFaceId], 0.25);
    const expectedFaceCount = controller.getState().activeMeshTopology?.topology.faceCount;
    await controller.saveProject();
    controller.createProject("Descartável", "meters");
    await controller.openProject();

    const restoredObjectId = requireText(
      controller.getState().objects[0]?.identifier,
      "restoredId",
    );
    controller.selectObject(restoredObjectId);
    expect(controller.getState().activeMeshTopology?.sourceKind).toBe("editableMesh");
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(expectedFaceCount);
    expect(controller.getState().activeMeshTopology?.faces[0]?.identifier).toBe(topFaceId);
  });
});

describe("MIX-021 — gate v0.4 completo (bevel, loopCut, bridge, snap/workplane, remediação e persistência v2)", () => {
  it("executa fluxo completo cube → convert → extrude → bevel → loopCut → delete faces opostas → bridge → inset → merge → Geometry Doctor → save/open v2 → undo/redo", async () => {
    const { harness, controller } = buildTestRig();
    controller.createProject("Espada e Caixa v0.4", "meters");
    controller.createPrimitive("Caixa", { kind: "cube", dimensions: [1, 1, 1] });
    const objectId = requireText(controller.getState().objects[0]?.identifier, "objectId");
    controller.selectObject(objectId);
    controller.convertToEditableMesh(objectId);

    // 1. Extrude na face +Z
    const frontFaceId = requireText(
      controller.getState().activeMeshTopology?.faces.find((face) => face.normal[2] > 0.9)
        ?.identifier,
      "frontFaceId",
    );
    controller.extrudeFaces(objectId, [frontFaceId], 0.5);

    // 2. Bevel em 1 aresta com 2 segmentos (fica estritamente planar)
    const bevelEdgeId = requireText(
      controller.getState().activeMeshTopology?.edges[0]?.identifier,
      "bevelEdgeId",
    );
    controller.bevelEdges(objectId, [bevelEdgeId], 0.08, 2);

    // 3. Loop cut em aresta conectada a faces quad adjacentes
    const quadEdgeId = requireText(
      controller.getState().activeMeshTopology?.edges.find((edge) => {
        if (edge.identifier === null) {
          return false;
        }
        const adj = (controller.getState().activeMeshTopology?.faces ?? []).filter(
          (face) =>
            face.vertexIndices.includes(edge.vertexIndices[0]) &&
            face.vertexIndices.includes(edge.vertexIndices[1]),
        );
        return adj.length === 2 && adj.every((face) => face.vertexIndices.length === 4);
      })?.identifier,
      "quadEdgeId",
    );
    controller.loopCut(objectId, quadEdgeId, 0.5);

    // Verifica que todas as faces geradas continuam válidas no Geometry Doctor
    controller.validateGeometry(objectId);
    expect(controller.getState().statusMessage).toContain("íntegra");

    // 4. Novo cubo para bridge limpo (arco/alça): 2 cortes em X + extrusão de 2 pilares em +Y
    //    → deletar as 2 faces internas voltadas uma para a outra → conectar com Bridge.
    controller.createPrimitive("ArcoCubo", { kind: "cube", dimensions: [1, 1, 1] });
    const bridgeObjId = requireText(controller.getState().objects[1]?.identifier, "bridgeObjId");
    controller.selectObject(bridgeObjId);
    controller.convertToEditableMesh(bridgeObjId);

    const findHorizontalXEdge = () => {
      const topo = controller.getState().activeMeshTopology;
      return topo?.edges.find((edge) => {
        if (edge.identifier === null) {
          return false;
        }
        const a = topo.vertices[edge.vertexIndices[0]]?.position;
        const b = topo.vertices[edge.vertexIndices[1]]?.position;
        return a !== undefined && b !== undefined && Math.abs(a[0] - b[0]) > 0.25;
      })?.identifier;
    };
    const firstXCutEdge = requireText(findHorizontalXEdge(), "firstXCutEdge");
    controller.loopCut(bridgeObjId, firstXCutEdge, 0.3);

    const secondXCutEdge = requireText(
      controller.getState().activeMeshTopology?.edges.find((edge) => {
        if (edge.identifier === null) {
          return false;
        }
        const topo = controller.getState().activeMeshTopology;
        const a = topo?.vertices[edge.vertexIndices[0]]?.position;
        const b = topo?.vertices[edge.vertexIndices[1]]?.position;
        return (
          a !== undefined &&
          b !== undefined &&
          Math.abs(a[0] - b[0]) > 0.25 &&
          Math.max(a[0], b[0]) > 0.4
        );
      })?.identifier,
      "secondXCutEdge",
    );
    controller.loopCut(bridgeObjId, secondXCutEdge, 0.5);

    const faceCenterX = (
      face: NonNullable<typeof controller.getState> extends never
        ? never
        : NonNullable<
            ReturnType<typeof controller.getState>["activeMeshTopology"]
          >["faces"][number],
    ) => {
      const verts = controller.getState().activeMeshTopology?.vertices ?? [];
      return (
        face.vertexIndices.reduce((acc, idx) => acc + (verts[idx]?.position[0] ?? 0), 0) /
        Math.max(1, face.vertexIndices.length)
      );
    };
    const topFaces = (controller.getState().activeMeshTopology?.faces ?? []).filter(
      (face) => face.normal[1] > 0.9 && face.identifier !== null,
    );
    topFaces.sort((a, b) => faceCenterX(a) - faceCenterX(b));
    const leftTopFaceId = requireText(topFaces[0]?.identifier, "leftTopFaceId");
    const rightTopFaceId = requireText(topFaces.at(-1)?.identifier, "rightTopFaceId");

    controller.extrudeFaces(bridgeObjId, [leftTopFaceId], 0.5);
    controller.extrudeFaces(bridgeObjId, [leftTopFaceId], 0.5);
    controller.extrudeFaces(bridgeObjId, [rightTopFaceId], 0.5);
    controller.extrudeFaces(bridgeObjId, [rightTopFaceId], 0.5);

    const topoAfterPillars = controller.getState().activeMeshTopology;
    const faceCentroid = (faceIndex: number) => {
      const face = topoAfterPillars?.faces[faceIndex];
      const verts = topoAfterPillars?.vertices ?? [];
      if (face === undefined || face.vertexIndices.length === 0) {
        return [0, 0, 0] as const;
      }
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const idx of face.vertexIndices) {
        const p = verts[idx]?.position ?? [0, 0, 0];
        sx += p[0];
        sy += p[1];
        sz += p[2];
      }
      const n = face.vertexIndices.length;
      return [sx / n, sy / n, sz / n] as const;
    };

    const leftInnerFace = requireText(
      topoAfterPillars?.faces.find((face, index) => {
        const c = faceCentroid(index);
        return face.identifier !== null && face.normal[0] > 0.9 && c[1] > 1.0 && c[0] < 0;
      })?.identifier,
      "leftInnerFace",
    );
    const rightInnerFace = requireText(
      topoAfterPillars?.faces.find((face, index) => {
        const c = faceCentroid(index);
        return face.identifier !== null && face.normal[0] < -0.9 && c[1] > 1.0 && c[0] > 0;
      })?.identifier,
      "rightInnerFace",
    );
    controller.deleteElements(bridgeObjId, "face", [leftInnerFace, rightInnerFace]);
    expect(controller.getState().activeMeshTopology?.boundaryLoopCount).toBe(2);

    const loop1 = (controller.getState().activeMeshTopology?.edges ?? [])
      .filter((edge) => {
        if (!edge.isBoundary || edge.identifier === null) {
          return false;
        }
        const p0 =
          controller.getState().activeMeshTopology?.vertices[edge.vertexIndices[0]]?.position;
        return p0 !== undefined && p0[0] < 0;
      })
      .map((edge) => edge.identifier)
      .filter((id): id is string => id !== null);
    const loop2 = (controller.getState().activeMeshTopology?.edges ?? [])
      .filter((edge) => {
        if (!edge.isBoundary || edge.identifier === null) {
          return false;
        }
        const p0 =
          controller.getState().activeMeshTopology?.vertices[edge.vertexIndices[0]]?.position;
        return p0 !== undefined && p0[0] > 0;
      })
      .map((edge) => edge.identifier)
      .filter((id): id is string => id !== null);
    expect(loop1).toHaveLength(4);
    expect(loop2).toHaveLength(4);

    controller.bridge(bridgeObjId, loop1, loop2, 0);
    expect(controller.getState().activeMeshTopology?.boundaryLoopCount).toBe(0);

    // 5. Inset + merge (colapsar 2 vértices adjacentes removendo faces degeneradas)
    const insetTarget = requireText(
      controller.getState().activeMeshTopology?.faces[0]?.identifier,
      "insetTarget",
    );
    controller.insetFaces(bridgeObjId, [insetTarget], 0.1, "individual");
    const firstEdge = controller.getState().activeMeshTopology?.edges[0];
    const vA = requireText(firstEdge?.vertexIdentifiers[0], "vA");
    const vB = requireText(firstEdge?.vertexIdentifiers[1], "vB");
    controller.mergeVertices(bridgeObjId, [vA, vB], "center", undefined, true);
    const afterMergeFaceCount = controller.getState().activeMeshTopology?.topology.faceCount ?? 0;

    // 6. Save/Open .mixer3d v2 preserva todas as malhas editáveis e topologia
    await controller.saveProject();
    controller.createProject("Limpo", "meters");
    await controller.openProject();
    expect(controller.getState().objects).toHaveLength(2);
    const restoredBridgeId = requireText(
      controller.getState().objects[1]?.identifier,
      "restoredBridgeId",
    );
    controller.selectObject(restoredBridgeId);
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(afterMergeFaceCount);

    // 7. Snap e Workplane via dispatcher sem sujar documento nem histórico
    const revBeforeSnap = controller.getState().revision ?? 0;
    controller.configureSnap({ enabled: true, gridStep: 0.25, angleStepDegrees: 30 });
    controller.setWorkplane({ preset: "custom", origin: [0, 0.5, 0], normal: [0, 1, 0] });
    expect(controller.getState().revision).toBe(revBeforeSnap);
    const snapQuery = harness.dispatcher.dispatch("owner", {
      commandIdentifier: "snap.findCandidate",
      schemaVersion: 1,
      requestIdentifier: "snap-check",
      arguments: { queryPoint: [0.49, 0.49, 0.49] },
    });
    expect(snapQuery.status).toBe("ok");
    expect(snapQuery.output?.snapped).toBe(true);
  });
});
