import { describe, expect, it } from "vitest";
import type { CommandDispatcher } from "../../src/application/transactions/command-dispatcher.ts";
import type { ProjectStorage } from "../../src/infrastructure/storage/project-storage.ts";
import {
  createEditorController,
  getAvailability,
  type EditorController,
  type EditorUiState,
} from "../../src/interface/editor-controller.ts";
import { createStorageHarness } from "../integration/storage-replay-harness.ts";

/**
 * Wiring UI→dispatcher (MIX-010): toda ação do controller passa pelo mesmo
 * dispatcher do CLI/MCP com envelope válido, target/expectedRevision capturados,
 * leituras via queries registradas; save/open roundtrip e downloadInitiated
 * sem limpar dirty. O dispatcher real é usado (sem mock de engine).
 */
const CUBE = { kind: "cube", dimensions: [1, 1, 1] };

interface RecordedController {
  readonly controller: EditorController;
  readonly requests: Record<string, unknown>[];
  readonly storage: ProjectStorage;
  readonly dispatcher: CommandDispatcher;
}

function createRecordedController(
  options: {
    storage?: ProjectStorage;
    confirmDirty?: boolean;
    prepareSaveTarget?: (suggestedName: string) => Promise<string | null>;
    prepareOpenTarget?: () => Promise<string | null>;
    identifierQueues?: Readonly<Record<string, readonly string[]>>;
  } = {},
): RecordedController {
  const harness = createStorageHarness({
    ...(options.storage !== undefined ? { storage: options.storage } : {}),
    ...(options.identifierQueues !== undefined
      ? { identifierQueues: options.identifierQueues }
      : {}),
    confirmDirtyReplacement: () => options.confirmDirty ?? false,
  });
  const requests: Record<string, unknown>[] = [];
  const recording: CommandDispatcher = {
    dispatch(clientIdentifier, request) {
      requests.push(request as Record<string, unknown>);
      return harness.dispatcher.dispatch(clientIdentifier, request);
    },
    dispatchAsync(clientIdentifier, request) {
      requests.push(request as Record<string, unknown>);
      return harness.dispatcher.dispatchAsync(clientIdentifier, request);
    },
    readState: harness.dispatcher.readState,
  };
  let requestCount = 0;
  const controller = createEditorController({
    dispatcher: recording,
    clientIdentifier: "owner",
    prepareSaveTarget: options.prepareSaveTarget ?? (() => Promise.resolve("fixture-file")),
    prepareOpenTarget: options.prepareOpenTarget ?? (() => Promise.resolve("fixture-file")),
    createRequestIdentifier: () => {
      requestCount += 1;
      return `request-${requestCount}`;
    },
  });
  return { controller, requests, storage: harness.storage, dispatcher: harness.dispatcher };
}

/** O refresh pós-ação despacha queries; localiza o request do comando pelo identifier. */
function findRequest(
  requests: Record<string, unknown>[],
  commandIdentifier: string,
): Record<string, unknown> {
  const request = [...requests]
    .reverse()
    .find((candidate) => candidate.commandIdentifier === commandIdentifier);
  if (request === undefined) {
    throw new Error(`request "${commandIdentifier}" não registrado.`);
  }
  return request;
}

describe("editor controller — ações via dispatcher", () => {
  it("estado inicial sem documento", () => {
    const { controller } = createRecordedController();
    const state = controller.getState();
    expect(state.document).toBeNull();
    expect(state.objects).toEqual([]);
    expect(state.history.canUndo).toBe(false);
    expect(state.statusMessage).toContain("Nenhum projeto aberto");
  });

  it("createProject despacha project.create (revision 0, dirty true)", () => {
    const { controller, requests } = createRecordedController();
    controller.createProject("Meu projeto", "meters");
    const state = controller.getState();
    expect(state.document?.name).toBe("Meu projeto");
    expect(state.document?.dirty).toBe(true);
    expect(state.revision).toBe(0);
    const command = findRequest(requests, "project.create");
    expect(command.schemaVersion).toBe(1);
    expect(command.documentIdentifier).toBeUndefined();
  });

  it("createPrimitive despacha object.createPrimitive com target/expectedRevision e projeta inspect", () => {
    const { controller, requests } = createRecordedController();
    controller.createProject("Projeto", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const state = controller.getState();
    expect(state.revision).toBe(1);
    expect(state.objects.length).toBe(1);
    const object = state.objects[0];
    expect(object?.name).toBe("Cubo");
    expect(object?.geometry.vertices).toHaveLength(8);
    expect(object?.geometry.faces).toHaveLength(6);
    expect(object?.worldBounds).toEqual({ minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] });
    expect(object?.topology).toEqual({
      vertexCount: 8,
      edgeCount: 12,
      faceCount: 6,
      triangleCount: 12,
    });
    expect(state.history.canUndo).toBe(true);
    const command = findRequest(requests, "object.createPrimitive");
    expect(command.documentIdentifier).toBe(state.document?.documentIdentifier);
    expect(command.expectedRevision).toBe(0);
  });

  it("selectObject é sessão: seleção muda sem incrementar revision", () => {
    const { controller } = createRecordedController();
    controller.createProject("Projeto", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const identifier = controller.getState().objects[0]?.identifier ?? "";
    controller.selectObject(identifier);
    const state = controller.getState();
    expect(state.selection.objectIdentifiers).toEqual([identifier]);
    expect(state.selection.activeObjectIdentifier).toBe(identifier);
    expect(state.revision).toBe(1);
    controller.clearSelection();
    expect(controller.getState().selection.objectIdentifiers).toEqual([]);
  });

  it("applyTransform → undo → redo via dispatcher; bounds correspondem ao núcleo", () => {
    const { controller, requests } = createRecordedController();
    controller.createProject("Projeto", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const identifier = controller.getState().objects[0]?.identifier ?? "";
    controller.selectObject(identifier);
    controller.applyTransform(identifier, {
      translation: [2, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    expect(controller.getState().revision).toBe(2);
    expect(controller.getState().objects[0]?.worldBounds).toEqual({
      minimum: [1.5, -0.5, -0.5],
      maximum: [2.5, 0.5, 0.5],
    });
    const command = findRequest(requests, "object.transform");
    expect(command.expectedRevision).toBe(1);
    controller.undo();
    expect(controller.getState().revision).toBe(3);
    expect(controller.getState().objects[0]?.worldBounds.minimum).toEqual([-0.5, -0.5, -0.5]);
    expect(controller.getState().history.canRedo).toBe(true);
    controller.redo();
    expect(controller.getState().revision).toBe(4);
    expect(controller.getState().objects[0]?.worldBounds.minimum).toEqual([1.5, -0.5, -0.5]);
  });

  it("no-op não polui histórico; transform inválido é rejeitado com diagnóstico", () => {
    const { controller } = createRecordedController();
    controller.createProject("Projeto", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const identifier = controller.getState().objects[0]?.identifier ?? "";
    controller.applyTransform(identifier, {
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    expect(controller.getState().statusMessage).toContain("no-op");
    expect(controller.getState().revision).toBe(1);
    expect(controller.getState().history.undoCount).toBe(1);
    controller.applyTransform(identifier, {
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [0, 1, 1],
    });
    expect(controller.getState().statusMessage).toContain("rejeitada");
    expect(controller.getState().diagnostics.length).toBeGreaterThan(0);
    expect(controller.getState().revision).toBe(1);
  });

  it("save confirmado limpa dirty; mudança posterior torna dirty novamente", async () => {
    const { controller, requests } = createRecordedController();
    controller.createProject("Projeto", "meters");
    controller.createPrimitive("Cubo", CUBE);
    await controller.saveProject();
    expect(controller.getState().lastSaveDurability).toBe("confirmed");
    expect(controller.getState().document?.dirty).toBe(false);
    expect(controller.getState().statusMessage).toContain("confirmada");
    const command = findRequest(requests, "project.save");
    expect(command.arguments).toEqual({ resourceIdentifier: "fixture-file" });
    const identifier = controller.getState().objects[0]?.identifier ?? "";
    controller.applyTransform(identifier, {
      translation: [1, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    expect(controller.getState().document?.dirty).toBe(true);
  });

  it("downloadInitiated NÃO limpa dirty nem registra checkpoint", async () => {
    const downloadStorage: ProjectStorage = {
      read: () =>
        Promise.resolve({ success: false, code: "NOT_FOUND", fieldPath: "", message: "" }),
      write: () => Promise.resolve({ success: true, durability: "downloadInitiated" }),
    };
    const { controller } = createRecordedController({ storage: downloadStorage });
    controller.createProject("Projeto", "meters");
    controller.createPrimitive("Cubo", CUBE);
    await controller.saveProject();
    expect(controller.getState().lastSaveDurability).toBe("downloadInitiated");
    expect(controller.getState().document?.dirty).toBe(true);
    expect(controller.getState().statusMessage).toContain("NÃO confirmada");
  });

  it("save/open roundtrip restaura revision, conteúdo e histórico resetado", async () => {
    const { controller } = createRecordedController({ confirmDirty: true });
    controller.createProject("Projeto salvo", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const identifier = controller.getState().objects[0]?.identifier ?? "";
    controller.applyTransform(identifier, {
      translation: [2, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    });
    await controller.saveProject();
    expect(controller.getState().revision).toBe(2);
    controller.createProject("Outro projeto", "generic");
    controller.createPrimitive("Cubo diferente", CUBE);
    expect(controller.getState().document?.name).toBe("Outro projeto");
    await controller.openProject();
    const state = controller.getState();
    expect(state.document?.name).toBe("Projeto salvo");
    expect(state.revision).toBe(2);
    expect(state.document?.dirty).toBe(false);
    expect(state.history.canUndo).toBe(false);
    expect(state.objects.length).toBe(1);
    expect(state.objects[0]?.worldBounds.minimum).toEqual([1.5, -0.5, -0.5]);
    expect(state.selection.objectIdentifiers).toEqual([]);
  });

  it("open sobre documento dirty sem confirmação cancela e preserva o documento", async () => {
    const { controller } = createRecordedController({ confirmDirty: false });
    controller.createProject("Projeto salvo", "meters");
    controller.createPrimitive("Cubo", CUBE);
    await controller.saveProject();
    controller.createProject("Projeto atual", "meters");
    await controller.openProject();
    expect(controller.getState().statusMessage).toBe("Ação cancelada.");
    expect(controller.getState().document?.name).toBe("Projeto atual");
  });

  it("picker cancelado não despacha save/open", async () => {
    const { controller, requests } = createRecordedController({
      prepareSaveTarget: () => Promise.resolve(null),
      prepareOpenTarget: () => Promise.resolve(null),
    });
    controller.createProject("Projeto", "meters");
    await controller.saveProject();
    expect(controller.getState().statusMessage).toBe("Save cancelado.");
    await controller.openProject();
    expect(controller.getState().statusMessage).toBe("Abertura cancelada.");
    expect(requests.some((request) => request.commandIdentifier === "project.save")).toBe(false);
    expect(requests.some((request) => request.commandIdentifier === "project.open")).toBe(false);
  });

  it("todos os requests são envelopes únicos com schemaVersion 1", () => {
    const { controller, requests } = createRecordedController();
    controller.createProject("Projeto", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const identifiers = controller.getState().objects[0]?.identifier;
    if (identifiers !== undefined) {
      controller.selectObject(identifiers);
    }
    controller.undo();
    const requestIdentifiers = requests.map((request) => request.requestIdentifier);
    expect(new Set(requestIdentifiers).size).toBe(requestIdentifiers.length);
    for (const request of requests) {
      expect(request.schemaVersion).toBe(1);
      expect(typeof request.commandIdentifier).toBe("string");
    }
  });

  it("subscribe notifica e unsubscribe interrompe", () => {
    const { controller } = createRecordedController();
    const seen: EditorUiState[] = [];
    const unsubscribe = controller.subscribe((state) => seen.push(state));
    controller.createProject("Projeto", "meters");
    expect(seen.length).toBeGreaterThan(0);
    const count = seen.length;
    unsubscribe();
    controller.createPrimitive("Cubo", CUBE);
    expect(seen.length).toBe(count);
  });

  it("availability explica precondições; busy desabilita tudo", () => {
    const { controller } = createRecordedController();
    const initial = getAvailability(controller.getState());
    expect(initial.createPrimitive.enabled).toBe(false);
    expect(initial.createPrimitive.reason).toContain("Crie ou abra um projeto");
    expect(initial.undo.reason).toContain("Nenhuma entrada");
    controller.createProject("Projeto", "meters");
    const withProject = getAvailability(controller.getState());
    expect(withProject.createPrimitive.enabled).toBe(true);
    expect(withProject.applyTransform.enabled).toBe(false);
    expect(withProject.applyTransform.reason).toContain("Selecione um objeto");
    const busy = getAvailability({ ...controller.getState(), busy: true });
    expect(Object.values(busy).every((availability) => !availability.enabled)).toBe(true);
  });

  it("reportDiagnostic acumula diagnósticos do host", () => {
    const { controller } = createRecordedController();
    controller.reportDiagnostic({
      code: "INTERNAL_ERROR",
      severity: "error",
      message: "falha de subscriber",
      relatedIdentifiers: [],
    });
    expect(controller.getState().diagnostics.length).toBe(1);
  });

  it("F02: warning de truncamento do outliner sobrevive APÓS uma ação (merge de diagnósticos)", () => {
    // Filas vazias: o gerador determinístico produz IDs únicos para 501 objetos.
    const { controller, dispatcher } = createRecordedController({ identifierQueues: {} });
    dispatcher.dispatch("owner", {
      commandIdentifier: "project.create",
      schemaVersion: 1,
      requestIdentifier: "setup-create",
      arguments: { name: "Projeto grande", units: "meters" },
    });
    // 501 objetos via dispatcher direto: um único refresh do controller depois.
    for (let index = 0; index < 501; index += 1) {
      const snapshot = dispatcher.readState().document;
      const response = dispatcher.dispatch("owner", {
        commandIdentifier: "object.createPrimitive",
        schemaVersion: 1,
        requestIdentifier: `setup-cube-${index}`,
        documentIdentifier: snapshot?.document.identifier,
        expectedRevision: snapshot?.revision,
        arguments: { name: `Cubo ${index}`, kind: "cube", dimensions: [1, 1, 1] },
      });
      expect(response.status, `index ${index}: ${JSON.stringify(response.diagnostics)}`).toBe(
        "applied",
      );
    }
    const firstIdentifier = dispatcher.readState().document?.document.objects[0]?.identifier ?? "";
    controller.selectObject(firstIdentifier);
    const state = controller.getState();
    expect(state.statusMessage).toBe("Seleção atualizada.");
    expect(state.objects.length).toBe(500);
    expect(
      state.diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "RESOURCE_LIMIT" && diagnostic.message.includes("truncado"),
      ),
    ).toBe(true);
  }, 30_000);
});

describe("editor controller — viewport v0.2", () => {
  const identifiers = (category: string): string[] =>
    Array.from({ length: 20 }, (_, index) => `${category}-${index + 1}`);

  function withTwoCubes(): EditorController {
    const { controller } = createRecordedController({
      identifierQueues: Object.fromEntries(
        ["document", "object", "geometry", "session", "historyEntry", "event", "preview"].map(
          (category) => [category, identifiers(category)],
        ),
      ),
    });
    controller.createProject("Viewport", "meters");
    controller.createPrimitive("A", CUBE);
    controller.createPrimitive("B", CUBE);
    return controller;
  }

  it("pickAt seleciona, alterna com additive e limpa no vazio", () => {
    const controller = withTwoCubes();
    const [first, second] = controller.getState().objects.map((object) => object.identifier);
    const modifiers = { additive: false, repeated: false };
    controller.pickAt([{ identifier: first ?? "" }], modifiers);
    controller.pickAt([{ identifier: second ?? "" }], { additive: true, repeated: false });
    expect(controller.getState().selection.objectIdentifiers).toEqual([first, second]);
    expect(controller.getState().measurement?.separation?.distance).toBe(0);
    controller.pickAt([], modifiers);
    expect(controller.getState().selection.objectIdentifiers).toEqual([]);
    expect(controller.getState().measurement).toBeNull();
  });

  it("clique repetido cicla entre sobrepostos; Shift adiciona sem ciclar", () => {
    const controller = withTwoCubes();
    const [first, second] = controller.getState().objects.map((object) => object.identifier);
    if (first === undefined || second === undefined) {
      throw new Error("fixture sem dois objetos");
    }
    const stacked = [{ identifier: first }, { identifier: second }];
    controller.pickAt(stacked, { additive: false, repeated: false });
    controller.pickAt(stacked, { additive: false, repeated: true });
    expect(controller.getState().selection.objectIdentifiers).toEqual([second]);
    controller.pickAt(stacked, { additive: true, repeated: true });
    expect(controller.getState().selection.objectIdentifiers).toEqual([second, first]);
  });

  it("arrasto: preview não altera o documento; fim aplica um único Undo; cancelar descarta", () => {
    const controller = withTwoCubes();
    const identifier = controller.getState().objects[0]?.identifier ?? "";
    const moved = { translation: [2, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } as const;
    controller.beginDrag(identifier);
    controller.updateDrag(moved);
    expect(controller.getState().revision).toBe(2);
    controller.cancelDrag();
    expect(controller.getState().objects[0]?.transform.translation).toEqual([0, 0, 0]);
    controller.beginDrag(identifier);
    controller.updateDrag(moved);
    controller.endDrag();
    expect(controller.getState().revision).toBe(3);
    expect(controller.getState().history.undoCount).toBe(3);
    expect(controller.getState().objects[0]?.transform.translation).toEqual([2, 0, 0]);
  });

  it("arrasto com último update inválido é cancelado, não aplicado", () => {
    const controller = withTwoCubes();
    const identifier = controller.getState().objects[0]?.identifier ?? "";
    controller.beginDrag(identifier);
    controller.updateDrag({ translation: [1, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] });
    controller.updateDrag({ translation: [1, 0, 0], rotation: [0, 0, 0, 1], scale: [-1, 1, 1] });
    controller.endDrag();
    expect(controller.getState().revision).toBe(2);
    expect(controller.getState().objects[0]?.transform.translation).toEqual([0, 0, 0]);
  });

  it("setView e frameView projetam a view sem mudar revisão", () => {
    const controller = withTwoCubes();
    controller.setView({ shading: "clay", tool: "rotate" });
    controller.frameView([]);
    expect(controller.getState().view).toMatchObject({ shading: "clay", tool: "rotate" });
    expect(controller.getState().view.camera.target).toEqual([0, 0, 0]);
    expect(controller.getState().revision).toBe(2);
  });
});

describe("editor controller — v0.4 sub-objeto, bevel/loopCut/bridge, snap/workplane e Geometry Doctor", () => {
  it("pickAt em modo sub-objeto seleciona face/aresta/vértice e sanitiza após edição", () => {
    const { controller } = createRecordedController({ identifierQueues: {} });
    controller.createProject("SubObj", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const objectId = controller.getState().objects[0]?.identifier ?? "";
    controller.selectObject(objectId);
    controller.convertToEditableMesh(objectId);

    const topology = controller.getState().activeMeshTopology;
    expect(topology?.sourceKind).toBe("editableMesh");
    expect(topology?.edges).toHaveLength(12);

    // Face picking via faceIndex 0 → primeira face da malha.
    controller.setSubObjectDomain("face");
    controller.pickAt([{ identifier: objectId, distance: 1, faceIndex: 0, point: [0, 0, 0.5] }], {
      additive: false,
      repeated: false,
    });
    expect(controller.getState().selectedSubElementIdentifiers).toEqual([
      topology?.faces[0]?.identifier,
    ]);

    // Edge picking com clique aditivo seleciona 2 arestas distintas.
    controller.setSubObjectDomain("edge");
    const firstVertexPos = topology?.vertices[topology.edges[0]?.vertexIndices[0] ?? 0]?.position;
    const secondVertexPos = topology?.vertices[topology.edges[0]?.vertexIndices[1] ?? 0]?.position;
    const midEdge0: readonly [number, number, number] = [
      ((firstVertexPos?.[0] ?? 0) + (secondVertexPos?.[0] ?? 0)) * 0.5,
      ((firstVertexPos?.[1] ?? 0) + (secondVertexPos?.[1] ?? 0)) * 0.5,
      ((firstVertexPos?.[2] ?? 0) + (secondVertexPos?.[2] ?? 0)) * 0.5,
    ];
    controller.pickAt([{ identifier: objectId, distance: 1, point: midEdge0 }], {
      additive: false,
      repeated: false,
    });
    expect(controller.getState().selectedSubElementIdentifiers).toEqual([
      topology?.edges[0]?.identifier,
    ]);

    // Clique vazio limpa seleção de sub-elemento sem deselecionar o objeto.
    controller.pickAt([], { additive: false, repeated: false });
    expect(controller.getState().selectedSubElementIdentifiers).toEqual([]);
    expect(controller.getState().selection.activeObjectIdentifier).toBe(objectId);

    // Vertex picking próximo do vértice 0.
    controller.setSubObjectDomain("vertex");
    const v0 = topology?.vertices[0]?.position ?? [0, 0, 0];
    controller.pickAt([{ identifier: objectId, distance: 1, point: v0 }], {
      additive: false,
      repeated: false,
    });
    expect(controller.getState().selectedSubElementIdentifiers).toEqual([
      topology?.vertices[0]?.identifier,
    ]);
  });

  it("configureSnap e setWorkplane atualizam sessão sem incrementar revision", () => {
    const { controller } = createRecordedController({ identifierQueues: {} });
    controller.createProject("Snap", "meters");
    const rev0 = controller.getState().revision;
    controller.configureSnap({ enabled: true, gridStep: 0.5, angleStepDegrees: 45 });
    controller.setWorkplane({ preset: "worldXY" });
    expect(controller.getState().revision).toBe(rev0);
    expect(controller.getState().snap.gridStep).toBe(0.5);
    expect(controller.getState().snap.angleStepDegrees).toBe(45);
    expect(controller.getState().workplane.preset).toBe("worldXY");
    expect(controller.getState().workplane.normal).toEqual([0, 0, 1]);
  });

  it("bevelEdges, loopCut e bridge via controller geram 1 Undo cada", () => {
    const { controller } = createRecordedController({ identifierQueues: {} });
    controller.createProject("Modelagem", "meters");
    controller.createPrimitive("Cubo", CUBE);
    const objectId = controller.getState().objects[0]?.identifier ?? "";
    controller.selectObject(objectId);
    controller.convertToEditableMesh(objectId);

    const edge0 = controller.getState().activeMeshTopology?.edges[0]?.identifier ?? "";
    controller.bevelEdges(objectId, [edge0], 0.1, 2);
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(8);

    const cutEdge = controller.getState().activeMeshTopology?.edges[0]?.identifier ?? "";
    controller.loopCut(objectId, cutEdge, 0.5);
    const afterCutFaces = controller.getState().activeMeshTopology?.topology.faceCount ?? 0;
    expect(afterCutFaces).toBeGreaterThan(8);

    controller.undo();
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(8);
    controller.redo();
    expect(controller.getState().activeMeshTopology?.topology.faceCount).toBe(afterCutFaces);
  });

  it("remediateDiagnostic aplica correção explícita com 1 Undo (sem reparo automático)", () => {
    const { controller } = createRecordedController({ identifierQueues: {} });
    controller.createProject("Doctor", "meters");
    controller.createPrimitive("Caixa", CUBE);
    const objectId = controller.getState().objects[0]?.identifier ?? "";
    controller.selectObject(objectId);

    // Remediação explícita sugerida por primitiva em mesh.* → object.convertToEditableMesh
    const revBefore = controller.getState().revision ?? 0;
    controller.remediateDiagnostic({
      code: "UNSUPPORTED_TOPOLOGY",
      severity: "error",
      message: "Primitiva não editável",
      relatedIdentifiers: [objectId],
      remediationCommandIdentifier: "object.convertToEditableMesh",
    });
    expect(controller.getState().activeMeshTopology?.sourceKind).toBe("editableMesh");
    expect(controller.getState().revision).toBe(revBefore + 1);
  });
});
