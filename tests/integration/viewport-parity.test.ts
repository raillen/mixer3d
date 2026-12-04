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

/** Gate v0.2: a mesma sequência produz o mesmo resultado em dispatcher, MCP e CLI. */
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
      Array.from({ length: 20 }, (_, index) => `${category}-${index + 1}`),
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

const STEPS = [
  step("create", "project.create", { name: "Paridade v0.2", units: "meters" }),
  step(
    "sphere",
    "object.createPrimitive",
    { name: "Esfera", kind: "sphere", radius: 1, segments: 8, rings: 4 },
    0,
  ),
  step(
    "torus",
    "object.createPrimitive",
    { name: "Toro", kind: "torus", radius: 2, tubeRadius: 0.5, segments: 12, tubeSegments: 6 },
    1,
  ),
  step("inspect", "object.inspect", { objectIdentifier: "object-2" }),
  step("view", "view.set", { shading: "clay", tool: "rotate" }),
  step("frame", "view.frame", { objectIdentifiers: [] }),
  step("getView", "view.get", {}),
  step("measure", "object.measure", {
    objectIdentifier: "object-1",
    otherObjectIdentifier: "object-2",
  }),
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
  return ["object.inspect", "view.get", "object.measure"].includes(commandIdentifier);
}

describe("paridade v0.2 (primitivas, view, medidas)", () => {
  it("MCP (cliente SDK real) devolve as mesmas respostas do dispatcher", async () => {
    const direct = await runDirect();
    expect(direct.map((response) => response.status)).toEqual([
      "applied",
      "applied",
      "applied",
      "ok",
      "applied",
      "applied",
      "ok",
      "ok",
    ]);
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
      identifier: "viewport-v02-parity",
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
