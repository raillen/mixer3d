import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import documentFixture from "../../docs/10-contracts/fixtures/document-v1.json";
import { runCli, type CliHostPorts } from "../../src/automation/cli/run-cli.ts";
import { readTrustedHostConfig } from "../../src/automation/cli/replay-fixture.ts";
import type { ReplayReport } from "../../src/automation/cli/replay-runner.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeProjectStorage } from "../../src/infrastructure/storage/node-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import {
  authoringFingerprint,
  goldenOf,
  replayFixture,
  resolveFrom,
} from "./dispatcher-harness.ts";
import { createStorageHarness } from "./storage-replay-harness.ts";

const entryPath = fileURLToPath(new URL("../../src/entries/node.ts", import.meta.url));

interface ReplayStepLike {
  readonly stepIdentifier: string;
  readonly request: unknown;
  readonly client?: string;
}

const steps = replayFixture.steps as readonly ReplayStepLike[];

function createTestPorts(): CliHostPorts {
  return {
    hash: createNodeSha256(),
    createStorage: (config) =>
      config.kind === "memory"
        ? createMemoryProjectStorage()
        : createNodeProjectStorage({
            rootDirectory: config.rootDirectory,
            grants: new Map(Object.entries(config.grants)),
          }),
    trustedHost: readTrustedHostConfig(replayFixture.host),
    goldens: Object.fromEntries(
      documentFixture.validCases.map((testCase) => [testCase.identifier, testCase.canonicalJson]),
    ),
  };
}

interface DirectRun {
  readonly responses: Record<string, CommandResponse>;
  readonly goldens: Record<string, string | null>;
  readonly fingerprints: Record<string, string>;
  readonly finalState: ReplayReport["finalState"];
  readonly errors: readonly unknown[];
}

/** Lado direto: dispatcher vivo com o harness MIX-007 inalterado (mesmos ports/queues). */
async function runDirectDispatcher(): Promise<DirectRun> {
  const harness = createStorageHarness();
  const responses: Record<string, CommandResponse> = {};
  const goldens: Record<string, string | null> = {};
  const fingerprints: Record<string, string> = {};
  for (const step of steps) {
    const request = resolveFrom(step.request, responses);
    const response = await harness.dispatcher.dispatchAsync(step.client ?? "owner", request);
    responses[step.stepIdentifier] = response;
    goldens[step.stepIdentifier] = goldenOf(harness);
    fingerprints[step.stepIdentifier] = authoringFingerprint(harness);
  }
  const state = harness.dispatcher.readState();
  return {
    responses,
    goldens,
    fingerprints,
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

/**
 * Paridade F-17 (parcial): mesmos 23 steps via CLI e via dispatcher direto produzem
 * estado autoral equivalente — responses INTEIRAS (IDs reais, diagnostics, outputs,
 * historyEntryIdentifier), canonicalJson por passo e estado final. Nenhuma diferença
 * autoral é normalizada; IDs/tempo são determinísticos pelas filas do fixture.
 */
function expectParity(report: ReplayReport, direct: DirectRun): void {
  expect(report.stepCount).toBe(23);
  expect(report.passed).toBe(true);
  expect(report.steps.map((step) => step.stepIdentifier)).toEqual(
    steps.map((step) => step.stepIdentifier),
  );
  for (const step of report.steps) {
    expect(step.response, `${step.stepIdentifier} response`).toEqual(
      direct.responses[step.stepIdentifier],
    );
    expect(step.documentCanonicalJson, `${step.stepIdentifier} canonicalJson`).toBe(
      direct.goldens[step.stepIdentifier],
    );
  }
  expect(report.finalState).toEqual(direct.finalState);
  expect(report.hostDiagnostics).toEqual(direct.errors);
}

async function replayViaCliInProcess(): Promise<ReplayReport> {
  const result = await runCli(
    ["commands", "replay"],
    JSON.stringify(replayFixture),
    createTestPorts(),
  );
  expect(result.exitCode).toBe(0);
  return JSON.parse(result.stdout) as ReplayReport;
}

function replayViaCliSubprocess(): ReplayReport {
  const child = spawnSync(process.execPath, [entryPath, "commands", "replay"], {
    input: JSON.stringify(replayFixture),
    encoding: "utf8",
    timeout: 60_000,
  });
  expect(child.stderr).toBe("");
  expect(child.status).toBe(0);
  return JSON.parse(child.stdout) as ReplayReport;
}

describe("F-17 parcial — paridade CLI vs dispatcher direto (23 steps, sem normalização)", () => {
  it("runner CLI in-process equivale ao dispatcher direto em responses/canonicalJson/estado final", async () => {
    const direct = await runDirectDispatcher();
    const report = await replayViaCliInProcess();
    expectParity(report, direct);
    // Fingerprints autorais do lado direto conferem com o canonicalJson+revision do CLI.
    for (const step of report.steps) {
      const fingerprint = JSON.parse(direct.fingerprints[step.stepIdentifier] ?? "null") as {
        digest: string;
        revision: number | null;
      };
      expect(step.documentCanonicalJson ?? "null").toBe(fingerprint.digest);
      // Cliente negado não recebe revision (null); os demais conferem com o estado.
      if (step.response.documentRevision !== null) {
        expect(step.response.documentRevision).toBe(fingerprint.revision);
      }
    }
  });

  it("processo Node real (entry nativo) equivale ao dispatcher direto", async () => {
    const direct = await runDirectDispatcher();
    const report = replayViaCliSubprocess();
    expectParity(report, direct);
  });

  it("determinismo cross-process: dois processos CLI produzem stdout byte-idêntico", () => {
    const first = spawnSync(process.execPath, [entryPath, "commands", "replay"], {
      input: JSON.stringify(replayFixture),
      encoding: "utf8",
      timeout: 60_000,
    });
    const second = spawnSync(process.execPath, [entryPath, "commands", "replay"], {
      input: JSON.stringify(replayFixture),
      encoding: "utf8",
      timeout: 60_000,
    });
    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(first.stdout).toBe(second.stdout);
  });

  it("a comparação detecta diferença autoral (paridade não é normalizada)", async () => {
    const direct = await runDirectDispatcher();
    const report = await replayViaCliInProcess();
    const tampered: ReplayReport = {
      ...report,
      steps: report.steps.map((step, index) =>
        index === 1
          ? { ...step, documentCanonicalJson: `${step.documentCanonicalJson ?? ""} ` }
          : step,
      ),
    };
    expect(() => {
      expectParity(tampered, direct);
    }).toThrow();
  });
});
