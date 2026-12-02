import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Readable } from "node:stream";
import { createFoundationCommandRegistry } from "../../src/application/commands/command-registry.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { readReplayFixture, type ReplayStep } from "../../src/automation/cli/replay-fixture.ts";
import {
  authoringFingerprint,
  documentCanonicalJson,
  evaluateExpectation,
} from "../../src/automation/cli/replay-expectations.ts";
import { resolveFrom } from "../../src/automation/cli/replay-references.ts";
import { createMcpServerFromHostConfig } from "../../src/entries/mcp.ts";
import { isRecord } from "../../src/engine/mathematics/value-guards.ts";
import { createStorageHarness } from "./storage-replay-harness.ts";
import {
  callEnvelope,
  connectLinkedPair,
  documentFixture,
  readCommandResponse,
  replayFixture,
  textSummaryOf,
} from "./mcp-harness.ts";

const entryPath = fileURLToPath(new URL("../../src/entries/mcp.ts", import.meta.url));
const goldens = Object.fromEntries(
  documentFixture.validCases.map((testCase) => [testCase.identifier, testCase.canonicalJson]),
);
const steps: readonly ReplayStep[] = readReplayFixture(replayFixture, goldens).steps;
const discoveryRegistry = createFoundationCommandRegistry();

interface DirectRun {
  readonly responses: Record<string, CommandResponse>;
  readonly goldens: Record<string, string | null>;
  readonly finalState: {
    readonly documentIdentifier: string | null;
    readonly revision: number | null;
    readonly undoCount: number;
    readonly redoCount: number;
    readonly dirty: boolean;
  };
  readonly errors: readonly unknown[];
}

/** Lado de referência: dispatcher vivo (harness MIX-007 inalterado), mesmos ports/queues. */
async function runDirectDispatcher(): Promise<DirectRun> {
  const harness = createStorageHarness();
  const responses: Record<string, CommandResponse> = {};
  const canonical: Record<string, string | null> = {};
  for (const step of steps) {
    const request = resolveFrom(step.request, responses);
    responses[step.stepIdentifier] = await harness.dispatcher.dispatchAsync(
      step.client ?? "owner",
      request,
    );
    canonical[step.stepIdentifier] = documentCanonicalJson(harness.dispatcher.readState());
  }
  const state = harness.dispatcher.readState();
  return {
    responses,
    goldens: canonical,
    finalState: {
      documentIdentifier: state.document?.document.identifier ?? null,
      revision: state.document?.revision ?? null,
      undoCount: state.history.undoStack.length,
      redoCount: state.history.redoStack.length,
      dirty: state.documentDirty,
    },
    errors: harness.errors,
  };
}

function toolForCommand(commandIdentifier: string, kind: "command" | "query"): string {
  if (commandIdentifier === "tool.begin") return "mixer_begin_preview";
  if (commandIdentifier === "tool.update") return "mixer_update_preview";
  if (commandIdentifier === "tool.commit") return "mixer_commit_preview";
  if (commandIdentifier === "tool.cancel") return "mixer_cancel_preview";
  return kind === "query" ? "mixer_query" : "mixer_execute_command";
}

function commandIdentifierOf(request: unknown): string {
  if (!isRecord(request) || typeof request.commandIdentifier !== "string") {
    throw new Error("request resolvido sem commandIdentifier.");
  }
  return request.commandIdentifier;
}

interface McpRun {
  readonly responses: Record<string, CommandResponse>;
  readonly goldens: Record<string, string | null>;
  readonly expectationFailures: Record<string, readonly string[]>;
  readonly finalState: DirectRun["finalState"];
  readonly hostDiagnostics: readonly unknown[];
}

/**
 * Paridade F-17 completo (G4): responses INTEIRAS + canonicalJson por passo (readState do
 * dispatcher owner) + estado final + expectations do fixture. Nenhuma normalização autoral;
 * IDs/tempo determinísticos pelas filas do fixture. Tamper-sensitive.
 */
function expectMcpParity(mcp: McpRun, direct: DirectRun): void {
  expect(Object.keys(mcp.responses)).toHaveLength(23);
  for (const step of steps) {
    expect(mcp.responses[step.stepIdentifier], `${step.stepIdentifier} response`).toEqual(
      direct.responses[step.stepIdentifier],
    );
    expect(mcp.goldens[step.stepIdentifier], `${step.stepIdentifier} canonicalJson`).toBe(
      direct.goldens[step.stepIdentifier],
    );
    expect(mcp.expectationFailures[step.stepIdentifier], `${step.stepIdentifier} expect`).toEqual(
      [],
    );
  }
  expect(mcp.finalState).toEqual(direct.finalState);
  expect(mcp.hostDiagnostics).toEqual(direct.errors);
}

/** Replay completo via cliente SDK real sobre linked pair (owner + readOnly identities). */
async function runMcpLinkedPair(): Promise<McpRun> {
  const owner = await createMcpServerFromHostConfig("owner");
  const readOnly = await createMcpServerFromHostConfig("readOnly");
  const ownerClient = await connectLinkedPair(owner.server);
  const readOnlyClient = await connectLinkedPair(readOnly.server);
  try {
    const responses: Record<string, CommandResponse> = {};
    const canonical: Record<string, string | null> = {};
    const expectationFailures: Record<string, readonly string[]> = {};
    let previousFingerprint: string | null = null;
    let previousGeneration = owner.dispatcher.readState().generation;
    let previousSession = owner.dispatcher.readState().session.sessionIdentifier;
    for (const step of steps) {
      const request = resolveFrom(step.request, responses);
      const commandIdentifier = commandIdentifierOf(request);
      const kind = discoveryRegistry.resolve(commandIdentifier)?.descriptor.kind ?? "command";
      const client = step.client === "readOnly" ? readOnlyClient : ownerClient;
      const result = await callEnvelope(client, toolForCommand(commandIdentifier, kind), request);
      const response = readCommandResponse(result);
      responses[step.stepIdentifier] = response;
      // Harness observa readState do dispatcher owner (getSummary NÃO tem digest — G4).
      const state = owner.dispatcher.readState();
      canonical[step.stepIdentifier] = documentCanonicalJson(state);
      expectationFailures[step.stepIdentifier] = evaluateExpectation(step.expect, {
        response,
        state,
        previousFingerprint,
        previousGeneration,
        previousSessionIdentifier: previousSession,
        goldens,
      });
      previousFingerprint = authoringFingerprint(state);
      previousGeneration = state.generation;
      previousSession = state.session.sessionIdentifier;
    }
    const state = owner.dispatcher.readState();
    expect(readOnly.hostDiagnostics).toEqual([]);
    return {
      responses,
      goldens: canonical,
      expectationFailures,
      finalState: {
        documentIdentifier: state.document?.document.identifier ?? null,
        revision: state.document?.revision ?? null,
        undoCount: state.history.undoStack.length,
        redoCount: state.history.redoStack.length,
        dirty: state.documentDirty,
      },
      hostDiagnostics: owner.hostDiagnostics,
    };
  } finally {
    await ownerClient.close();
    await readOnlyClient.close();
  }
}

describe("F-17 completo — cliente SDK real sobre linked pair vs dispatcher direto (23 steps)", () => {
  it("replay in-process equivale em responses/canonicalJson/estado final/expectations", async () => {
    const direct = await runDirectDispatcher();
    const mcp = await runMcpLinkedPair();
    expectMcpParity(mcp, direct);
  }, 30_000);

  it("a comparação detecta diferença autoral (paridade não é normalizada)", async () => {
    const direct = await runDirectDispatcher();
    const mcp = await runMcpLinkedPair();
    const tampered: McpRun = {
      ...mcp,
      goldens: { ...mcp.goldens, cube: `${mcp.goldens.cube ?? ""} ` },
    };
    expect(() => {
      expectMcpParity(tampered, direct);
    }).toThrow();
  }, 30_000);
});

interface StdioSmoke {
  readonly client: Client;
  readonly stderr: () => string;
}

async function spawnStdioClient(clientIdentifier: string): Promise<StdioSmoke> {
  let stderrText = "";
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entryPath, clientIdentifier],
    stderr: "pipe",
  });
  const client = new Client({ name: "mixer3d-smoke-client", version: "0.0.0" });
  await client.connect(transport);
  // SDK devolve um PassThrough (Readable) quando stderr: "pipe"; o tipo base é Stream.
  const stream = transport.stderr as Readable | null;
  if (stream !== null) {
    stream.setEncoding("utf8");
    stream.on("data", (chunk: string) => {
      stderrText += chunk;
    });
  }
  return { client, stderr: () => stderrText };
}

describe("F-17 — smoke stdio subprocess (StdioClientTransport spawnando node src/entries/mcp.ts)", () => {
  it("23 steps com full-response deep-equal vs dispatcher direto; stderr sem erros de host", async () => {
    const direct = await runDirectDispatcher();
    const owner = await spawnStdioClient("owner");
    const readOnly = await spawnStdioClient("readOnly");
    try {
      const responses: Record<string, CommandResponse> = {};
      for (const step of steps) {
        const request = resolveFrom(step.request, responses);
        const commandIdentifier = commandIdentifierOf(request);
        const kind = discoveryRegistry.resolve(commandIdentifier)?.descriptor.kind ?? "command";
        const smoke = step.client === "readOnly" ? readOnly : owner;
        const result = await callEnvelope(
          smoke.client,
          toolForCommand(commandIdentifier, kind),
          request,
        );
        expect(result.structuredContent, step.stepIdentifier).toBeDefined();
        expect(textSummaryOf(result).length, step.stepIdentifier).toBeGreaterThan(0);
        responses[step.stepIdentifier] = readCommandResponse(result);
      }
      expect(Object.keys(responses)).toHaveLength(23);
      for (const step of steps) {
        expect(responses[step.stepIdentifier], `${step.stepIdentifier} response`).toEqual(
          direct.responses[step.stepIdentifier],
        );
      }
      expect(owner.stderr()).toBe("");
      expect(readOnly.stderr()).toBe("");
    } finally {
      await owner.client.close();
      await readOnly.client.close();
    }
  }, 60_000);
});
