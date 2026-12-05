import type { CommandRegistry, RegisteredCommand } from "../commands/command-registry.ts";
import {
  validateArguments,
  validateEnvelopeRequest,
  validateEnvelopeResponse,
  validateOutput,
  type CommandDiagnostic,
  type DiagnosticCode,
} from "../commands/command-validation.ts";
import type {
  MutationContext,
  MutationHandler,
  MutationOutcome,
  IdentifierCategory,
  AsyncMutationHandler,
} from "../commands/handlers/mutation-handler.ts";
import type { QueryContext, QueryHandler, QueryOutcome } from "../queries/query-handler.ts";
import type { DocumentData, DocumentSnapshot } from "../../engine/document/document-data.ts";
import { canonicalJson } from "../../engine/document/canonical-json.ts";
import { validateDocumentData } from "../../engine/validation/validate-document-data.ts";
import { isRecord } from "../../engine/mathematics/value-guards.ts";
import type { Sha256Port } from "../../infrastructure/storage/sha256-port.ts";
import {
  createEmptySession,
  sanitizeSelection,
  type EditorSessionData,
} from "../../editor/sessions/editor-session.ts";
import {
  DEFAULT_SPATIAL_SESSION,
  type SpatialSessionState,
} from "../../editor/sessions/spatial-session.ts";
import {
  emptyPreviewRegistry,
  withoutPreview,
  type PreviewRegistry,
} from "../../editor/sessions/transform-preview.ts";
import {
  applyPatch,
  applyWithoutEntry,
  createEmptyHistory,
  createHistoryEntry,
  pushEntry,
  DEFAULT_HISTORY_LIMITS,
  type AuthoringPatch,
  type DocumentHistory,
  type DocumentPatch,
  type HistoryLimits,
} from "../history/document-history.ts";
import {
  createChangeSetEmitter,
  type ChangeCategory,
  type ChangeSet,
  type ChangeSetSubscriber,
} from "../events/change-set.ts";
import { createRequestCache, DEFAULT_DEDUP_LIMITS, type DedupLimits } from "./request-cache.ts";
import { canonicalJsonString } from "./canonical-json-string.ts";
import type { CommandResponse } from "./command-response.ts";
import type { JsonObject } from "../commands/command-descriptor.ts";
import { escapePointerToken } from "../commands/schema-validator.ts";

/** Cap de request JSON UTF-8 imposto ANTES de parse/execução (ADR-004 / storage-and-security). */
export const REQUEST_BYTE_CAP = 256 * 1024;

export interface DirtyReplacementRequest {
  readonly documentIdentifier: string;
  readonly documentRevision: number;
}

export interface HistoryOverflowRequest {
  readonly commandIdentifier: string;
  readonly reason: "byteBudget" | "entryCap";
  readonly entryByteCost: number;
}

/** Checkpoint persistido confirmado: identidade + revision salva + digest dos bytes reais. */
export interface SavedCheckpoint {
  readonly documentIdentifier: string;
  readonly revision: number;
  readonly digest: string;
}

/** Composição explícita do host; clients/queues/confirmações são confiáveis, nunca do payload. */
export interface DispatcherDependencies {
  readonly registry: CommandRegistry;
  readonly clients: ReadonlyMap<string, readonly string[]>;
  readonly createIdentifier: (category: IdentifierCategory) => string;
  readonly reportError: (diagnostic: CommandDiagnostic) => void;
  readonly subscribers?: readonly ChangeSetSubscriber[];
  readonly confirmDirtyReplacement?: (request: DirtyReplacementRequest) => boolean;
  readonly confirmHistoryOverflow?: (
    request: HistoryOverflowRequest,
  ) => "applyWithoutUndo" | "cancel";
  readonly historyLimits?: HistoryLimits;
  readonly dedupLimits?: DedupLimits;
  readonly requestByteCap?: number;
  readonly initialSession?: EditorSessionData;
  /**
   * Porta de hash para o dirty content-based (MIX-007 P2-F01): o host que compõe
   * createFoundationStorageRegistry(storage, hash) injeta o MESMO hash aqui. Opcional:
   * hosts sem save/open nunca estabelecem checkpoint, logo nunca precisam comparar conteúdo.
   */
  readonly hash?: Sha256Port;
}

/** Estado do writer serializado; Application é o único escritor. Inspeção autorizada do harness. */
export interface WriterState {
  readonly document: DocumentSnapshot | null;
  readonly documentDirty: boolean;
  readonly session: EditorSessionData;
  readonly history: DocumentHistory;
  readonly generation: number;
  /** Tokens de preview ativos (MIX-006); escopados por cliente+geração, limpos em lifecycle. */
  readonly previews: PreviewRegistry;
  /** Estado espacial de snap e workplane da sessão (MIX-021); limpo em lifecycle. */
  readonly spatial: SpatialSessionState;
  /** Último checkpoint save confirmado (MIX-007); null sem save/open. create o descarta. */
  readonly savedCheckpoint: SavedCheckpoint | null;
}

export interface CommandDispatcher {
  readonly dispatch: (clientIdentifier: string, request: unknown) => CommandResponse;
  /**
   * Entrada assíncrona: mesmo pipeline serializado, aguardando handlers de I/O externo
   * (project.save/open). O target é capturado ANTES do await e revalidado no commit;
   * nenhum lock é segurado através do I/O ou da confirmação do host.
   */
  readonly dispatchAsync: (clientIdentifier: string, request: unknown) => Promise<CommandResponse>;
  readonly readState: () => WriterState;
}

interface ValidatedEnvelope {
  readonly commandIdentifier: string;
  readonly requestIdentifier: string;
  readonly documentIdentifier?: string;
  readonly expectedRevision?: number;
  readonly arguments: unknown;
}

/** Resultado do preflight síncrono (etapas 1–7), compartilhado por dispatch/dispatchAsync. */
type Prepared =
  | { readonly kind: "response"; readonly response: CommandResponse }
  | { readonly kind: "query"; readonly entry: RegisteredCommand; readonly env: ValidatedEnvelope }
  | MutationPrepared;

interface MutationPrepared {
  readonly kind: "mutation";
  readonly entry: RegisteredCommand;
  readonly env: ValidatedEnvelope;
  readonly clientIdentifier: string;
  readonly fingerprint: string;
}

type LifecycleOutcome = Extract<MutationOutcome, { readonly kind: "lifecycle" }>;
type CheckpointOutcome = Extract<MutationOutcome, { readonly kind: "checkpoint" }>;
type CapturedTarget = {
  readonly identifier: string;
  readonly revision: number;
  readonly generation: number;
} | null;

/**
 * Pipeline serializado (dispatcher-and-transactions §Pipeline + foundation-semantics).
 * Writer único por run-to-completion: handlers são puros e síncronos, confirmação do host
 * é resolvida ANTES do commit (nunca segurando lock através de await). Coesão do fluxo
 * justifica o tamanho; helpers isolam cada etapa.
 */
export function createCommandDispatcher(deps: DispatcherDependencies): CommandDispatcher {
  const historyLimits = deps.historyLimits ?? DEFAULT_HISTORY_LIMITS;
  const requestByteCap = deps.requestByteCap ?? REQUEST_BYTE_CAP;
  const cache = createRequestCache(deps.dedupLimits ?? DEFAULT_DEDUP_LIMITS);
  const emitter = createChangeSetEmitter(deps.subscribers ?? [], deps.reportError);
  const confirmDirty = deps.confirmDirtyReplacement ?? ((): boolean => false);
  const confirmOverflow = deps.confirmHistoryOverflow ?? ((): "cancel" => "cancel");

  let state: WriterState = {
    document: null,
    documentDirty: false,
    session: deps.initialSession ?? createEmptySession(deps.createIdentifier("session")),
    history: createEmptyHistory(),
    generation: 0,
    previews: emptyPreviewRegistry(),
    spatial: DEFAULT_SPATIAL_SESSION,
    savedCheckpoint: null,
  };

  const currentRevision = (): number | null => state.document?.revision ?? null;

  /**
   * Dirty é a comparação do CONTEÚDO autoral corrente com o digest do checkpoint salvo
   * (document-and-mathematics.md / foundation-semantics.md), NÃO da revision: undo/redo
   * podem voltar ao conteúdo salvo numa revision diferente. Sem checkpoint → dirty true.
   * `checkpointDigest` é o digest do checkpoint relevante (existente em authoring/history;
   * o novo em save). Sem hash injetado não há como verificar conteúdo → conservadoramente
   * dirty true (nunca declara limpo sem comparar); composição correta injeta o hash.
   */
  function contentDirty(document: DocumentData, checkpointDigest: string | undefined): boolean {
    if (checkpointDigest === undefined) {
      return true;
    }
    const hash = deps.hash;
    if (hash === undefined) {
      return true;
    }
    const bytes = new TextEncoder().encode(canonicalJson(document));
    return hash.sha256(bytes) !== checkpointDigest;
  }

  /**
   * Preflight síncrono (etapas 1–7 do pipeline): cap/parse/shape/descriptor/auth/dedup/
   * input/semântica. Nenhuma mutação nem I/O; compartilhado pelas entradas sync e async.
   */
  function prepare(clientIdentifier: string, request: unknown): Prepared {
    // 1. Cap de bytes ANTES de parse/execução.
    const parsed = parseWithinCap(request, requestByteCap);
    if (!parsed.ok) {
      return { kind: "response", response: parsed.response };
    }
    const envelope = parsed.envelope;
    // 2. Shape/versão (duas etapas G6 já em MIX-004).
    const shape = validateEnvelopeRequest(envelope);
    if (!shape.success) {
      return {
        kind: "response",
        response: buildResponse({
          requestIdentifier: recoverRequestId(envelope),
          status: "rejected",
          documentRevision: null,
          diagnostics: shape.diagnostics,
        }),
      };
    }
    // Shape validado pelo schema do envelope; campos garantidos (invariante de fronteira).
    const env = envelope as ValidatedEnvelope;
    // 3. Descriptor + versão: UNKNOWN_COMMAND antes do input.
    const entry = deps.registry.resolve(env.commandIdentifier);
    if (entry === null) {
      return {
        kind: "response",
        response: reject(
          env.requestIdentifier,
          "UNKNOWN_COMMAND",
          `comando "${env.commandIdentifier}" não registrado.`,
          null,
        ),
      };
    }
    if (entry.binding.handler === null) {
      return {
        kind: "response",
        response: reject(
          env.requestIdentifier,
          "NOT_AVAILABLE",
          `comando "${env.commandIdentifier}" sem handler disponível.`,
          null,
        ),
      };
    }
    // 4. Autenticação/capabilities ANTES de divulgar estado sensível.
    const capabilities = deps.clients.get(clientIdentifier);
    if (
      capabilities === undefined ||
      !hasCapabilities(capabilities, entry.descriptor.requiredCapabilities)
    ) {
      return {
        kind: "response",
        response: reject(
          env.requestIdentifier,
          "PERMISSION_DENIED",
          "cliente autenticado sem capability para o comando.",
          null,
        ),
      };
    }
    // 5. Dedup (somente commands) antes de rejeitar stale; auth já revalidada acima.
    const fingerprint = canonicalJsonString(envelope);
    if (entry.descriptor.kind === "command") {
      const lookup = cache.lookup(
        clientIdentifier,
        env.requestIdentifier,
        fingerprint,
        state.generation,
      );
      if (lookup.kind === "divergentPayload") {
        return {
          kind: "response",
          response: reject(
            env.requestIdentifier,
            "INVALID_INPUT",
            "requestIdentifier reutilizado com payload diferente.",
            currentRevision(),
          ),
        };
      }
      if (lookup.kind === "staleGeneration") {
        return {
          kind: "response",
          response: reject(
            env.requestIdentifier,
            "STALE_REVISION",
            "request de geração de documento anterior; não reexecutado.",
            currentRevision(),
          ),
        };
      }
      if (lookup.kind === "hit") {
        return { kind: "response", response: lookup.response };
      }
    }
    // 6. Input schema.
    const argsCheck = validateArguments(entry.schemas, env.arguments);
    if (!argsCheck.success) {
      return {
        kind: "response",
        response: buildResponse({
          requestIdentifier: env.requestIdentifier,
          status: "rejected",
          documentRevision: currentRevision(),
          diagnostics: argsCheck.diagnostics,
        }),
      };
    }
    // ADR-004 §7: unsafe integers em chamadas diretas onde o schema não tem maximum.
    const unsafePointer = findUnsafeInteger(env.arguments, "/arguments");
    if (unsafePointer !== null) {
      return {
        kind: "response",
        response: buildResponse({
          requestIdentifier: env.requestIdentifier,
          status: "rejected",
          documentRevision: currentRevision(),
          diagnostics: [
            diagnostic(
              "INVALID_INPUT",
              "inteiro fora do intervalo seguro (2^53−1).",
              "error",
              unsafePointer,
            ),
          ],
        }),
      };
    }
    // 7. Semântica: documentIdentifier/expectedRevision (locks são do handler).
    const targetFailure = validateTarget(entry, env);
    if (targetFailure !== null) {
      return {
        kind: "response",
        response: buildResponse({
          requestIdentifier: env.requestIdentifier,
          status: "rejected",
          documentRevision: currentRevision(),
          diagnostics: [targetFailure],
        }),
      };
    }
    if (entry.descriptor.kind === "query") {
      return { kind: "query", entry, env };
    }
    return { kind: "mutation", entry, env, clientIdentifier, fingerprint };
  }

  function dispatch(clientIdentifier: string, request: unknown): CommandResponse {
    const prepared = prepare(clientIdentifier, request);
    if (prepared.kind === "response") {
      return prepared.response;
    }
    if (prepared.kind === "query") {
      return executeQuery(prepared.entry, prepared.env);
    }
    return executeMutationSync(prepared);
  }

  function dispatchAsync(clientIdentifier: string, request: unknown): Promise<CommandResponse> {
    const prepared = prepare(clientIdentifier, request);
    if (prepared.kind === "response") {
      return Promise.resolve(prepared.response);
    }
    if (prepared.kind === "query") {
      return Promise.resolve(executeQuery(prepared.entry, prepared.env));
    }
    return executeMutationAsync(prepared);
  }

  function executeQuery(entry: RegisteredCommand, env: ValidatedEnvelope): CommandResponse {
    const handler = entry.binding.handler as QueryHandler; // kind query discriminado pelo descriptor
    const context: QueryContext = {
      document: state.document,
      documentDirty: state.documentDirty,
      session: state.session,
      history: state.history,
      spatial: state.spatial,
    };
    let outcome: QueryOutcome;
    try {
      outcome = handler(context, env.arguments);
    } catch (error) {
      deps.reportError(
        diagnostic("INTERNAL_ERROR", `handler de query lançou exceção: ${errorText(error)}`),
      );
      return internalError(env.requestIdentifier, "exceção inesperada na query; nenhuma mutação.");
    }
    if (!outcome.success) {
      return buildResponse({
        requestIdentifier: env.requestIdentifier,
        status: "rejected",
        documentRevision: currentRevision(),
        diagnostics: outcome.diagnostics,
      });
    }
    const outputCheck = validateOutput(entry.schemas, outcome.output);
    if (!outputCheck.success) {
      return internalError(env.requestIdentifier, "output de query inválido antes de emitir.");
    }
    return buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "ok",
      documentRevision: currentRevision(),
      output: outcome.output,
      diagnostics: outcome.diagnostics,
    });
  }

  function buildMutationContext(clientIdentifier: string): MutationContext {
    return {
      document: state.document,
      session: state.session,
      history: state.history,
      createIdentifier: deps.createIdentifier,
      clientIdentifier,
      generation: state.generation,
      previews: state.previews,
      spatial: state.spatial,
    };
  }

  /** Captura identidade/revisão/geração ANTES do handler (staging/I/O); revalidada no commit. */
  function captureTarget(): CapturedTarget {
    return state.document === null
      ? null
      : {
          identifier: state.document.document.identifier,
          revision: state.document.revision,
          generation: state.generation,
        };
  }

  function executeMutationSync(prepared: MutationPrepared): CommandResponse {
    const { entry, env, clientIdentifier, fingerprint } = prepared;
    // Comando de I/O externo nunca executa pela entrada síncrona (sem efeito colateral vazado).
    if (entry.binding.requiresAsyncDispatch === true) {
      return reject(
        env.requestIdentifier,
        "INTERNAL_ERROR",
        `comando "${entry.descriptor.identifier}" executa I/O externo assíncrono; use dispatchAsync.`,
        currentRevision(),
      );
    }
    const context = buildMutationContext(clientIdentifier);
    const captured = captureTarget();
    let outcome: MutationOutcome;
    try {
      // kind command discriminado pelo descriptor; handler null checado em prepare.
      outcome = (entry.binding.handler as MutationHandler)(context, env.arguments);
    } catch (error) {
      deps.reportError(diagnostic("INTERNAL_ERROR", `handler lançou exceção: ${errorText(error)}`));
      return internalError(
        env.requestIdentifier,
        "exceção inesperada no handler; nenhuma mutação parcial.",
      );
    }
    return commitOutcome(entry, env, clientIdentifier, fingerprint, outcome, captured);
  }

  async function executeMutationAsync(prepared: MutationPrepared): Promise<CommandResponse> {
    const { entry, env, clientIdentifier, fingerprint } = prepared;
    const context = buildMutationContext(clientIdentifier);
    // Capturado antes do await: o writer pode mudar durante o I/O; o commit revalida.
    const captured = captureTarget();
    let outcome: MutationOutcome;
    try {
      // kind command discriminado pelo descriptor; null checado em prepare, query tratada antes.
      outcome = await (entry.binding.handler as MutationHandler | AsyncMutationHandler)(
        context,
        env.arguments,
      );
    } catch (error) {
      deps.reportError(diagnostic("INTERNAL_ERROR", `handler lançou exceção: ${errorText(error)}`));
      return internalError(
        env.requestIdentifier,
        "exceção inesperada no handler; nenhuma mutação parcial.",
      );
    }
    return commitOutcome(entry, env, clientIdentifier, fingerprint, outcome, captured);
  }

  function commitOutcome(
    entry: RegisteredCommand,
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    outcome: MutationOutcome,
    captured: CapturedTarget,
  ): CommandResponse {
    if (!outcome.success) {
      return buildResponse({
        requestIdentifier: env.requestIdentifier,
        status: "rejected",
        // PERMISSION_DENIED não divulga revision/IDs (foundation-semantics §Scope).
        documentRevision: outcome.code === "PERMISSION_DENIED" ? null : currentRevision(),
        diagnostics: outcome.diagnostics,
      });
    }
    // validateOutput ANTES de commit; output inválido → INTERNAL_ERROR + rollback, sem ChangeSet.
    const outputCheck = validateOutput(entry.schemas, outcome.output);
    if (!outputCheck.success) {
      deps.reportError(diagnostic("INTERNAL_ERROR", "output de handler inválido antes do commit."));
      return internalError(env.requestIdentifier, "output de handler inválido; commit bloqueado.");
    }
    if (outcome.kind === "noChange") {
      if (outcome.consumePreviewIdentifier !== undefined) {
        consumePreview(outcome.consumePreviewIdentifier);
      }
      const response = buildResponse({
        requestIdentifier: env.requestIdentifier,
        status: "noChange",
        documentRevision: currentRevision(),
        output: outcome.output,
        diagnostics: outcome.diagnostics,
      });
      cache.store(clientIdentifier, env.requestIdentifier, fingerprint, state.generation, response);
      return response;
    }
    if (outcome.kind === "authoring") {
      const response = commitAuthoring(
        entry,
        env,
        clientIdentifier,
        fingerprint,
        outcome.patch,
        outcome.output,
        outcome.diagnostics,
      );
      // Token só é consumido em commit aplicado; CANCELLED/INTERNAL_ERROR preservam o token.
      if (response.status === "applied" && outcome.consumePreviewIdentifier !== undefined) {
        consumePreview(outcome.consumePreviewIdentifier);
      }
      return response;
    }
    if (outcome.kind === "history") {
      return commitHistory(
        env,
        clientIdentifier,
        fingerprint,
        outcome.patch,
        outcome.history,
        outcome.output,
        outcome.diagnostics,
      );
    }
    if (outcome.kind === "session") {
      return commitSelection(
        env,
        clientIdentifier,
        fingerprint,
        outcome.session,
        outcome.output,
        outcome.diagnostics,
      );
    }
    if (outcome.kind === "spatial") {
      return commitSpatial(
        env,
        clientIdentifier,
        fingerprint,
        outcome.spatial,
        outcome.output,
        outcome.diagnostics,
      );
    }
    if (outcome.kind === "preview") {
      return commitPreview(
        env,
        clientIdentifier,
        fingerprint,
        outcome.previews,
        outcome.output,
        outcome.diagnostics,
      );
    }
    if (outcome.kind === "checkpoint") {
      return commitCheckpoint(env, clientIdentifier, fingerprint, outcome, captured);
    }
    return commitLifecycle(env, clientIdentifier, fingerprint, outcome, captured);
  }

  function commitSpatial(
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    spatial: SpatialSessionState,
    output: JsonObject,
    diagnostics: readonly CommandDiagnostic[],
  ): CommandResponse {
    state = { ...state, spatial };
    const response = buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "applied",
      documentRevision: currentRevision(),
      output,
      diagnostics,
    });
    cache.store(clientIdentifier, env.requestIdentifier, fingerprint, state.generation, response);
    return response;
  }

  /**
   * Session commit (selection.set): zero incremento autoral, sem history/redo/dirty.
   * ChangeSet de sessão separado (selectionChanged) somente quando a seleção muda.
   */
  function commitSelection(
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    session: EditorSessionData,
    output: JsonObject,
    diagnostics: readonly CommandDiagnostic[],
  ): CommandResponse {
    const previous = state.session;
    state = { ...state, session };
    if (state.document !== null && selectionChanged(previous, session)) {
      const removed = previous.orderedSelection.filter(
        (identifier) => !session.orderedSelection.includes(identifier),
      );
      const added = session.orderedSelection.filter(
        (identifier) => !previous.orderedSelection.includes(identifier),
      );
      const identifiers = [...removed, ...added];
      const revision = state.document.revision;
      emitChangeSet(
        env.requestIdentifier,
        state.document.document.identifier,
        revision,
        revision,
        {
          identifiers,
          objectIdentifiers: identifiers,
          geometryIdentifiers: [],
          categories: ["selectionChanged"],
        },
        ["selectionChanged"],
        diagnostics,
      );
    }
    const response = buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "applied",
      documentRevision: currentRevision(),
      output,
      diagnostics,
    });
    cache.store(clientIdentifier, env.requestIdentifier, fingerprint, state.generation, response);
    return response;
  }

  /**
   * Preview commit (tool.begin/update/cancel): estado efêmero de sessão, sem mutação
   * autoral e sem ChangeSet (não há categoria de preview; o output carrega o estado).
   */
  function commitPreview(
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    previews: PreviewRegistry,
    output: JsonObject,
    diagnostics: readonly CommandDiagnostic[],
  ): CommandResponse {
    state = { ...state, previews };
    const response = buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "applied",
      documentRevision: currentRevision(),
      output,
      diagnostics,
    });
    cache.store(clientIdentifier, env.requestIdentifier, fingerprint, state.generation, response);
    return response;
  }

  function consumePreview(previewIdentifier: string): void {
    state = { ...state, previews: withoutPreview(state.previews, previewIdentifier) };
  }

  function commitAuthoring(
    entry: RegisteredCommand,
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    patch: AuthoringPatch,
    output: JsonObject,
    diagnostics: readonly CommandDiagnostic[],
  ): CommandResponse {
    const snapshot = state.document;
    if (snapshot === null) {
      return internalError(env.requestIdentifier, "commit autoral sem documento ativo.");
    }
    const candidate = applyPatch(snapshot.document, patch);
    if (!candidate.success) {
      return internalError(env.requestIdentifier, candidate.message);
    }
    const validated = validateDocumentData(candidate.value);
    if (!validated.success) {
      return internalError(env.requestIdentifier, validated.message);
    }
    const historyEntry = createHistoryEntry(deps.createIdentifier("historyEntry"), patch);
    const push = pushEntry(state.history, historyEntry, historyLimits);
    const allDiagnostics = [...diagnostics];
    let newHistory: DocumentHistory;
    let historyEntryIdentifier: string | undefined;
    if (!push.ok) {
      const decision = confirmOverflow({
        commandIdentifier: entry.descriptor.identifier,
        reason: push.reason,
        entryByteCost: historyEntry.byteCost,
      });
      if (decision === "cancel") {
        return reject(
          env.requestIdentifier,
          "CANCELLED",
          "overflow de histórico cancelado pelo host; nenhum efeito autoral.",
          currentRevision(),
        );
      }
      newHistory = applyWithoutEntry(state.history);
      allDiagnostics.push(
        diagnostic(
          "RESOURCE_LIMIT",
          "histórico no limite; mudança aplicada sem entrada de Undo por decisão do host.",
          "warning",
        ),
      );
    } else {
      newHistory = push.history;
      historyEntryIdentifier = historyEntry.identifier;
    }
    const previousRevision = snapshot.revision;
    const documentRevision = previousRevision + 1;
    state = {
      ...state,
      document: { document: validated.value, revision: documentRevision },
      history: newHistory,
      documentDirty: contentDirty(validated.value, state.savedCheckpoint?.digest),
    };
    const affected = patchAffected(patch);
    emitChangeSet(
      env.requestIdentifier,
      validated.value.identifier,
      previousRevision,
      documentRevision,
      affected,
      [...affected.categories, "historyChanged"],
      allDiagnostics,
    );
    const response = buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "applied",
      documentRevision,
      changedIdentifiers: affected.identifiers,
      output,
      diagnostics: allDiagnostics,
      ...(historyEntryIdentifier !== undefined ? { historyEntryIdentifier } : {}),
    });
    cache.store(clientIdentifier, env.requestIdentifier, fingerprint, state.generation, response);
    return response;
  }

  function commitHistory(
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    patch: DocumentPatch,
    history: DocumentHistory,
    output: JsonObject,
    diagnostics: readonly CommandDiagnostic[],
  ): CommandResponse {
    const snapshot = state.document;
    if (snapshot === null) {
      return internalError(env.requestIdentifier, "undo/redo sem documento ativo.");
    }
    const candidate = applyPatch(snapshot.document, patch);
    if (!candidate.success) {
      return internalError(env.requestIdentifier, candidate.message);
    }
    const validated = validateDocumentData(candidate.value);
    if (!validated.success) {
      return internalError(env.requestIdentifier, validated.message);
    }
    const previousRevision = snapshot.revision;
    const documentRevision = previousRevision + 1;
    state = {
      ...state,
      document: { document: validated.value, revision: documentRevision },
      history,
      documentDirty: contentDirty(validated.value, state.savedCheckpoint?.digest),
    };
    const affected = patchAffected(patch);
    emitChangeSet(
      env.requestIdentifier,
      validated.value.identifier,
      previousRevision,
      documentRevision,
      affected,
      [...affected.categories, "historyChanged"],
      diagnostics,
    );
    // Sanitização de seleção é session change separado, sem incremento autoral nem re-select.
    const sanitized = sanitizeSelection(
      state.session,
      validated.value.objects.map((object) => object.identifier),
    );
    if (selectionChanged(state.session, sanitized)) {
      const removed = state.session.orderedSelection.filter(
        (identifier) => !sanitized.orderedSelection.includes(identifier),
      );
      state = { ...state, session: sanitized };
      emitChangeSet(
        env.requestIdentifier,
        validated.value.identifier,
        documentRevision,
        documentRevision,
        {
          identifiers: removed,
          objectIdentifiers: removed,
          geometryIdentifiers: [],
          categories: ["selectionChanged"],
        },
        ["selectionChanged"],
        [],
      );
    }
    const response = buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "applied",
      documentRevision,
      changedIdentifiers: affected.identifiers,
      output,
      diagnostics,
    });
    cache.store(clientIdentifier, env.requestIdentifier, fingerprint, state.generation, response);
    return response;
  }

  /**
   * Lifecycle (project.create/open): substitui o documento após revalidar o target capturado
   * antes do staging e resolver a confirmação de dirty do host (nunca segurando lock no I/O).
   * create: revision 0, dirty true, sem checkpoint. open: revision salva do arquivo, dirty
   * false, checkpoint estabelecido. Nova geração + session; history e tokens de preview reset.
   * O evento documentOpened não incrementa revision (previous == current == revision carregada).
   */
  function commitLifecycle(
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    outcome: LifecycleOutcome,
    captured: CapturedTarget,
  ): CommandResponse {
    const validated = validateDocumentData(outcome.document);
    if (!validated.success) {
      return internalError(env.requestIdentifier, validated.message);
    }
    if (state.document !== null) {
      // Revalida target/revision/geração capturados antes do staging; conflito rejeita sem troca.
      const capturedIdentifier = captured?.identifier;
      const capturedRevision = captured?.revision;
      const capturedGeneration = captured?.generation;
      if (
        captured === null ||
        capturedIdentifier !== state.document.document.identifier ||
        capturedRevision !== state.document.revision ||
        capturedGeneration !== state.generation
      ) {
        return reject(
          env.requestIdentifier,
          "CONFLICT",
          "documento ativo mudou durante o staging; substituição abortada.",
          currentRevision(),
        );
      }
      if (
        state.documentDirty &&
        !confirmDirty({
          documentIdentifier: captured.identifier,
          documentRevision: captured.revision,
        })
      ) {
        return reject(
          env.requestIdentifier,
          "CANCELLED",
          "substituição de documento dirty não confirmada pelo host.",
          currentRevision(),
        );
      }
    }
    const generation = state.generation + 1;
    const documentIdentifier = validated.value.identifier;
    const revision = outcome.savedRevision ?? 0;
    const dirty = outcome.dirty ?? true;
    const savedCheckpoint: SavedCheckpoint | null =
      outcome.savedRevision !== undefined && outcome.checkpointDigest !== undefined
        ? {
            documentIdentifier,
            revision: outcome.savedRevision,
            digest: outcome.checkpointDigest,
          }
        : null;
    const session: EditorSessionData = {
      ...createEmptySession(deps.createIdentifier("session")),
      activeDocumentIdentifier: documentIdentifier,
    };
    state = {
      document: { document: validated.value, revision },
      documentDirty: dirty,
      session,
      history: createEmptyHistory(),
      generation,
      // Lifecycle descarta tokens de preview e reseta estado espacial para padrões da sessão.
      previews: emptyPreviewRegistry(),
      spatial: DEFAULT_SPATIAL_SESSION,
      savedCheckpoint,
    };
    emitChangeSet(
      env.requestIdentifier,
      documentIdentifier,
      revision,
      revision,
      {
        identifiers: [],
        objectIdentifiers: [],
        geometryIdentifiers: [],
        categories: ["documentOpened"],
      },
      ["documentOpened"],
      outcome.diagnostics,
    );
    const response = buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "applied",
      documentRevision: revision,
      output: outcome.output,
      diagnostics: outcome.diagnostics,
    });
    cache.store(clientIdentifier, env.requestIdentifier, fingerprint, generation, response);
    return response;
  }

  /**
   * Save (project.save): registra o checkpoint sem substituir o documento nem incrementar
   * revision. O target é capturado antes do I/O; se o documento foi substituído (geração/
   * identidade mudou durante o I/O) o checkpoint não é registrado (CONFLICT). Se apenas a
   * revision avançou durante o I/O, registra a revision salva e dirty permanece (conteúdo
   * corrente difere do digest salvo). `downloadInitiated` não confirma persistência: não
   * registra checkpoint, não limpa dirty e não emite evento `saved`. O evento `saved`
   * (confirmed) não avança revision (previous == current).
   */
  function commitCheckpoint(
    env: ValidatedEnvelope,
    clientIdentifier: string,
    fingerprint: string,
    outcome: CheckpointOutcome,
    captured: CapturedTarget,
  ): CommandResponse {
    const snapshot = state.document;
    if (snapshot === null) {
      return internalError(env.requestIdentifier, "save sem documento ativo.");
    }
    const capturedIdentifier = captured?.identifier;
    const capturedGeneration = captured?.generation;
    if (
      captured === null ||
      capturedIdentifier !== snapshot.document.identifier ||
      capturedGeneration !== state.generation
    ) {
      return reject(
        env.requestIdentifier,
        "CONFLICT",
        "documento ativo substituído durante o I/O de save; checkpoint não registrado.",
        currentRevision(),
      );
    }
    if (outcome.durability === "confirmed") {
      state = {
        ...state,
        // Dirty compara o conteúdo corrente com o digest do checkpoint recém-salvo.
        documentDirty: contentDirty(snapshot.document, outcome.contentDigest),
        savedCheckpoint: {
          documentIdentifier: snapshot.document.identifier,
          revision: outcome.savedRevision,
          digest: outcome.contentDigest,
        },
      };
      emitChangeSet(
        env.requestIdentifier,
        snapshot.document.identifier,
        snapshot.revision,
        snapshot.revision,
        {
          identifiers: [],
          objectIdentifiers: [],
          geometryIdentifiers: [],
          categories: ["saved"],
        },
        ["saved"],
        outcome.diagnostics,
      );
    }
    const response = buildResponse({
      requestIdentifier: env.requestIdentifier,
      status: "applied",
      documentRevision: currentRevision(),
      output: outcome.output,
      diagnostics: outcome.diagnostics,
    });
    cache.store(clientIdentifier, env.requestIdentifier, fingerprint, state.generation, response);
    return response;
  }

  function emitChangeSet(
    requestIdentifier: string,
    documentIdentifier: string,
    previousRevision: number,
    documentRevision: number,
    affected: PatchAffected,
    categories: readonly ChangeCategory[],
    diagnostics: readonly CommandDiagnostic[],
  ): void {
    const changeSet: ChangeSet = {
      eventIdentifier: deps.createIdentifier("event"),
      requestIdentifier,
      documentIdentifier,
      previousRevision,
      documentRevision,
      changedObjectIdentifiers: affected.objectIdentifiers,
      changedGeometryIdentifiers: affected.geometryIdentifiers,
      categories,
      diagnostics,
    };
    emitter.emit(changeSet);
  }

  function validateTarget(
    entry: RegisteredCommand,
    env: ValidatedEnvelope,
  ): CommandDiagnostic | null {
    const descriptor = entry.descriptor;
    // tool.begin (session) e project.save (external) exigem target/revision
    // (dispatcher-and-transactions §Pipeline 3; foundation-semantics §Regras por ação).
    const requiresTargetRevision =
      descriptor.kind === "command" &&
      ((descriptor.scope === "document" &&
        descriptor.identifier !== "project.create" &&
        descriptor.identifier !== "project.open") ||
        descriptor.identifier === "tool.begin" ||
        descriptor.identifier === "project.save");
    if (requiresTargetRevision) {
      if (env.documentIdentifier === undefined) {
        return diagnostic(
          "INVALID_INPUT",
          "mutação de documento exige documentIdentifier.",
          "error",
          "/documentIdentifier",
        );
      }
      if (env.expectedRevision === undefined) {
        return diagnostic(
          "INVALID_INPUT",
          "mutação de documento exige expectedRevision.",
          "error",
          "/expectedRevision",
        );
      }
      if (state.document === null) {
        return diagnostic("NOT_AVAILABLE", "nenhum documento aberto para a mutação.");
      }
      if (env.documentIdentifier !== state.document.document.identifier) {
        return diagnostic(
          "CONFLICT",
          "documentIdentifier não corresponde ao documento ativo.",
          "error",
          "/documentIdentifier",
        );
      }
      if (env.expectedRevision !== state.document.revision) {
        return diagnostic(
          "STALE_REVISION",
          `expectedRevision ${env.expectedRevision} obsoleta; revisão corrente ${state.document.revision}.`,
          "error",
          "/expectedRevision",
        );
      }
    }
    // project.open: sem documento anterior não exige target; com documento ativo,
    // documentIdentifier/expectedRevision capturam a origem e são conferidos quando presentes.
    if (descriptor.identifier === "project.open" && state.document !== null) {
      if (
        env.documentIdentifier !== undefined &&
        env.documentIdentifier !== state.document.document.identifier
      ) {
        return diagnostic(
          "CONFLICT",
          "documentIdentifier não corresponde ao documento ativo.",
          "error",
          "/documentIdentifier",
        );
      }
      if (env.expectedRevision !== undefined && env.expectedRevision !== state.document.revision) {
        return diagnostic(
          "STALE_REVISION",
          `expectedRevision ${env.expectedRevision} obsoleta; revisão corrente ${state.document.revision}.`,
          "error",
          "/expectedRevision",
        );
      }
    }
    if (
      (descriptor.kind === "query" || descriptor.scope === "session") &&
      env.documentIdentifier !== undefined
    ) {
      if (env.documentIdentifier !== state.document?.document.identifier) {
        return diagnostic(
          "CONFLICT",
          "documentIdentifier não corresponde ao documento ativo.",
          "error",
          "/documentIdentifier",
        );
      }
    }
    return null;
  }

  function reject(
    requestIdentifier: string,
    code: DiagnosticCode,
    message: string,
    documentRevision: number | null,
  ): CommandResponse {
    return buildResponse({
      requestIdentifier,
      status: "rejected",
      documentRevision,
      diagnostics: [diagnostic(code, message)],
    });
  }

  function internalError(requestIdentifier: string, message: string): CommandResponse {
    return buildResponse({
      requestIdentifier,
      status: "rejected",
      documentRevision: currentRevision(),
      diagnostics: [diagnostic("INTERNAL_ERROR", message)],
    });
  }

  return { dispatch, dispatchAsync, readState: () => state };
}

interface PatchAffected {
  readonly identifiers: readonly string[];
  readonly objectIdentifiers: readonly string[];
  readonly geometryIdentifiers: readonly string[];
  readonly categories: readonly ChangeCategory[];
}

function patchAffected(patch: DocumentPatch): PatchAffected {
  if (patch.kind === "addObjectWithGeometry") {
    return {
      identifiers: [patch.object.identifier, patch.geometry.identifier],
      objectIdentifiers: [patch.object.identifier],
      geometryIdentifiers: [patch.geometry.identifier],
      categories: ["objectAdded", "resourceChanged"],
    };
  }
  if (patch.kind === "removeObjectWithGeometry") {
    return {
      identifiers: [patch.objectIdentifier, patch.geometryIdentifier],
      objectIdentifiers: [patch.objectIdentifier],
      geometryIdentifiers: [patch.geometryIdentifier],
      categories: ["resourceChanged"],
    };
  }
  if (patch.kind === "replaceGeometry") {
    return {
      identifiers: [patch.geometryIdentifier],
      objectIdentifiers: [],
      geometryIdentifiers: [patch.geometryIdentifier],
      categories: ["geometryChanged", "resourceChanged"],
    };
  }
  return {
    identifiers: [patch.objectIdentifier],
    objectIdentifiers: [patch.objectIdentifier],
    geometryIdentifiers: [],
    categories: ["transformChanged"],
  };
}

function selectionChanged(before: EditorSessionData, after: EditorSessionData): boolean {
  return (
    before.activeElementIdentifier !== after.activeElementIdentifier ||
    before.orderedSelection.length !== after.orderedSelection.length ||
    before.orderedSelection.some(
      (identifier, index) => identifier !== after.orderedSelection[index],
    )
  );
}

function hasCapabilities(granted: readonly string[], required: readonly string[]): boolean {
  return required.every((capability) => granted.includes(capability));
}

function recoverRequestId(envelope: unknown): string | null {
  return isRecord(envelope) && typeof envelope.requestIdentifier === "string"
    ? envelope.requestIdentifier
    : null;
}

function diagnostic(
  code: DiagnosticCode,
  message: string,
  severity: CommandDiagnostic["severity"] = "error",
  fieldPath?: string,
): CommandDiagnostic {
  return {
    code,
    severity,
    message,
    relatedIdentifiers: [],
    ...(fieldPath !== undefined ? { fieldPath } : {}),
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "erro desconhecido";
}

/** JSON.stringify devolve undefined para undefined/function/symbol; tipo honesto p/ guarda. */
function serializeRequest(request: unknown): string | undefined {
  try {
    return JSON.stringify(request);
  } catch {
    return undefined;
  }
}

/** Primeiro inteiro não seguro (isInteger && !isSafeInteger) em profundidade; null se nenhum. */
function findUnsafeInteger(value: unknown, pointer: string): string | null {
  if (typeof value === "number") {
    return Number.isInteger(value) && !Number.isSafeInteger(value) ? pointer : null;
  }
  if (Array.isArray(value)) {
    for (const [index, element] of value.entries()) {
      const found = findUnsafeInteger(element, `${pointer}/${index}`);
      if (found !== null) {
        return found;
      }
    }
    return null;
  }
  if (isRecord(value)) {
    for (const [key, element] of Object.entries(value)) {
      const found = findUnsafeInteger(element, `${pointer}/${escapePointerToken(key)}`);
      if (found !== null) {
        return found;
      }
    }
  }
  return null;
}

type ParseResult =
  | { readonly ok: true; readonly envelope: unknown }
  | { readonly ok: false; readonly response: CommandResponse };

function parseWithinCap(request: unknown, cap: number): ParseResult {
  if (typeof request === "string" || request instanceof Uint8Array) {
    const bytes = typeof request === "string" ? new TextEncoder().encode(request) : request;
    if (bytes.length > cap) {
      return {
        ok: false,
        response: buildResponse({
          requestIdentifier: null,
          status: "rejected",
          documentRevision: null,
          diagnostics: [
            diagnostic("RESOURCE_LIMIT", `request excede o cap de ${cap} bytes antes do parse.`),
          ],
        }),
      };
    }
    try {
      const text = typeof request === "string" ? request : new TextDecoder().decode(request);
      return { ok: true, envelope: JSON.parse(text) };
    } catch {
      return {
        ok: false,
        response: buildResponse({
          requestIdentifier: null,
          status: "rejected",
          documentRevision: null,
          diagnostics: [diagnostic("INVALID_INPUT", "JSON malformado no request.")],
        }),
      };
    }
  }
  const serialized = serializeRequest(request);
  if (serialized === undefined) {
    return {
      ok: false,
      response: buildResponse({
        requestIdentifier: null,
        status: "rejected",
        documentRevision: null,
        diagnostics: [diagnostic("INVALID_INPUT", "request não serializável como JSON.")],
      }),
    };
  }
  if (new TextEncoder().encode(serialized).length > cap) {
    return {
      ok: false,
      response: buildResponse({
        requestIdentifier: recoverRequestId(request),
        status: "rejected",
        documentRevision: null,
        diagnostics: [
          diagnostic("RESOURCE_LIMIT", `request excede o cap de ${cap} bytes antes da execução.`),
        ],
      }),
    };
  }
  return { ok: true, envelope: request };
}

/** Monta response, valida contra o envelope e só então emite; falha → INTERNAL_ERROR válido. */
function buildResponse(draft: {
  requestIdentifier: string | null;
  status: CommandResponse["status"];
  documentRevision: number | null;
  changedIdentifiers?: readonly string[];
  diagnostics?: readonly CommandDiagnostic[];
  output?: JsonObject;
  historyEntryIdentifier?: string;
}): CommandResponse {
  const response: CommandResponse = {
    requestIdentifier: draft.requestIdentifier,
    status: draft.status,
    documentRevision: draft.documentRevision,
    changedIdentifiers: draft.changedIdentifiers ?? [],
    diagnostics: draft.diagnostics ?? [],
    ...(draft.output !== undefined ? { output: draft.output } : {}),
    ...(draft.historyEntryIdentifier !== undefined
      ? { historyEntryIdentifier: draft.historyEntryIdentifier }
      : {}),
  };
  if (!validateEnvelopeResponse(response).success) {
    return {
      requestIdentifier: draft.requestIdentifier,
      status: "rejected",
      documentRevision: null,
      changedIdentifiers: [],
      diagnostics: [diagnostic("INTERNAL_ERROR", "response inválida gerada pelo pipeline.")],
    };
  }
  return response;
}
