import { describe, expect, it } from "vitest";
import { createFoundationStorageRegistry } from "../../src/application/commands/command-registry.ts";
import type { JsonObject } from "../../src/application/commands/command-descriptor.ts";
import { createCommandDispatcher } from "../../src/application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";

/** v0.2: primitivas, view e medidas pelo mesmo dispatcher de UI/CLI/MCP. */
const OWNER = [
  "project.create",
  "document.read",
  "document.write",
  "session.control",
  "project.save",
  "project.open",
  "filesystem.readGranted",
  "filesystem.writeGranted",
];

function createHarness(capabilities: readonly string[] = OWNER) {
  let sequence = 0;
  const storage = createMemoryProjectStorage();
  const hash = createNodeSha256();
  const dispatcher = createCommandDispatcher({
    registry: createFoundationStorageRegistry(storage, hash),
    clients: new Map([
      ["owner", OWNER],
      ["client", capabilities],
    ]),
    createIdentifier: (category) => `${category}-${(sequence += 1)}`,
    reportError: (diagnostic) => {
      throw new Error(diagnostic.message);
    },
    hash,
  });
  const target: { documentIdentifier?: string } = {};
  let revision = 0;
  function run(commandIdentifier: string, args: JsonObject, client = "owner"): CommandResponse {
    const request: Record<string, unknown> = {
      commandIdentifier,
      schemaVersion: 1,
      requestIdentifier: `request-${(sequence += 1)}`,
      arguments: args,
    };
    const needsTarget =
      commandIdentifier === "object.createPrimitive" ||
      commandIdentifier === "object.convertToEditableMesh" ||
      commandIdentifier === "history.undo" ||
      commandIdentifier === "history.redo";
    if (needsTarget) {
      request.documentIdentifier = target.documentIdentifier;
      request.expectedRevision = revision;
    }
    const response = dispatcher.dispatch(client, request);
    revision = response.documentRevision ?? revision;
    return response;
  }
  const created = run("project.create", { name: "v0.2", units: "meters" });
  target.documentIdentifier = created.output?.documentIdentifier as string;
  return { run };
}

function createSphere(run: ReturnType<typeof createHarness>["run"], x: number): string {
  const response = run("object.createPrimitive", {
    name: "Esfera",
    kind: "sphere",
    radius: 1,
    segments: 8,
    rings: 4,
    transform: { translation: [x, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  });
  expect(response.status).toBe("applied");
  return response.output?.objectIdentifier as string;
}

describe("v0.2: primitivas", () => {
  it("cria, inspeciona a receita e desfaz", () => {
    const { run } = createHarness();
    const objectIdentifier = createSphere(run, 0);
    const inspected = run("object.inspect", { objectIdentifier });
    const geometry = inspected.output?.geometry as
      { vertices: unknown[]; faces: unknown[] } | undefined;
    expect(geometry?.vertices.length).toBeGreaterThan(0);
    expect(geometry?.faces.length).toBeGreaterThan(0);
    expect(run("history.undo", {}).status).toBe("applied");
    expect(run("object.list", { offset: 0, limit: 10 }).output?.total).toBe(0);
  });

  it("receita inválida é rejeitada pelo schema ou pela semântica, sem objeto", () => {
    const { run } = createHarness();
    for (const args of [
      { name: "a", kind: "sphere", radius: 1 },
      { name: "a", kind: "cube", dimensions: [1, 1, 1], radius: 1 },
      { name: "a", kind: "torus", radius: 1, tubeRadius: 2, segments: 8, tubeSegments: 8 },
    ]) {
      const response = run("object.createPrimitive", args);
      expect(response.status).toBe("rejected");
      expect(response.diagnostics[0]?.code).toBe("INVALID_INPUT");
    }
    expect(run("object.list", { offset: 0, limit: 10 }).output?.total).toBe(0);
  });
});

describe("v0.2: view e medidas", () => {
  it("view.set é parcial, não muda revisão e não entra em Undo", () => {
    const { run } = createHarness();
    const response = run("view.set", { shading: "clay" });
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(0);
    expect(run("view.get", {}).output).toMatchObject({ shading: "clay", tool: "select" });
    expect(run("history.get", {}).output?.undoCount).toBe(0);
  });

  it("view.set rejeita câmera degenerada, vazio e cliente sem session.control", () => {
    const { run } = createHarness(["document.read"]);
    const degenerate = { position: [1, 1, 1], target: [1, 1, 1], projection: "perspective" };
    expect(run("view.set", { camera: degenerate }).status).toBe("rejected");
    expect(run("view.set", {}).status).toBe("rejected");
    expect(run("view.set", { shading: "clay" }, "client").diagnostics[0]?.code).toBe(
      "PERMISSION_DENIED",
    );
  });

  it("view sobrevive a Undo de criação e view.frame centra o alvo no objeto", () => {
    const { run } = createHarness();
    const objectIdentifier = createSphere(run, 5);
    run("view.set", { shading: "wireframe" });
    const framed = run("view.frame", { objectIdentifiers: [objectIdentifier] });
    const camera = framed.output?.camera as { target: number[] };
    expect(camera.target[0]).toBeCloseTo(5);
    run("history.undo", {});
    expect(run("view.get", {}).output?.shading).toBe("wireframe");
    expect(run("view.frame", { objectIdentifiers: [objectIdentifier] }).diagnostics[0]?.code).toBe(
      "NOT_FOUND",
    );
  });

  it("object.measure: tamanhos e distância entre pivôs", () => {
    const { run } = createHarness();
    const first = createSphere(run, 0);
    const second = createSphere(run, 3);
    const measured = run("object.measure", {
      objectIdentifier: first,
      otherObjectIdentifier: second,
    });
    expect(measured.output).toMatchObject({
      quality: "exactForRepresentation",
      localSize: [2, 2, 2],
      separation: { otherObjectIdentifier: second, delta: [3, 0, 0], distance: 3 },
    });
    expect(run("object.measure", { objectIdentifier: "nope" }).diagnostics[0]?.code).toBe(
      "NOT_FOUND",
    );
  });
});

describe("v0.4: malha editável", () => {
  it("converte primitiva em malha, inspeciona, desfaz e refaz", () => {
    const { run } = createHarness();
    const objectIdentifier = createSphere(run, 0);
    const before = run("object.inspect", { objectIdentifier });
    const beforeGeometry = before.output?.geometry;

    const converted = run("object.convertToEditableMesh", { objectIdentifier });
    expect(converted.status).toBe("applied");
    expect(converted.output).toMatchObject({
      objectIdentifier,
    });
    expect(typeof converted.output?.geometryIdentifier).toBe("string");
    expect(converted.output?.vertexCount).toBeGreaterThan(0);
    expect(converted.output?.faceCount).toBeGreaterThan(0);

    const after = run("object.inspect", { objectIdentifier });
    expect(after.output?.geometry).toEqual(beforeGeometry);
    expect(after.output?.topology).toEqual(before.output?.topology);

    expect(run("history.undo", {}).status).toBe("applied");
    const restored = run("object.inspect", { objectIdentifier });
    expect(restored.output?.geometry).toEqual(beforeGeometry);

    expect(run("history.redo", {}).status).toBe("applied");
    const redone = run("object.inspect", { objectIdentifier });
    expect(redone.output?.geometry).toEqual(beforeGeometry);
  });

  it("converter novamente é noChange e não cria nova entrada de Undo", () => {
    const { run } = createHarness();
    const objectIdentifier = createSphere(run, 0);
    expect(run("object.convertToEditableMesh", { objectIdentifier }).status).toBe("applied");
    const convertedRevision = run("project.getSummary", {}).documentRevision;
    const undoCountAfterConvert = run("history.get", {}).output?.undoCount;

    const repeated = run("object.convertToEditableMesh", { objectIdentifier });
    expect(repeated.status).toBe("noChange");
    expect(repeated.output).toMatchObject({ objectIdentifier });
    expect(repeated.output?.vertexCount).toBeUndefined();
    expect(run("project.getSummary", {}).documentRevision).toBe(convertedRevision);
    expect(run("history.get", {}).output?.undoCount).toBe(undoCountAfterConvert);
  });

  it("ID inexistente é rejeitado sem alterar o documento", () => {
    const { run } = createHarness();
    const objectIdentifier = createSphere(run, 0);
    const before = run("project.getSummary", {}).documentRevision;
    expect(run("object.convertToEditableMesh", { objectIdentifier: "object-999" }).status).toBe(
      "rejected",
    );
    expect(run("project.getSummary", {}).documentRevision).toBe(before);
    expect(run("object.inspect", { objectIdentifier }).output?.geometry).toBeDefined();
  });
});
