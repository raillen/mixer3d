import replayFixture from "../../docs/10-contracts/fixtures/foundation-replay.json";
import documentFixture from "../../docs/10-contracts/fixtures/document-v1.json";
import { createFoundationWriterRegistry } from "../../src/application/commands/command-registry.ts";
import type { CommandRegistry } from "../../src/application/commands/command-registry.ts";
import type { CommandDiagnostic } from "../../src/application/commands/command-validation.ts";
import type { IdentifierCategory } from "../../src/application/commands/handlers/mutation-handler.ts";
import {
  createCommandDispatcher,
  type CommandDispatcher,
  type DirtyReplacementRequest,
  type HistoryOverflowRequest,
} from "../../src/application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import type { ChangeSet, ChangeSetSubscriber } from "../../src/application/events/change-set.ts";
import type { HistoryLimits } from "../../src/application/history/document-history.ts";
import type { DedupLimits } from "../../src/application/transactions/request-cache.ts";
import type { EditorSessionData } from "../../src/editor/sessions/editor-session.ts";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import { isRecord } from "../../src/engine/mathematics/value-guards.ts";

export { replayFixture, documentFixture };

/** Host confiável do harness (capabilities por cliente), jamais do payload. */
export const HOST_CLIENTS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(replayFixture.host.clients).map(([identifier, client]) => [
    identifier,
    client.capabilities,
  ]),
);

export interface HarnessOptions {
  readonly clients?: Readonly<Record<string, readonly string[]>>;
  readonly identifierQueues?: Readonly<Record<string, readonly string[]>>;
  readonly registry?: CommandRegistry;
  readonly historyLimits?: HistoryLimits;
  readonly dedupLimits?: DedupLimits;
  readonly requestByteCap?: number;
  readonly confirmDirtyReplacement?: (request: DirtyReplacementRequest) => boolean;
  readonly confirmHistoryOverflow?: (
    request: HistoryOverflowRequest,
  ) => "applyWithoutUndo" | "cancel";
  readonly initialSession?: EditorSessionData;
  readonly subscribers?: readonly ChangeSetSubscriber[];
}

export interface Harness {
  readonly dispatcher: CommandDispatcher;
  readonly events: ChangeSet[];
  readonly errors: CommandDiagnostic[];
}

/**
 * Gerador determinístico por categoria: consome a fila do fixture quando houver,
 * senão sequência `${category}-${nnn}`. Sem IDs fixos no produto; IDs reais capturados
 * nos outputs. Categorias além de document/object/geometry (session/historyEntry/event)
 * são controle de teste do harness.
 */
export function makeIdentifierGenerator(
  queues: Readonly<Record<string, readonly string[]>>,
): (category: IdentifierCategory) => string {
  const pending = new Map<string, string[]>(
    Object.entries(queues).map(([category, values]) => [category, [...values]]),
  );
  const counters = new Map<string, number>();
  return (category) => {
    const next = pending.get(category)?.shift();
    if (next !== undefined) {
      return next;
    }
    const count = (counters.get(category) ?? 0) + 1;
    counters.set(category, count);
    return `${category}-${String(count).padStart(3, "0")}`;
  };
}

export function createHarness(options: HarnessOptions = {}): Harness {
  const events: ChangeSet[] = [];
  const errors: CommandDiagnostic[] = [];
  const clients = new Map(Object.entries(options.clients ?? HOST_CLIENTS));
  const dispatcher = createCommandDispatcher({
    registry: options.registry ?? createFoundationWriterRegistry(),
    clients,
    createIdentifier: makeIdentifierGenerator(options.identifierQueues ?? {}),
    reportError: (diagnostic) => errors.push(diagnostic),
    subscribers: [(event) => events.push(event), ...(options.subscribers ?? [])],
    ...(options.historyLimits !== undefined ? { historyLimits: options.historyLimits } : {}),
    ...(options.dedupLimits !== undefined ? { dedupLimits: options.dedupLimits } : {}),
    ...(options.requestByteCap !== undefined ? { requestByteCap: options.requestByteCap } : {}),
    ...(options.confirmDirtyReplacement !== undefined
      ? { confirmDirtyReplacement: options.confirmDirtyReplacement }
      : {}),
    ...(options.confirmHistoryOverflow !== undefined
      ? { confirmHistoryOverflow: options.confirmHistoryOverflow }
      : {}),
    ...(options.initialSession !== undefined ? { initialSession: options.initialSession } : {}),
  });
  return { dispatcher, events, errors };
}

/** JSON Pointer RFC 6901: "" = raiz; tokens escapam ~1→/ e ~0→~. Sem eval/rede/arquivos. */
export function resolvePointer(value: unknown, pointer: string): unknown {
  if (pointer === "") {
    return value;
  }
  if (!pointer.startsWith("/")) {
    throw new Error(`JSON Pointer inválido: "${pointer}".`);
  }
  let current: unknown = value;
  for (const rawToken of pointer.slice(1).split("/")) {
    const token = rawToken.replaceAll("~1", "/").replaceAll("~0", "~");
    if (Array.isArray(current)) {
      const index = Number(token);
      current = current[index];
    } else if (isRecord(current)) {
      current = current[token];
    } else {
      throw new Error(`JSON Pointer "${pointer}" não navegável em valor primitivo.`);
    }
  }
  return current;
}

/**
 * Resolve apenas objetos com exatamente {$from, pointer}, buscando resposta de step
 * anterior. Dados de fixture são dados, nunca instruções. Recursivo em objects/arrays.
 */
export function resolveFrom(
  value: unknown,
  responses: Readonly<Record<string, CommandResponse>>,
): unknown {
  if (Array.isArray(value)) {
    return value.map((element) => resolveFrom(element, responses));
  }
  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length === 2 && keys.includes("$from") && keys.includes("pointer")) {
      const stepIdentifier = value.$from;
      const pointer = value.pointer;
      if (typeof stepIdentifier !== "string" || typeof pointer !== "string") {
        throw new Error("$from/pointer devem ser strings.");
      }
      const response = responses[stepIdentifier];
      if (response === undefined) {
        throw new Error(`$from referencia step desconhecido: "${stepIdentifier}".`);
      }
      return resolvePointer(response, pointer);
    }
    const resolved: Record<string, unknown> = {};
    for (const [key, element] of Object.entries(value)) {
      resolved[key] = resolveFrom(element, responses);
    }
    return resolved;
  }
  return value;
}

/** Comparação parcial recursiva: objects parciais, arrays exatos (fixtures README). */
export function matchesPartial(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((element, index) => matchesPartial(actual[index], element))
    );
  }
  if (isRecord(expected)) {
    if (!isRecord(actual)) {
      return false;
    }
    return Object.entries(expected).every(([key, element]) => matchesPartial(actual[key], element));
  }
  return actual === expected;
}

/** canonicalJson do documento corrente para comparação golden (autoridade engine D2). */
export function goldenOf(harness: Harness): string | null {
  const document = harness.dispatcher.readState().document;
  return document === null ? null : canonicalJson(document.document);
}

export function goldenFixture(caseIdentifier: string): string {
  const testCase = documentFixture.validCases.find(
    (candidate) => candidate.identifier === caseIdentifier,
  );
  if (testCase === undefined) {
    throw new Error(`caso golden "${caseIdentifier}" ausente no fixture.`);
  }
  return testCase.canonicalJson;
}

/** Digest autoral + revision + stacks para unchangedSincePrevious (não exige sessão idêntica). */
export function authoringFingerprint(harness: Harness): string {
  const state = harness.dispatcher.readState();
  const digest = state.document === null ? "null" : canonicalJson(state.document.document);
  const undo = state.history.undoStack.map((entry) => entry.identifier).join(",");
  const redo = state.history.redoStack.map((entry) => entry.identifier).join(",");
  return JSON.stringify({ digest, revision: state.document?.revision ?? null, undo, redo });
}
