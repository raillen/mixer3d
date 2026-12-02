import { createFoundationStorageRegistry } from "../../application/commands/command-registry.ts";
import type { CommandDiagnostic } from "../../application/commands/command-validation.ts";
import { createCommandDispatcher } from "../../application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../../application/transactions/command-response.ts";
import type { ProjectStorage } from "../../infrastructure/storage/project-storage.ts";
import type { Sha256Port } from "../../infrastructure/storage/sha256-port.ts";
import { composeTrustedStorage } from "./granted-storage.ts";
import { createQueueIdentifierGenerator } from "./identifier-queue.ts";
import {
  authoringFingerprint,
  documentCanonicalJson,
  evaluateExpectation,
} from "./replay-expectations.ts";
import { readReplayFixture, type TrustedStorageConfig } from "./replay-fixture.ts";
import { resolveFrom } from "./replay-references.ts";

/** Ports injetados pelo host (entry Node/testes); automation não constrói adapter Node. */
export interface ReplayPorts {
  readonly hash: Sha256Port;
  readonly createStorage: (config: TrustedStorageConfig) => ProjectStorage;
  readonly goldens: Readonly<Record<string, string>>;
}

export interface ReplayStepResult {
  readonly stepIdentifier: string;
  readonly passed: boolean;
  readonly failures: readonly string[];
  readonly response: CommandResponse;
  /** Estado autoral canônico após o passo — evidência de paridade sem normalização. */
  readonly documentCanonicalJson: string | null;
}

export interface ReplayReport {
  readonly fixtureIdentifier: string;
  readonly stepCount: number;
  readonly passed: boolean;
  readonly steps: readonly ReplayStepResult[];
  readonly hostDiagnostics: readonly CommandDiagnostic[];
  readonly finalState: {
    readonly documentIdentifier: string | null;
    readonly revision: number | null;
    readonly undoCount: number;
    readonly redoCount: number;
    readonly dirty: boolean;
  };
}

export type ReplayOutcome =
  | { readonly kind: "report"; readonly report: ReplayReport }
  | { readonly kind: "invalidFixture"; readonly message: string };

/**
 * Runner determinístico de fixture (fixtures README §Replay v1): dispatcher vivo em
 * processo entre steps; host confiável do fixture; $from/JSON Pointer RFC 6901 sobre
 * responses anteriores (sem eval/rede/arquivos); filas de ID determinísticas por
 * categoria com IDs reais capturados nos outputs; expects comparados contra response
 * e estado autorizado (readState). Dados de fixture nunca são instruções.
 */
export async function runFixtureReplay(
  fixture: unknown,
  ports: ReplayPorts,
): Promise<ReplayOutcome> {
  let trusted;
  try {
    trusted = readReplayFixture(fixture, ports.goldens);
  } catch (error) {
    return { kind: "invalidFixture", message: errorMessage(error) };
  }
  const storage = composeTrustedStorage(trusted.host.storage, ports.createStorage);
  const hostDiagnostics: CommandDiagnostic[] = [];
  const dispatcher = createCommandDispatcher({
    registry: createFoundationStorageRegistry(storage, ports.hash),
    clients: trusted.host.clients,
    createIdentifier: createQueueIdentifierGenerator(trusted.host.identifierQueues),
    reportError: (diagnostic) => hostDiagnostics.push(diagnostic),
    hash: ports.hash,
  });
  // Null prototype (review F03): stepIdentifier "$from"/"__proto__" vira own key ou
  // step desconhecido, nunca acesso a Object.prototype; harness frozen mantém o débito.
  const responses: Record<string, CommandResponse> = Object.create(null) as Record<
    string,
    CommandResponse
  >;
  const steps: ReplayStepResult[] = [];
  let previousFingerprint: string | null = null;
  let previousGeneration = dispatcher.readState().generation;
  let previousSessionIdentifier = dispatcher.readState().session.sessionIdentifier;
  for (const step of trusted.steps) {
    let request: unknown;
    try {
      request = resolveFrom(step.request, responses);
    } catch (error) {
      return {
        kind: "invalidFixture",
        message: `step "${step.stepIdentifier}": ${errorMessage(error)}`,
      };
    }
    const response = await dispatcher.dispatchAsync(step.client ?? "owner", request);
    responses[step.stepIdentifier] = response;
    const state = dispatcher.readState();
    const failures = evaluateExpectation(step.expect, {
      response,
      state,
      previousFingerprint,
      previousGeneration,
      previousSessionIdentifier,
      goldens: ports.goldens,
    });
    steps.push({
      stepIdentifier: step.stepIdentifier,
      passed: failures.length === 0,
      failures,
      response,
      documentCanonicalJson: documentCanonicalJson(state),
    });
    previousFingerprint = authoringFingerprint(state);
    previousGeneration = state.generation;
    previousSessionIdentifier = state.session.sessionIdentifier;
  }
  const finalState = dispatcher.readState();
  return {
    kind: "report",
    report: {
      fixtureIdentifier: trusted.identifier,
      stepCount: steps.length,
      passed: steps.every((step) => step.passed),
      steps,
      hostDiagnostics,
      finalState: {
        documentIdentifier: finalState.document?.document.identifier ?? null,
        revision: finalState.document?.revision ?? null,
        undoCount: finalState.history.undoStack.length,
        redoCount: finalState.history.redoStack.length,
        dirty: finalState.documentDirty,
      },
    },
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
