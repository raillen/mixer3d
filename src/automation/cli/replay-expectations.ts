import type { CommandResponse } from "../../application/transactions/command-response.ts";
import type { WriterState } from "../../application/transactions/command-dispatcher.ts";
import { canonicalJson } from "../../engine/document/canonical-json.ts";
import type { ReplayExpectation } from "./replay-fixture.ts";
import { matchesPartial } from "./replay-references.ts";

export interface ExpectationContext {
  readonly response: CommandResponse;
  readonly state: WriterState;
  readonly previousFingerprint: string | null;
  readonly previousGeneration: number;
  readonly previousSessionIdentifier: string;
  readonly goldens: Readonly<Record<string, string>>;
}

/** canonicalJson do documento corrente (autoridade engine D2); null sem documento. */
export function documentCanonicalJson(state: WriterState): string | null {
  return state.document === null ? null : canonicalJson(state.document.document);
}

/** Digest autoral + revision + stacks para unchangedSincePrevious (sessão pode mudar). */
export function authoringFingerprint(state: WriterState): string {
  const digest = state.document === null ? "null" : canonicalJson(state.document.document);
  const undo = state.history.undoStack.map((entry) => entry.identifier).join(",");
  const redo = state.history.redoStack.map((entry) => entry.identifier).join(",");
  return JSON.stringify({ digest, revision: state.document?.revision ?? null, undo, redo });
}

/** Avalia o expect do fixture; retorna falhas determinísticas (vazio = passo passou). */
export function evaluateExpectation(
  expect: ReplayExpectation,
  context: ExpectationContext,
): readonly string[] {
  return [...responseFailures(expect, context.response), ...stateFailures(expect, context)];
}

function responseFailures(expect: ReplayExpectation, response: CommandResponse): readonly string[] {
  const failures: string[] = [];
  if (response.status !== expect.status) {
    failures.push(`status: esperado "${expect.status}", obtido "${response.status}"`);
  }
  if (expect.revision !== undefined && response.documentRevision !== expect.revision) {
    failures.push(
      `revision: esperado ${expect.revision}, obtido ${String(response.documentRevision)}`,
    );
  }
  if (
    expect.code !== undefined &&
    !response.diagnostics.some((diagnostic) => diagnostic.code === expect.code)
  ) {
    failures.push(`code: diagnóstico "${expect.code}" ausente`);
  }
  if (
    expect.outputContains !== undefined &&
    !matchesPartial(response.output, expect.outputContains)
  ) {
    failures.push("outputContains: output não contém o esperado");
  }
  return failures;
}

function stateFailures(expect: ReplayExpectation, context: ExpectationContext): readonly string[] {
  const failures: string[] = [];
  const { state } = context;
  if (expect.history !== undefined) {
    if (state.history.undoStack.length !== expect.history.undoCount) {
      failures.push(
        `undoCount: esperado ${expect.history.undoCount}, obtido ${state.history.undoStack.length}`,
      );
    }
    if (state.history.redoStack.length !== expect.history.redoCount) {
      failures.push(
        `redoCount: esperado ${expect.history.redoCount}, obtido ${state.history.redoStack.length}`,
      );
    }
  }
  if (expect.documentGolden !== undefined) {
    const golden = context.goldens[expect.documentGolden];
    if (golden === undefined || documentCanonicalJson(state) !== golden) {
      failures.push(`documentGolden: canonicalJson difere do golden "${expect.documentGolden}"`);
    }
  }
  if (
    expect.unchangedSincePrevious === true &&
    authoringFingerprint(state) !== context.previousFingerprint
  ) {
    failures.push("unchangedSincePrevious: digest/revision/stacks mudaram");
  }
  if (expect.newDocumentSession === true) {
    if (state.generation === context.previousGeneration) {
      failures.push("newDocumentSession: geração não avançou");
    }
    if (state.previews.size !== 0) {
      failures.push("newDocumentSession: tokens de preview não invalidados");
    }
    if (state.history.undoStack.length !== 0 || state.history.redoStack.length !== 0) {
      failures.push("newDocumentSession: histórico não resetado");
    }
    if (state.session.sessionIdentifier === context.previousSessionIdentifier) {
      failures.push("newDocumentSession: sessionIdentifier não mudou");
    }
  }
  return failures;
}
