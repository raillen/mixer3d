import type { CommandDiagnostic } from "../application/commands/command-validation.ts";
import type { JsonObject } from "../application/commands/command-descriptor.ts";
import type { ChangeSet } from "../application/events/change-set.ts";
import type { CommandDispatcher } from "../application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../application/transactions/command-response.ts";
import {
  parseHistory,
  parseInspectedObject,
  parseMeasurement,
  parseObjectList,
  parseProjectSummary,
  parseSelection,
  parseTransform,
  parseView,
  type HistoryView,
  type InspectedObject,
  type ProjectSummaryView,
  type SelectionView,
  type MeasurementView,
  type TransformView,
  type ViewView,
} from "./editor-read-model.ts";
import { DEFAULT_VIEW } from "../editor/sessions/editor-session.ts";
import { choosePick } from "../editor/sessions/pick-policy.ts";

/**
 * Controller da interface (MIX-010): TODA ação semântica passa pelo mesmo
 * dispatcher do CLI/MCP (command-first); leituras via queries registradas.
 * Estado de UI é projeção descartável — nunca uma segunda fonte autoral.
 * Pickers de arquivo são capabilities do host injetadas pelo composition root;
 * o controller só despacha project.save/open com o resourceIdentifier opaco.
 */
export interface EditorUiState {
  readonly document: ProjectSummaryView | null;
  readonly revision: number | null;
  readonly objects: readonly InspectedObject[];
  readonly selection: SelectionView;
  readonly history: HistoryView;
  readonly view: ViewView;
  /** Medida do objeto ativo (e distância ao outro selecionado, se houver). */
  readonly measurement: MeasurementView | null;
  readonly statusMessage: string;
  readonly diagnostics: readonly CommandDiagnostic[];
  readonly busy: boolean;
  readonly lastSaveDurability: "confirmed" | "downloadInitiated" | null;
}

export interface EditorControllerDependencies {
  readonly dispatcher: CommandDispatcher;
  readonly clientIdentifier: string;
  readonly prepareSaveTarget: (suggestedName: string) => Promise<string | null>;
  readonly prepareOpenTarget: () => Promise<string | null>;
  readonly createRequestIdentifier: () => string;
}

export interface EditorController {
  getState(): EditorUiState;
  subscribe(listener: (state: EditorUiState) => void): () => void;
  createProject(name: string, units: "meters" | "generic"): void;
  openProject(): Promise<void>;
  saveProject(): Promise<void>;
  createPrimitive(name: string, recipe: JsonObject): void;
  selectObject(objectIdentifier: string): void;
  /** Adiciona ou remove da seleção (Shift/Ctrl). */
  toggleSelection(objectIdentifier: string): void;
  pickAt(
    hits: readonly { readonly identifier: string }[],
    modifiers: { readonly additive: boolean; readonly repeated: boolean },
  ): void;
  setView(change: Partial<ViewView>): void;
  frameView(objectIdentifiers: readonly string[]): void;
  /** Preview do gizmo: tool.begin/update/commit/cancel pelo dispatcher. */
  beginDrag(objectIdentifier: string): void;
  updateDrag(transform: TransformView): void;
  endDrag(): void;
  cancelDrag(): void;
  clearSelection(): void;
  applyTransform(objectIdentifier: string, transform: TransformView): void;
  undo(): void;
  redo(): void;
  reportDiagnostic(diagnostic: CommandDiagnostic): void;
  handleChangeSet(changeSet: ChangeSet): void;
}

export type UiAction =
  | "createProject"
  | "openProject"
  | "saveProject"
  | "createPrimitive"
  | "applyTransform"
  | "undo"
  | "redo";

export interface ActionAvailability {
  readonly enabled: boolean;
  readonly reason: string;
}

/** Availability com motivo explícito (disabled explica precondição; tooltip não é o único canal). */
export function getAvailability(
  state: EditorUiState,
): Readonly<Record<UiAction, ActionAvailability>> {
  const busy: ActionAvailability = { enabled: false, reason: "Operação em andamento; aguarde." };
  if (state.busy) {
    return {
      createProject: busy,
      openProject: busy,
      saveProject: busy,
      createPrimitive: busy,
      applyTransform: busy,
      undo: busy,
      redo: busy,
    };
  }
  const noProject: ActionAvailability = {
    enabled: false,
    reason: "Crie ou abra um projeto primeiro.",
  };
  const hasDocument = state.document !== null;
  const activeObject =
    state.objects.find((object) => object.identifier === state.selection.activeObjectIdentifier) ??
    null;
  const transformAvailability: ActionAvailability = !hasDocument
    ? noProject
    : activeObject === null
      ? { enabled: false, reason: "Selecione um objeto no outliner." }
      : activeObject.locked
        ? { enabled: false, reason: "Objeto bloqueado (locked); transform negado." }
        : { enabled: true, reason: "" };
  return {
    createProject: { enabled: true, reason: "" },
    openProject: { enabled: true, reason: "" },
    saveProject: hasDocument ? { enabled: true, reason: "" } : noProject,
    createPrimitive: hasDocument ? { enabled: true, reason: "" } : noProject,
    applyTransform: transformAvailability,
    undo: state.history.canUndo
      ? { enabled: true, reason: "" }
      : { enabled: false, reason: "Nenhuma entrada para desfazer." },
    redo: state.history.canRedo
      ? { enabled: true, reason: "" }
      : { enabled: false, reason: "Nenhuma entrada para refazer." },
  };
}

/** Página máxima de object.list (schema canônico); acima disso a lista é truncada com aviso. */
const OBJECT_LIST_LIMIT = 500;
const DIAGNOSTIC_DISPLAY_CAP = 50;

const INITIAL_STATE: EditorUiState = {
  document: null,
  revision: null,
  objects: [],
  selection: { objectIdentifiers: [], activeObjectIdentifier: null },
  history: { undoCount: 0, redoCount: 0, canUndo: false, canRedo: false },
  view: DEFAULT_VIEW,
  measurement: null,
  statusMessage: "Nenhum projeto aberto. Crie ou abra um projeto.",
  diagnostics: [],
  busy: false,
  lastSaveDurability: null,
};

export function createEditorController(deps: EditorControllerDependencies): EditorController {
  let state: EditorUiState = INITIAL_STATE;
  const listeners = new Set<(state: EditorUiState) => void>();
  let actionDepth = 0;
  let preview: { readonly identifier: string; rejected: boolean } | null = null;

  function publish(next: EditorUiState): void {
    state = next;
    for (const listener of listeners) {
      listener(state);
    }
  }

  function patch(partial: Partial<EditorUiState>): void {
    publish({ ...state, ...partial });
  }

  function buildRequest(commandIdentifier: string, args: JsonObject, withTarget: boolean): unknown {
    const request: Record<string, unknown> = {
      commandIdentifier,
      schemaVersion: 1,
      requestIdentifier: deps.createRequestIdentifier(),
      arguments: args,
    };
    if (withTarget && state.document !== null && state.revision !== null) {
      request.documentIdentifier = state.document.documentIdentifier;
      request.expectedRevision = state.revision;
    }
    return request;
  }

  function dispatchQuery(commandIdentifier: string, args: JsonObject): CommandResponse {
    return deps.dispatcher.dispatch(
      deps.clientIdentifier,
      buildRequest(commandIdentifier, args, false),
    );
  }

  /** Re-projeta o read model via queries registradas (nunca lê o writer diretamente). */
  function refresh(): void {
    const summaryResponse = dispatchQuery("project.getSummary", {});
    const document =
      summaryResponse.status === "ok" && summaryResponse.output !== undefined
        ? parseProjectSummary(summaryResponse.output)
        : null;
    const revision = document !== null ? summaryResponse.documentRevision : null;
    const objects: InspectedObject[] = [];
    const extraDiagnostics: CommandDiagnostic[] = [];
    if (document !== null) {
      const listResponse = dispatchQuery("object.list", { offset: 0, limit: OBJECT_LIST_LIMIT });
      const list =
        listResponse.status === "ok" && listResponse.output !== undefined
          ? parseObjectList(listResponse.output)
          : null;
      if (list === null) {
        extraDiagnostics.push(
          hostDiagnostic("INTERNAL_ERROR", "read model object.list inesperado."),
        );
      } else {
        if (list.total > list.identifiers.length) {
          extraDiagnostics.push(
            hostDiagnostic(
              "RESOURCE_LIMIT",
              `outliner truncado em ${OBJECT_LIST_LIMIT} de ${list.total} objetos.`,
              "warning",
            ),
          );
        }
        for (const identifier of list.identifiers) {
          const inspectResponse = dispatchQuery("object.inspect", { objectIdentifier: identifier });
          const inspected =
            inspectResponse.status === "ok" && inspectResponse.output !== undefined
              ? parseInspectedObject(inspectResponse.output)
              : null;
          if (inspected === null) {
            extraDiagnostics.push(
              hostDiagnostic(
                "INTERNAL_ERROR",
                `read model object.inspect inesperado para "${identifier}".`,
              ),
            );
          } else {
            objects.push(inspected);
          }
        }
      }
    }
    const selectionResponse = dispatchQuery("selection.get", {});
    const selection =
      selectionResponse.status === "ok" && selectionResponse.output !== undefined
        ? parseSelection(selectionResponse.output)
        : null;
    const historyResponse = dispatchQuery("history.get", {});
    const history =
      historyResponse.status === "ok" && historyResponse.output !== undefined
        ? parseHistory(historyResponse.output)
        : null;
    const currentSelection = selection ?? INITIAL_STATE.selection;
    patch({
      document,
      revision,
      objects,
      view: readView() ?? INITIAL_STATE.view,
      measurement: readMeasurement(currentSelection),
      selection: currentSelection,
      history: history ?? INITIAL_STATE.history,
      diagnostics: [...state.diagnostics, ...extraDiagnostics].slice(-DIAGNOSTIC_DISPLAY_CAP),
    });
  }

  function readView(): ViewView | null {
    const response = dispatchQuery("view.get", {});
    return response.status === "ok" && response.output !== undefined
      ? parseView(response.output)
      : null;
  }

  function readMeasurement(selection: SelectionView): MeasurementView | null {
    const active = selection.activeObjectIdentifier;
    if (active === null) {
      return null;
    }
    const other = selection.objectIdentifiers.find((identifier) => identifier !== active);
    const response = dispatchQuery("object.measure", {
      objectIdentifier: active,
      ...(other === undefined ? {} : { otherObjectIdentifier: other }),
    });
    return response.status === "ok" && response.output !== undefined
      ? parseMeasurement(response.output)
      : null;
  }

  function dispatchSession(
    commandIdentifier: string,
    args: JsonObject,
    withTarget = false,
  ): CommandResponse {
    return deps.dispatcher.dispatch(
      deps.clientIdentifier,
      buildRequest(commandIdentifier, args, withTarget),
    );
  }

  /** Câmera/shading/ferramenta: só re-projeta a view, sem ruído no status. */
  function runViewAction(commandIdentifier: string, args: JsonObject): void {
    const response = dispatchSession(commandIdentifier, args);
    if (response.status === "rejected") {
      publishOutcome(response, "");
      return;
    }
    patch({ view: readView() ?? state.view });
  }

  function select(objectIdentifiers: readonly string[], active: string | null): void {
    runSyncAction(
      "selection.set",
      { objectIdentifiers: [...objectIdentifiers], activeObjectIdentifier: active },
      false,
      active === null ? "Seleção limpa." : "Seleção atualizada.",
    );
  }

  function toggle(objectIdentifier: string): void {
    const current = state.selection.objectIdentifiers;
    const next = current.includes(objectIdentifier)
      ? current.filter((identifier) => identifier !== objectIdentifier)
      : [...current, objectIdentifier];
    select(next, next.includes(objectIdentifier) ? objectIdentifier : (next.at(-1) ?? null));
  }

  function publishOutcome(response: CommandResponse, appliedMessage: string): void {
    const firstDiagnostic = response.diagnostics[0];
    // F02: merge (não replace) — warnings do refresh (ex.: truncamento do outliner)
    // sobrevivem ao outcome da ação; Problems é persistente por contrato.
    const diagnostics = [...state.diagnostics, ...response.diagnostics].slice(
      -DIAGNOSTIC_DISPLAY_CAP,
    );
    if (response.status === "rejected" && firstDiagnostic?.code === "CANCELLED") {
      patch({ statusMessage: "Ação cancelada.", diagnostics, busy: false });
      return;
    }
    const statusMessage =
      response.status === "applied" || response.status === "ok"
        ? appliedMessage
        : response.status === "noChange"
          ? "Sem alteração (no-op); histórico intacto."
          : response.status === "cancelled"
            ? "Ação cancelada."
            : `Ação rejeitada (${firstDiagnostic?.code ?? "ERRO"}): ${firstDiagnostic?.message ?? "sem diagnóstico."}`;
    patch({ statusMessage, diagnostics, busy: false });
  }

  function runSyncAction(
    commandIdentifier: string,
    args: JsonObject,
    withTarget: boolean,
    appliedMessage: string,
  ): void {
    if (state.busy) {
      return;
    }
    actionDepth += 1;
    let response: CommandResponse;
    try {
      response = deps.dispatcher.dispatch(
        deps.clientIdentifier,
        buildRequest(commandIdentifier, args, withTarget),
      );
    } finally {
      actionDepth -= 1;
    }
    refresh();
    publishOutcome(response, appliedMessage);
  }

  return {
    getState: () => state,
    subscribe(listener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    createProject(name, units): void {
      runSyncAction("project.create", { name, units }, false, `Projeto "${name}" criado.`);
    },
    createPrimitive(name, recipe): void {
      runSyncAction(
        "object.createPrimitive",
        { ...recipe, name },
        true,
        `"${name}" criado na origem.`,
      );
    },
    selectObject(objectIdentifier): void {
      select([objectIdentifier], objectIdentifier);
    },
    toggleSelection: toggle,
    clearSelection(): void {
      select([], null);
    },
    pickAt(hits, modifiers): void {
      const picked = choosePick({
        hits,
        activeIdentifier: state.selection.activeObjectIdentifier,
        // Shift/Ctrl adiciona em vez de ciclar: o gesto já tem outro significado.
        repeated: modifiers.repeated && !modifiers.additive,
      });
      if (picked === null) {
        if (!modifiers.additive && state.selection.objectIdentifiers.length > 0) {
          select([], null);
        }
      } else if (modifiers.additive) {
        toggle(picked);
      } else {
        select([picked], picked);
      }
    },
    setView(change): void {
      runViewAction("view.set", {
        ...(change.camera === undefined
          ? {}
          : {
              camera: {
                position: [...change.camera.position],
                target: [...change.camera.target],
                projection: change.camera.projection,
              },
            }),
        ...(change.shading === undefined ? {} : { shading: change.shading }),
        ...(change.tool === undefined ? {} : { tool: change.tool }),
      });
    },
    frameView(objectIdentifiers): void {
      runViewAction("view.frame", { objectIdentifiers: [...objectIdentifiers] });
    },
    beginDrag(objectIdentifier): void {
      const response = dispatchSession(
        "tool.begin",
        { operationIdentifier: "object.transform", objectIdentifier },
        true,
      );
      const identifier = response.output?.previewIdentifier;
      if (typeof identifier === "string") {
        preview = { identifier, rejected: false };
      } else {
        preview = null;
        publishOutcome(response, "");
      }
    },
    updateDrag(transform): void {
      if (preview === null) {
        return;
      }
      const response = dispatchSession("tool.update", {
        previewIdentifier: preview.identifier,
        transform: {
          translation: [...transform.translation],
          rotation: [...transform.rotation],
          scale: [...transform.scale],
        },
      });
      preview.rejected = response.status === "rejected";
      const proposed = parseTransform(response.output?.proposedTransform);
      patch({
        statusMessage:
          proposed === null
            ? `Preview inválido: ${response.diagnostics[0]?.message ?? "rejeitado."}`
            : `Preview — posição [${proposed.translation.map(round).join(", ")}], escala [${proposed.scale.map(round).join(", ")}]. Esc cancela.`,
      });
    },
    endDrag(): void {
      if (preview === null) {
        return;
      }
      // Último update rejeitado: commitar aplicaria um valor diferente do exibido.
      if (preview.rejected) {
        this.cancelDrag();
        return;
      }
      const { identifier } = preview;
      preview = null;
      runSyncAction("tool.commit", { previewIdentifier: identifier }, true, "Transform aplicado.");
    },
    cancelDrag(): void {
      if (preview === null) {
        return;
      }
      const { identifier } = preview;
      preview = null;
      runSyncAction(
        "tool.cancel",
        { previewIdentifier: identifier },
        false,
        "Preview cancelado; documento intacto.",
      );
    },
    applyTransform(objectIdentifier, transform): void {
      runSyncAction(
        "object.transform",
        {
          objectIdentifier,
          transform: {
            translation: [...transform.translation],
            rotation: [...transform.rotation],
            scale: [...transform.scale],
          },
        },
        true,
        "Transform aplicado.",
      );
    },
    undo(): void {
      runSyncAction("history.undo", {}, true, "Desfeito.");
    },
    redo(): void {
      runSyncAction("history.redo", {}, true, "Refeito.");
    },
    async saveProject(): Promise<void> {
      if (state.busy || state.document === null) {
        return;
      }
      patch({ busy: true, statusMessage: "Preparando o save…" });
      let resourceIdentifier: string | null;
      try {
        resourceIdentifier = await deps.prepareSaveTarget(state.document.name);
      } catch (error) {
        patch({
          busy: false,
          statusMessage: "Falha ao preparar o save.",
          diagnostics: [hostDiagnostic("IO_ERROR", errorMessage(error))],
        });
        return;
      }
      if (resourceIdentifier === null) {
        patch({ busy: false, statusMessage: "Save cancelado." });
        return;
      }
      patch({ statusMessage: "Salvando…" });
      actionDepth += 1;
      let response: CommandResponse;
      try {
        response = await deps.dispatcher.dispatchAsync(
          deps.clientIdentifier,
          buildRequest("project.save", { resourceIdentifier }, true),
        );
      } finally {
        actionDepth -= 1;
      }
      refresh();
      const durability =
        response.status === "applied" && response.output !== undefined
          ? response.output.durability
          : null;
      if (durability === "downloadInitiated") {
        patch({ lastSaveDurability: "downloadInitiated" });
        publishOutcome(
          response,
          "Download iniciado — gravação NÃO confirmada; o projeto continua não salvo.",
        );
        return;
      }
      if (durability === "confirmed") {
        patch({ lastSaveDurability: "confirmed" });
      }
      publishOutcome(response, "Projeto salvo — gravação confirmada.");
    },
    async openProject(): Promise<void> {
      if (state.busy) {
        return;
      }
      patch({ busy: true, statusMessage: "Escolha o arquivo .mixer3d…" });
      let resourceIdentifier: string | null;
      try {
        resourceIdentifier = await deps.prepareOpenTarget();
      } catch (error) {
        patch({
          busy: false,
          statusMessage: "Falha ao preparar a abertura.",
          diagnostics: [hostDiagnostic("IO_ERROR", errorMessage(error))],
        });
        return;
      }
      if (resourceIdentifier === null) {
        patch({ busy: false, statusMessage: "Abertura cancelada." });
        return;
      }
      patch({ statusMessage: "Abrindo…" });
      actionDepth += 1;
      let response: CommandResponse;
      try {
        response = await deps.dispatcher.dispatchAsync(
          deps.clientIdentifier,
          buildRequest("project.open", { resourceIdentifier }, true),
        );
      } finally {
        actionDepth -= 1;
      }
      refresh();
      if (response.status === "applied") {
        patch({ lastSaveDurability: null });
      }
      publishOutcome(response, "Projeto aberto.");
    },
    reportDiagnostic(diagnostic): void {
      patch({ diagnostics: [...state.diagnostics, diagnostic].slice(-DIAGNOSTIC_DISPLAY_CAP) });
    },
    handleChangeSet(): void {
      // Eventos dentro de uma ação já são cobertos pelo refresh pós-resposta;
      // eventos fora de ação (outra origem) re-projetam o read model.
      if (actionDepth === 0) {
        refresh();
      }
    },
  };
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function hostDiagnostic(
  code: CommandDiagnostic["code"],
  message: string,
  severity: CommandDiagnostic["severity"] = "error",
): CommandDiagnostic {
  return { code, severity, message, relatedIdentifiers: [] };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "erro desconhecido";
}
