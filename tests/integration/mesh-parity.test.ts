import { describe, expect, it } from "vitest";
import { createCommandDispatcher } from "../../src/application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { readTrustedHostConfig } from "../../src/automation/cli/replay-fixture.ts";
import { createQueueIdentifierGenerator } from "../../src/automation/cli/identifier-queue.ts";
import { runCli } from "../../src/automation/cli/run-cli.ts";
import { createFoundationStorageRegistry } from "../../src/application/commands/command-registry.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import {
  callEnvelope,
  composeTestMcpServer,
  connectLinkedPair,
  createMcpTestPorts,
  readCommandResponse,
  replayFixture,
} from "./mcp-harness.ts";

/** Gate v0.4 (MIX-020): paridade estrita dispatcher ≡ MCP SDK real ≡ CLI replay em edição topológica. */
const CATEGORIES = [
  "document",
  "object",
  "geometry",
  "session",
  "historyEntry",
  "event",
  "preview",
];
const host = {
  clients: replayFixture.host.clients,
  identifierQueues: Object.fromEntries(
    CATEGORIES.map((category) => [
      category,
      Array.from({ length: 400 }, (_, index) => `${category}-${index + 1}`),
    ]),
  ),
  storage: replayFixture.host.storage,
};

function step(
  identifier: string,
  commandIdentifier: string,
  args: Record<string, unknown>,
  revision?: number,
) {
  return {
    identifier,
    request: {
      commandIdentifier,
      schemaVersion: 1,
      requestIdentifier: identifier,
      arguments: args,
      ...(revision === undefined
        ? {}
        : { documentIdentifier: "document-1", expectedRevision: revision }),
    },
  };
}

// IDs determinísticos da fila de geometria: convertToEditableMesh cria 8 vértices (geometry-2..9),
// 24 half-edges (geometry-10..33), 12 arestas (geometry-34..45), 6 faces (geometry-46..51).
const STEPS = [
  step("create", "project.create", { name: "Paridade MIX-020", units: "meters" }),
  step("cube", "object.createPrimitive", { name: "Cubo", kind: "cube", dimensions: [1, 1, 1] }, 0),
  step("convert", "object.convertToEditableMesh", { objectIdentifier: "object-1" }, 1),
  step("topo", "mesh.getTopology", { objectIdentifier: "object-1" }),
  step(
    "extrude",
    "mesh.extrudeFaces",
    { objectIdentifier: "object-1", faceIdentifiers: ["geometry-47"], distance: 0.5 },
    2,
  ),
  step(
    "inset",
    "mesh.insetFaces",
    {
      objectIdentifier: "object-1",
      faceIdentifiers: ["geometry-47"],
      offset: 0.1,
      mode: "individual",
    },
    3,
  ),
  step(
    "split",
    "mesh.splitFace",
    {
      objectIdentifier: "object-1",
      faceIdentifier: "geometry-47",
      cornerIndexA: 0,
      cornerIndexB: 2,
    },
    4,
  ),
  step(
    "delete",
    "mesh.deleteElements",
    {
      objectIdentifier: "object-1",
      domain: "face",
      elementIdentifiers: ["geometry-47"],
    },
    5,
  ),
  step("doctor", "geometry.validate", { objectIdentifier: "object-1" }),
  step("undo", "history.undo", {}, 6),
];

async function runDirect(): Promise<CommandResponse[]> {
  const trusted = readTrustedHostConfig(host);
  const ports = createMcpTestPorts();
  const dispatcher = createCommandDispatcher({
    registry: createFoundationStorageRegistry(createMemoryProjectStorage(), ports.hash),
    clients: trusted.clients,
    createIdentifier: createQueueIdentifierGenerator(trusted.identifierQueues),
    reportError: (diagnostic) => {
      throw new Error(diagnostic.message);
    },
    hash: ports.hash,
  });
  const responses: CommandResponse[] = [];
  for (const { request } of STEPS) {
    responses.push(await dispatcher.dispatchAsync("owner", request));
  }
  return responses;
}

function isQuery(commandIdentifier: string): boolean {
  return ["mesh.getTopology", "geometry.validate", "snap.get", "snap.findCandidate"].includes(
    commandIdentifier,
  );
}

describe("paridade v0.4 (MIX-020 operadores topológicos e Geometry Doctor)", () => {
  it("MCP (cliente SDK real) devolve exatamente os mesmos outputs/revisions/remaps do dispatcher", async () => {
    const direct = await runDirect();
    expect(direct.map((response) => response.status)).toEqual([
      "applied",
      "applied",
      "applied",
      "ok",
      "applied",
      "applied",
      "applied",
      "applied",
      "ok",
      "applied",
    ]);
    // Step doctor (index 8) vê malha aberta após deleteElements → info boundary loop, valid=true.
    expect(direct[8]?.output).toEqual({ valid: true, checkedObjectCount: 1 });
    expect(direct[8]?.diagnostics[0]?.severity).toBe("info");

    const ports = { ...createMcpTestPorts(), trustedHost: readTrustedHostConfig(host) };
    const client = await connectLinkedPair(composeTestMcpServer(ports, "owner").server);
    for (const [index, { request }] of STEPS.entries()) {
      const tool = isQuery(request.commandIdentifier) ? "mixer_query" : "mixer_execute_command";
      expect(readCommandResponse(await callEnvelope(client, tool, request))).toEqual(direct[index]);
    }
    await client.close();
  });

  it("CLI (commands replay) reproduz revisão e outputs do dispatcher", async () => {
    const direct = await runDirect();
    const fixture = {
      fixtureVersion: 1,
      identifier: "mesh-v04-parity",
      host,
      steps: STEPS.map(({ identifier, request }, index) => ({
        stepIdentifier: identifier,
        request,
        expect: {
          status: direct[index]?.status,
          revision: direct[index]?.documentRevision,
          outputContains: direct[index]?.output,
        },
      })),
    };
    const result = await runCli(
      ["commands", "replay"],
      JSON.stringify(fixture),
      createMcpTestPorts(),
    );
    expect(result.stderr).toBe("");
    expect(result.exitCode).toBe(0);
  });
});

// IDs após convert (geometry-2..51), extrude +Z (geometry-47) e delete(-Z geometry-46, +Z geometry-47)
// serão resolvidos dinamicamente em runDirectV04 e congelados no fixture para MCP ≡ CLI ≡ Dispatcher.
async function buildParityV04Steps() {
  const baseSteps = [
    step("create", "project.create", { name: "Paridade MIX-021", units: "meters" }),
    step(
      "cube",
      "object.createPrimitive",
      { name: "Cubo", kind: "cube", dimensions: [1, 1, 1] },
      0,
    ),
    step("convert", "object.convertToEditableMesh", { objectIdentifier: "object-1" }, 1),
    step("snap-get-0", "snap.get", {}),
    step("snap-cfg", "snap.configure", { enabled: true, gridStep: 0.5, angleStepDegrees: 45 }),
    step("wp-preset", "workplane.set", { preset: "worldXY" }),
    step("wp-custom", "workplane.set", {
      preset: "custom",
      origin: [0, 0.25, 0],
      normal: [0, 1, 0],
    }),
    step("snap-get-1", "snap.get", {}),
    step("snap-find", "snap.findCandidate", { queryPoint: [0.48, 0.48, 0.48] }),
    step(
      "bevel",
      "mesh.bevelEdges",
      {
        objectIdentifier: "object-1",
        edgeIdentifiers: ["geometry-34"],
        width: 0.1,
        segments: 2,
      },
      2,
    ),
    step("undo-bevel", "history.undo", {}, 3),
    step(
      "loopcut",
      "mesh.loopCut",
      {
        objectIdentifier: "object-1",
        edgeIdentifier: "geometry-35",
        ratio: 0.5,
      },
      4,
    ),
    step("undo-loopcut", "history.undo", {}, 5),
    step(
      "extrude",
      "mesh.extrudeFaces",
      {
        objectIdentifier: "object-1",
        faceIdentifiers: ["geometry-47"],
        distance: 1.0,
      },
      6,
    ),
    step(
      "delete-caps",
      "mesh.deleteElements",
      {
        objectIdentifier: "object-1",
        domain: "face",
        elementIdentifiers: ["geometry-46", "geometry-47"],
      },
      7,
    ),
    step("topo-open", "mesh.getTopology", { objectIdentifier: "object-1" }),
  ];

  // Descobre os IDs determinísticos dos dois laços abertos gerados após delete-caps
  // usando uma instância isolada com o mesmo host determinístico.
  const trusted = readTrustedHostConfig(host);
  const ports = createMcpTestPorts();
  const probeDispatcher = createCommandDispatcher({
    registry: createFoundationStorageRegistry(createMemoryProjectStorage(), ports.hash),
    clients: trusted.clients,
    createIdentifier: createQueueIdentifierGenerator(trusted.identifierQueues),
    reportError: (diagnostic) => {
      throw new Error(diagnostic.message);
    },
    hash: ports.hash,
  });
  let openTopoResponse: CommandResponse | undefined;
  for (const { request } of baseSteps) {
    openTopoResponse = await probeDispatcher.dispatchAsync("owner", request);
  }
  const rawEdges = (openTopoResponse?.output?.edges ?? []) as readonly {
    identifier: string | null;
    vertexIndices: readonly [number, number];
    isBoundary: boolean;
  }[];
  const rawVertices = (openTopoResponse?.output?.vertices ?? []) as readonly {
    position: readonly [number, number, number];
  }[];
  const loopNegZ: string[] = [];
  const loopPosZ: string[] = [];
  for (const edge of rawEdges) {
    if (!edge.isBoundary || edge.identifier === null) {
      continue;
    }
    const zPos = rawVertices[edge.vertexIndices[0]]?.position[2] ?? 0;
    if (zPos < 0) {
      loopNegZ.push(edge.identifier);
    } else {
      loopPosZ.push(edge.identifier);
    }
  }

  return [
    ...baseSteps,
    step(
      "bridge",
      "mesh.bridge",
      {
        objectIdentifier: "object-1",
        firstEdgeIdentifiers: loopNegZ,
        secondEdgeIdentifiers: loopPosZ,
        twist: 0,
      },
      8,
    ),
    step("doctor", "geometry.validate", { objectIdentifier: "object-1" }),
    step("undo-bridge", "history.undo", {}, 9),
  ];
}

describe("paridade v0.4 (MIX-021 bevel, loopCut, bridge, snap e workplane)", () => {
  it("dispatcher ≡ MCP SDK real ≡ CLI replay em todos os novos comandos e queries", async () => {
    const stepsV04 = await buildParityV04Steps();
    const trusted = readTrustedHostConfig(host);
    const ports = createMcpTestPorts();
    const dispatcher = createCommandDispatcher({
      registry: createFoundationStorageRegistry(createMemoryProjectStorage(), ports.hash),
      clients: trusted.clients,
      createIdentifier: createQueueIdentifierGenerator(trusted.identifierQueues),
      reportError: (diagnostic) => {
        throw new Error(diagnostic.message);
      },
      hash: ports.hash,
    });
    const direct: CommandResponse[] = [];
    for (const { request } of stepsV04) {
      direct.push(await dispatcher.dispatchAsync("owner", request));
    }

    for (const response of direct) {
      expect(["applied", "ok"]).toContain(response.status);
    }
    // Bridge fecha a malha (boundaryLoopCount = 0 em topo antes vs 0 após bridge)
    const bridgeResponse = direct.at(-3);
    expect(bridgeResponse?.status).toBe("applied");

    // 1. Paridade MCP SDK real
    const mcpPorts = { ...createMcpTestPorts(), trustedHost: readTrustedHostConfig(host) };
    const client = await connectLinkedPair(composeTestMcpServer(mcpPorts, "owner").server);
    for (const [index, { request }] of stepsV04.entries()) {
      const tool = isQuery(request.commandIdentifier) ? "mixer_query" : "mixer_execute_command";
      expect(readCommandResponse(await callEnvelope(client, tool, request))).toEqual(direct[index]);
    }
    await client.close();

    // 2. Paridade CLI replay
    const fixture = {
      fixtureVersion: 1,
      identifier: "mesh-v04-mix021-parity",
      host,
      steps: stepsV04.map(({ identifier, request }, index) => ({
        stepIdentifier: identifier,
        request,
        expect: {
          status: direct[index]?.status,
          revision: direct[index]?.documentRevision,
          outputContains: direct[index]?.output,
        },
      })),
    };
    const cliResult = await runCli(
      ["commands", "replay"],
      JSON.stringify(fixture),
      createMcpTestPorts(),
    );
    expect(cliResult.stderr).toBe("");
    expect(cliResult.exitCode).toBe(0);
  });
});
