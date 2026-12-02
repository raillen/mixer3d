import { describe, expect, it } from "vitest";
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

/** Subset de 13 steps liberado para MIX-005 (select/preview/save/open ficam para MIX-006/007). */
const SUBSET = [
  "create",
  "cube",
  "inspect",
  "transform",
  "retry-transform",
  "reused-id",
  "no-op",
  "stale",
  "denied",
  "undo",
  "redo",
  "validate",
  "summary",
] as const;

/**
 * Overrides documentados do subset: os expects de validate/summary no fixture pressupõem
 * preview-commit (revision 5) e save (dirty false), steps de MIX-006/007 excluídos aqui.
 * Sem preview/save, o estado final é revision 4 e dirty true. Não esconde bug — adaptação
 * explícita do subset; replay completo permanece not run até storage/preview.
 */
const SUBSET_OVERRIDES: Readonly<Record<string, { revision?: number; outputContains?: unknown }>> =
  {
    validate: { revision: 4 },
    summary: { revision: 4, outputContains: { objectCount: 1, geometryCount: 1, dirty: true } },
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
  const harness = createHarness({ identifierQueues: replayFixture.host.identifierQueues });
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

describe("foundation-replay subset (MIX-005, 13 steps)", () => {
  it("executa create→cube→inspect→transform→retry→reused-id→no-op→stale→denied→undo→redo→validate→summary", () => {
    const { responses } = runSubset();
    expect(responses.create?.status).toBe("applied");
    expect(responses.summary?.status).toBe("ok");
  });

  it("F-06: revisions 0→1→2→3→4; rev1==rev3 e redo(rev4)==rev2 em conteúdo canônico", () => {
    const { responses, goldens } = runSubset();
    expect([
      responses.create?.documentRevision,
      responses.cube?.documentRevision,
      responses.transform?.documentRevision,
      responses.undo?.documentRevision,
      responses.redo?.documentRevision,
    ]).toEqual([0, 1, 2, 3, 4]);
    expect(goldens.cube).toBe(goldenFixture("cube"));
    expect(goldens.undo).toBe(goldens.cube);
    expect(goldens.transform).toBe(goldenFixture("translated"));
    expect(goldens.redo).toBe(goldens.transform);
  });

  it("F-07: no-op não altera revision/history/redo e retorna noChange", () => {
    const { responses } = runSubset();
    expect(responses["no-op"]?.status).toBe("noChange");
    expect(responses["no-op"]?.documentRevision).toBe(2);
  });

  it("F-08: stale e wrong-target rejeitados sem alterar digest/revision/stacks", () => {
    const { responses } = runSubset();
    expect(responses.stale?.status).toBe("rejected");
    expect(responses["reused-id"]?.status).toBe("rejected");
    expect(responses.denied?.status).toBe("rejected");
    expect(responses.denied?.documentRevision).toBeNull();
  });

  it("F-09: retry exato retorna cache sem novo commit; payload divergente → INVALID_INPUT", () => {
    const { responses } = runSubset();
    expect(responses["retry-transform"]?.status).toBe("applied");
    expect(responses["retry-transform"]?.documentRevision).toBe(2);
    expect(responses["reused-id"]?.diagnostics[0]?.code).toBe("INVALID_INPUT");
  });

  it("F-12: ordem/contagem de ChangeSets — só commits autorais/lifecycle emitem", () => {
    const { harness } = runSubset();
    expect(harness.events.map((event) => event.requestIdentifier)).toEqual([
      "create",
      "cube",
      "transform",
      "undo",
      "redo",
    ]);
    expect(harness.events.map((event) => event.categories)).toEqual([
      ["documentOpened"],
      ["objectAdded", "resourceChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
      ["transformChanged", "historyChanged"],
    ]);
    expect(harness.events.map((event) => event.documentRevision)).toEqual([0, 1, 2, 3, 4]);
    expect(harness.errors).toEqual([]);
  });
});
