import { describe, expect, it } from "vitest";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import {
  authoringFingerprint,
  goldenFixture,
  goldenOf,
  matchesPartial,
  replayFixture,
  resolveFrom,
} from "./dispatcher-harness.ts";
import { createStorageHarness, type StorageHarness } from "./storage-replay-harness.ts";

interface ReplayStep {
  readonly stepIdentifier: string;
  readonly request: unknown;
  readonly client?: string;
  readonly expect: {
    readonly status: string;
    readonly revision?: number;
    readonly code?: string;
    readonly outputContains?: unknown;
    readonly history?: { readonly undoCount: number; readonly redoCount: number };
    readonly documentGolden?: string;
    readonly unchangedSincePrevious?: boolean;
    readonly newDocumentSession?: boolean;
  };
}

const steps = replayFixture.steps as readonly ReplayStep[];

interface FullRun {
  readonly harness: StorageHarness;
  readonly responses: Record<string, CommandResponse>;
  readonly goldens: Record<string, string | null>;
}

/**
 * Replay determinístico COMPLETO (23 steps) da fundação — MIX-007 fase 2. Sem overrides:
 * save/open incluídos, logo validate/summary conferem com o fixture (revision 5, dirty false).
 * Host confiável (capabilities/queues), $from/RFC6901, IDs reais capturados nos outputs.
 * O dispatcher permanece vivo entre steps; save/open usam dispatchAsync (I/O externo).
 */
async function runFull(): Promise<FullRun> {
  const harness = createStorageHarness();
  const responses: Record<string, CommandResponse> = {};
  const goldens: Record<string, string | null> = {};
  let previousFingerprint: string | null = null;
  let previousGeneration = harness.dispatcher.readState().generation;
  let previousSession = harness.dispatcher.readState().session.sessionIdentifier;
  expect(steps).toHaveLength(23);
  for (const step of steps) {
    const request = resolveFrom(step.request, responses);
    const response = await harness.dispatcher.dispatchAsync(step.client ?? "owner", request);
    responses[step.stepIdentifier] = response;
    goldens[step.stepIdentifier] = goldenOf(harness);
    const state = harness.dispatcher.readState();
    expect(response.status, `${step.stepIdentifier} status`).toBe(step.expect.status);
    if (step.expect.revision !== undefined) {
      expect(response.documentRevision, `${step.stepIdentifier} revision`).toBe(
        step.expect.revision,
      );
    }
    if (step.expect.code !== undefined) {
      expect(
        response.diagnostics.some((diagnostic) => diagnostic.code === step.expect.code),
        `${step.stepIdentifier} code ${step.expect.code}`,
      ).toBe(true);
    }
    if (step.expect.outputContains !== undefined) {
      expect(
        matchesPartial(response.output, step.expect.outputContains),
        `${step.stepIdentifier} outputContains`,
      ).toBe(true);
    }
    if (step.expect.history !== undefined) {
      expect(state.history.undoStack.length, `${step.stepIdentifier} undoCount`).toBe(
        step.expect.history.undoCount,
      );
      expect(state.history.redoStack.length, `${step.stepIdentifier} redoCount`).toBe(
        step.expect.history.redoCount,
      );
    }
    if (step.expect.documentGolden !== undefined) {
      expect(goldens[step.stepIdentifier], `${step.stepIdentifier} documentGolden`).toBe(
        goldenFixture(step.expect.documentGolden),
      );
    }
    if (step.expect.unchangedSincePrevious === true) {
      expect(authoringFingerprint(harness), `${step.stepIdentifier} unchangedSincePrevious`).toBe(
        previousFingerprint,
      );
    }
    if (step.expect.newDocumentSession === true) {
      expect(state.generation, `${step.stepIdentifier} generation`).not.toBe(previousGeneration);
      expect(state.previews.size, `${step.stepIdentifier} tokens invalidated`).toBe(0);
      expect(state.history.undoStack, `${step.stepIdentifier} history reset`).toHaveLength(0);
      expect(state.history.redoStack, `${step.stepIdentifier} redo reset`).toHaveLength(0);
      expect(state.session.sessionIdentifier, `${step.stepIdentifier} new session`).not.toBe(
        previousSession,
      );
    }
    previousFingerprint = authoringFingerprint(harness);
    previousGeneration = state.generation;
    previousSession = state.session.sessionIdentifier;
  }
  return { harness, responses, goldens };
}

describe("foundation-replay completo (MIX-007, 23 steps, sem overrides)", () => {
  it("executa create→…→preview×7→validate→save→open→summary com os expects do fixture", async () => {
    const { responses } = await runFull();
    expect(responses.create?.status).toBe("applied");
    expect(responses.save?.status).toBe("applied");
    expect(responses.open?.status).toBe("applied");
    expect(responses.summary?.status).toBe("ok");
    expect(responses.summary?.output).toEqual({
      documentIdentifier: responses.create?.output?.documentIdentifier,
      name: "Foundation cube",
      units: "meters",
      objectCount: 1,
      geometryCount: 1,
      dirty: false,
    });
  });

  it("F-13: digest igual no save/open, revision salva (5), nova session + history reset no open", async () => {
    const { harness, responses, goldens } = await runFull();
    const saveDigest = responses.save?.output?.contentDigest;
    expect(typeof saveDigest).toBe("string");
    expect(responses.save?.output?.savedRevision).toBe(5);
    expect(responses.save?.output?.durability).toBe("confirmed");
    // open carrega a revision salva e o mesmo conteúdo canônico (golden cube).
    expect(responses.open?.documentRevision).toBe(5);
    expect(goldens.open).toBe(goldenFixture("cube"));
    expect(goldens.open).toBe(goldens["preview-second-commit"]);
    // checkpoint registrado pelo open == digest salvo pelo save (mesmo conteúdo/revision).
    const checkpoint = harness.dispatcher.readState().savedCheckpoint;
    expect(checkpoint?.revision).toBe(5);
    expect(checkpoint?.digest).toBe(saveDigest);
    expect(checkpoint?.documentIdentifier).toBe(responses.create?.output?.documentIdentifier);
    // digest autoral canônico do documento aberto confere com o digest salvo.
    const document = harness.dispatcher.readState().document;
    expect(document?.revision).toBe(5);
    expect(harness.dispatcher.readState().documentDirty).toBe(false);
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(0);
    expect(harness.dispatcher.readState().history.redoStack).toHaveLength(0);
    expect(harness.dispatcher.readState().previews.size).toBe(0);
    if (document !== null) {
      expect(canonicalJson(document.document)).toBe(goldenFixture("cube"));
    }
  });

  it("F-12 completo: eventos autorais/lifecycle/sessão + saved + documentOpened (open), sem avançar revision no save", async () => {
    const { harness } = await runFull();
    expect(harness.events.map((event) => event.requestIdentifier)).toEqual([
      "create",
      "cube",
      "select",
      "transform",
      "undo",
      "redo",
      "preview-second-commit",
      "save",
      "open",
    ]);
    expect(harness.events.map((event) => event.categories)).toEqual([
      ["documentOpened"],
      ["objectAdded", "resourceChanged", "historyChanged"],
      ["selectionChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
      ["saved"],
      ["documentOpened"],
    ]);
    expect(harness.events.map((event) => event.documentRevision)).toEqual([
      0, 1, 1, 2, 3, 4, 5, 5, 5,
    ]);
    const savedEvent = harness.events[7];
    expect(savedEvent?.previousRevision).toBe(savedEvent?.documentRevision);
    const openedEvent = harness.events[8];
    expect(openedEvent?.previousRevision).toBe(openedEvent?.documentRevision);
    expect(harness.errors).toEqual([]);
  });

  it("F-06..F-11 preservados no replay completo (revisions, no-op, stale, retry, denied, preview, select)", async () => {
    const { responses, goldens } = await runFull();
    expect([
      responses.create?.documentRevision,
      responses.cube?.documentRevision,
      responses.transform?.documentRevision,
      responses.undo?.documentRevision,
      responses.redo?.documentRevision,
      responses["preview-second-commit"]?.documentRevision,
    ]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(goldens.undo).toBe(goldens.cube);
    expect(goldens.redo).toBe(goldens.transform);
    expect(responses["no-op"]?.status).toBe("noChange");
    expect(responses.stale?.diagnostics[0]?.code).toBe("STALE_REVISION");
    expect(responses["reused-id"]?.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(responses.denied?.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(responses.denied?.documentRevision).toBeNull();
    expect(responses["retry-transform"]?.documentRevision).toBe(2);
    expect(responses.select?.documentRevision).toBe(1);
    expect(responses["preview-consumed"]?.diagnostics[0]?.code).toBe("NOT_FOUND");
  });
});
