import { describe, expect, it } from "vitest";
import { createFoundationSelectionPreviewRegistry } from "../../src/application/commands/command-registry.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import {
  authoringFingerprint,
  createHarness,
  goldenFixture,
  goldenOf,
  matchesPartial,
  replayFixture,
  resolveFrom,
} from "./dispatcher-harness.ts";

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

/**
 * Subset de 21 steps liberado para MIX-006 (liberação 2026-12-02): create…summary com
 * select + 7 preview steps; save/open excluídos (MIX-007). O runner de 13 steps de
 * MIX-005 permanece byte-idêntico em foundation-replay.test.ts; este é o subset ampliado.
 */
const SUBSET = [
  "create",
  "cube",
  "inspect",
  "select",
  "transform",
  "retry-transform",
  "reused-id",
  "no-op",
  "stale",
  "denied",
  "undo",
  "redo",
  "preview-begin",
  "preview-update",
  "preview-cancel",
  "preview-second",
  "preview-second-update",
  "preview-second-commit",
  "preview-consumed",
  "validate",
  "summary",
] as const;

/**
 * Único override documentado: o expect de summary no fixture pressupõe save (dirty false),
 * step excluído (MIX-007). Com preview-commit incluído, revision 5 e validate revision 5
 * conferem com o fixture SEM override; apenas dirty difere (true, sem checkpoint salvo).
 * Não mascara erro semântico — adaptação explícita do delta dos steps excluídos.
 */
const SUBSET_OVERRIDES: Readonly<Record<string, { revision?: number; outputContains?: unknown }>> =
  {
    summary: { outputContains: { objectCount: 1, geometryCount: 1, dirty: true } },
  };

const steps = replayFixture.steps as readonly ReplayStep[];

function findStep(identifier: string): ReplayStep {
  const step = steps.find((candidate) => candidate.stepIdentifier === identifier);
  if (step === undefined) {
    throw new Error(`step "${identifier}" ausente no fixture.`);
  }
  return step;
}

interface SubsetRun {
  readonly harness: ReturnType<typeof createHarness>;
  readonly responses: Record<string, CommandResponse>;
  readonly goldens: Record<string, string | null>;
}

function runSubset(): SubsetRun {
  const harness = createHarness({
    registry: createFoundationSelectionPreviewRegistry(),
    identifierQueues: replayFixture.host.identifierQueues,
  });
  const responses: Record<string, CommandResponse> = {};
  const goldens: Record<string, string | null> = {};
  let previousFingerprint: string | null = null;
  for (const stepIdentifier of SUBSET) {
    const step = findStep(stepIdentifier);
    const request = resolveFrom(step.request, responses);
    const response = harness.dispatcher.dispatch(step.client ?? "owner", request);
    responses[stepIdentifier] = response;
    goldens[stepIdentifier] = goldenOf(harness);
    const override = SUBSET_OVERRIDES[stepIdentifier];
    expect(response.status, `${stepIdentifier} status`).toBe(step.expect.status);
    if (step.expect.revision !== undefined) {
      expect(response.documentRevision, `${stepIdentifier} revision`).toBe(
        override?.revision ?? step.expect.revision,
      );
    }
    if (step.expect.code !== undefined) {
      expect(
        response.diagnostics.some((diagnostic) => diagnostic.code === step.expect.code),
        `${stepIdentifier} code ${step.expect.code}`,
      ).toBe(true);
    }
    const expectedOutput = override?.outputContains ?? step.expect.outputContains;
    if (expectedOutput !== undefined) {
      expect(
        matchesPartial(response.output, expectedOutput),
        `${stepIdentifier} outputContains`,
      ).toBe(true);
    }
    if (step.expect.history !== undefined) {
      const history = harness.dispatcher.readState().history;
      expect(history.undoStack.length, `${stepIdentifier} undoCount`).toBe(
        step.expect.history.undoCount,
      );
      expect(history.redoStack.length, `${stepIdentifier} redoCount`).toBe(
        step.expect.history.redoCount,
      );
    }
    if (step.expect.documentGolden !== undefined) {
      expect(goldens[stepIdentifier], `${stepIdentifier} documentGolden`).toBe(
        goldenFixture(step.expect.documentGolden),
      );
    }
    if (step.expect.unchangedSincePrevious === true) {
      expect(authoringFingerprint(harness), `${stepIdentifier} unchangedSincePrevious`).toBe(
        previousFingerprint,
      );
    }
    previousFingerprint = authoringFingerprint(harness);
  }
  return { harness, responses, goldens };
}

describe("foundation-replay subset (MIX-006, 21 steps)", () => {
  it("executa create→…→select→…→preview×7→validate→summary com expects do fixture", () => {
    const { responses } = runSubset();
    expect(responses.create?.status).toBe("applied");
    expect(responses.select?.status).toBe("applied");
    expect(responses["preview-second-commit"]?.status).toBe("applied");
    expect(responses.summary?.status).toBe("ok");
  });

  it("F-10: preview não altera fonte; commit aplica uma vez (rev 5, undo 3, golden cube); token consumido", () => {
    const { responses, goldens, harness } = runSubset();
    expect(responses["preview-begin"]?.documentRevision).toBe(4);
    expect(responses["preview-update"]?.documentRevision).toBe(4);
    expect(responses["preview-cancel"]?.documentRevision).toBe(4);
    expect(goldens["preview-begin"]).toBe(goldens.redo);
    expect(goldens["preview-update"]).toBe(goldens.redo);
    expect(goldens["preview-cancel"]).toBe(goldens.redo);
    expect(responses["preview-second-commit"]?.documentRevision).toBe(5);
    expect(goldens["preview-second-commit"]).toBe(goldenFixture("cube"));
    expect(harness.dispatcher.readState().history.undoStack).toHaveLength(3);
    expect(responses["preview-consumed"]?.diagnostics[0]?.code).toBe("NOT_FOUND");
    expect(harness.dispatcher.readState().previews.size).toBe(0);
  });

  it("F-10: previewRevision começa em 0 e incrementa só quando parâmetros mudam", () => {
    const { responses } = runSubset();
    expect(responses["preview-begin"]?.output?.previewRevision).toBe(0);
    expect(responses["preview-begin"]?.output?.sourceRevision).toBe(4);
    expect(responses["preview-update"]?.output?.previewRevision).toBe(1);
    expect(responses["preview-second"]?.output?.previewRevision).toBe(0);
    expect(responses["preview-second-update"]?.output?.previewRevision).toBe(1);
  });

  it("F-11: select não avança revision autoral nem history; seleção projetada por selection.get", () => {
    const { responses, harness } = runSubset();
    expect(responses.select?.documentRevision).toBe(1);
    expect(responses.select?.changedIdentifiers).toEqual([]);
    const selection = harness.dispatcher.dispatch("owner", {
      commandIdentifier: "selection.get",
      schemaVersion: 1,
      requestIdentifier: "selection-check",
      arguments: {},
    });
    expect(selection.status).toBe("ok");
    expect(selection.output).toEqual({
      objectIdentifiers: [responses.cube?.output?.objectIdentifier],
      activeObjectIdentifier: responses.cube?.output?.objectIdentifier,
    });
  });

  it("F-12 ampliado: eventos autorais/lifecycle + sessão (select); preview begin/update/cancel não emitem", () => {
    const { harness } = runSubset();
    expect(harness.events.map((event) => event.requestIdentifier)).toEqual([
      "create",
      "cube",
      "select",
      "transform",
      "undo",
      "redo",
      "preview-second-commit",
    ]);
    expect(harness.events.map((event) => event.categories)).toEqual([
      ["documentOpened"],
      ["objectAdded", "resourceChanged", "historyChanged"],
      ["selectionChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
    ]);
    expect(harness.events.map((event) => event.documentRevision)).toEqual([0, 1, 1, 2, 3, 4, 5]);
    const selectEvent = harness.events[2];
    expect(selectEvent?.previousRevision).toBe(selectEvent?.documentRevision);
    expect(harness.errors).toEqual([]);
  });

  it("F-05..F-09 preservados no subset ampliado (revisions, no-op, stale, retry, denied)", () => {
    const { responses, goldens } = runSubset();
    expect([
      responses.create?.documentRevision,
      responses.cube?.documentRevision,
      responses.transform?.documentRevision,
      responses.undo?.documentRevision,
      responses.redo?.documentRevision,
    ]).toEqual([0, 1, 2, 3, 4]);
    expect(goldens.undo).toBe(goldens.cube);
    expect(goldens.redo).toBe(goldens.transform);
    expect(responses["no-op"]?.status).toBe("noChange");
    expect(responses.stale?.diagnostics[0]?.code).toBe("STALE_REVISION");
    expect(responses["reused-id"]?.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(responses.denied?.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(responses.denied?.documentRevision).toBeNull();
    expect(responses["retry-transform"]?.documentRevision).toBe(2);
  });
});
