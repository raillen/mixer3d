import catalog from "../../../docs/10-contracts/foundation-commands.json";
import { getProjectSummary } from "../queries/get-project-summary.ts";
import { getSelection } from "../queries/get-selection.ts";
import { inspectObject } from "../queries/inspect-object.ts";
import { listObjects } from "../queries/list-objects.ts";
import { compareByIdentifier } from "../queries/object-projection.ts";
import type { QueryHandler } from "../queries/query-handler.ts";
import { validateGeometry } from "../queries/validate-geometry.ts";
import { getView } from "../queries/get-view.ts";
import { getMeshTopology } from "../queries/get-mesh-topology.ts";
import { measureObject } from "../queries/measure-object.ts";
import { findSnapCandidateQuery, getSnapState } from "../queries/snap-query.ts";
import { frameView, setView } from "./handlers/view.ts";
import { readCatalogDescriptors, type CommandDescriptor } from "./command-descriptor.ts";
import {
  compileDescriptorSchemas,
  type CommandDiagnostic,
  type CompiledDescriptorSchemas,
} from "./command-validation.ts";
import type { AsyncMutationHandler, MutationHandler } from "./handlers/mutation-handler.ts";
import { createProject } from "./handlers/create-project.ts";
import { createPrimitive } from "./handlers/create-primitive.ts";
import { convertToEditableMesh } from "./handlers/convert-to-editable-mesh.ts";
import {
  bevelEdges,
  bridge,
  deleteElements,
  extrudeFaces,
  insetFaces,
  loopCut,
  mergeVertices,
  splitFace,
} from "./handlers/mesh-operators.ts";
import { configureSnap, setWorkplane } from "./handlers/snap-workplane.ts";
import { transformObject } from "./handlers/transform-object.ts";
import { undoHistory, redoHistory } from "./handlers/history-undo-redo.ts";
import { setSelection } from "./handlers/set-selection.ts";
import {
  beginTransformPreview,
  updateTransformPreview,
  cancelTransformPreview,
  commitTransformPreview,
} from "./handlers/tool-preview.ts";
import { getHistory } from "../queries/get-history.ts";
import { createProjectSaveHandler } from "./handlers/project-save.ts";
import { createProjectOpenHandler } from "./handlers/project-open.ts";
import type { ProjectStorage } from "../../infrastructure/storage/project-storage.ts";
import type { Sha256Port } from "../../infrastructure/storage/sha256-port.ts";

/** v0.1: "authoring" cria entrada de Undo; "none" cobre queries, sessão, lifecycle e externos. */
export type UndoPolicy = "none" | "authoring";

export type HandlerAvailability = "available" | "planned";

/** Ligação explícita descriptor↔handler (G4); available ⟺ handler presente. */
export interface HandlerBinding {
  readonly availability: HandlerAvailability;
  readonly undoPolicy: UndoPolicy;
  readonly handler: QueryHandler | MutationHandler | AsyncMutationHandler | null;
  /**
   * Comando de I/O externo assíncrono (project.save/open): exige `dispatchAsync`; a entrada
   * síncrona rejeita sem executar o handler (nenhum efeito colateral vazado). Opcional:
   * handlers síncronos omitem (default false).
   */
  readonly requiresAsyncDispatch?: boolean;
}

export interface RegisteredCommand {
  readonly descriptor: CommandDescriptor;
  readonly binding: HandlerBinding;
  readonly schemas: CompiledDescriptorSchemas;
}

export type RegistrationRejectionReason =
  | "duplicateIdentifier"
  | "conflictingDescriptor"
  | "invalidDescriptor"
  | "invalidBinding"
  | "invalidSchema"
  | "unresolvedReference";

export type RegistrationResult =
  | { readonly success: true; readonly value: RegisteredCommand }
  | {
      readonly success: false;
      readonly reason: RegistrationRejectionReason;
      readonly message: string;
      readonly diagnostics: readonly CommandDiagnostic[];
    };

export interface CommandRegistry {
  readonly register: (descriptor: CommandDescriptor, binding: HandlerBinding) => RegistrationResult;
  /** Resolução para dispatch/inspeção; entradas planned são inspecionáveis, nunca anunciadas. */
  readonly resolve: (commandIdentifier: string) => RegisteredCommand | null;
  /** Discovery ordenado por identifier (code unit), somente handlers disponíveis (F-05). */
  readonly listAvailable: () => readonly RegisteredCommand[];
}

/**
 * Composição explícita do host (sem singleton global). Keyed por identifier+schemaVersion;
 * a regra de conflito G5 torna o identifier único na v0.1: mesmo identifier com kind ou
 * schemaVersion divergente é conflito, e registro repetido é duplicata.
 */
export function createCommandRegistry(): CommandRegistry {
  const entries = new Map<string, RegisteredCommand>();

  function register(descriptor: CommandDescriptor, binding: HandlerBinding): RegistrationResult {
    if (descriptor.identifier.length === 0) {
      return rejection("invalidDescriptor", "identifier deve ser string não vazia.");
    }
    if (!Number.isSafeInteger(descriptor.schemaVersion) || descriptor.schemaVersion < 1) {
      return rejection("invalidDescriptor", "schemaVersion deve ser inteiro seguro >= 1.");
    }
    if ((binding.availability === "available") !== (binding.handler !== null)) {
      return rejection(
        "invalidBinding",
        "availability available exige handler; planned exige handler null.",
      );
    }
    const existing = entries.get(descriptor.identifier);
    if (existing !== undefined) {
      const conflicts =
        existing.descriptor.kind !== descriptor.kind ||
        existing.descriptor.schemaVersion !== descriptor.schemaVersion;
      return rejection(
        conflicts ? "conflictingDescriptor" : "duplicateIdentifier",
        conflicts
          ? `identifier "${descriptor.identifier}" já registrado com kind/schemaVersion divergente.`
          : `identifier "${descriptor.identifier}" já registrado.`,
      );
    }
    const compilation = compileDescriptorSchemas(descriptor);
    if (!compilation.success) {
      return {
        success: false,
        reason: compilation.reason,
        message: `schemas do descriptor "${descriptor.identifier}" rejeitados: ${compilation.reason}.`,
        diagnostics: compilation.diagnostics,
      };
    }
    const entry: RegisteredCommand = Object.freeze({
      descriptor,
      // Cópia congelada: o binding do caller não é mutado (ownership do registry).
      binding: Object.freeze({ ...binding }),
      schemas: compilation.value,
    });
    entries.set(descriptor.identifier, entry);
    return { success: true, value: entry };
  }

  return {
    register,
    resolve(commandIdentifier) {
      return entries.get(commandIdentifier) ?? null;
    },
    listAvailable() {
      return [...entries.values()]
        .filter((entry) => entry.binding.availability === "available")
        .sort((left, right) => compareByIdentifier(left.descriptor, right.descriptor));
    },
  };
}

function rejection(reason: RegistrationRejectionReason, message: string): RegistrationResult {
  return { success: false, reason, message, diagnostics: [] };
}

function plannedBinding(undoPolicy: UndoPolicy): HandlerBinding {
  return { availability: "planned", undoPolicy, handler: null };
}

/**
 * Bindings explícitos da fundação v0.1 (D-M4-2): cinco queries read-only disponíveis;
 * history.get e as 12 mutações permanecem planned sem handler até MIX-005/006.
 * undoPolicy "authoring" apenas onde a operação cria entrada de Undo autoral.
 */
const FOUNDATION_BINDINGS: Readonly<Record<string, HandlerBinding>> = {
  "project.getSummary": {
    availability: "available",
    undoPolicy: "none",
    handler: getProjectSummary,
  },
  "object.list": { availability: "available", undoPolicy: "none", handler: listObjects },
  "object.inspect": { availability: "available", undoPolicy: "none", handler: inspectObject },
  "selection.get": { availability: "available", undoPolicy: "none", handler: getSelection },
  "geometry.validate": { availability: "available", undoPolicy: "none", handler: validateGeometry },
  "history.get": plannedBinding("none"),
  "project.create": plannedBinding("none"),
  "object.createPrimitive": plannedBinding("authoring"),
  "object.transform": plannedBinding("authoring"),
  "object.convertToEditableMesh": plannedBinding("authoring"),
  "selection.set": plannedBinding("none"),
  "history.undo": plannedBinding("none"),
  "history.redo": plannedBinding("none"),
  "project.save": plannedBinding("none"),
  "project.open": plannedBinding("none"),
  "tool.begin": plannedBinding("none"),
  "tool.update": plannedBinding("none"),
  "tool.commit": plannedBinding("authoring"),
  "tool.cancel": plannedBinding("none"),
  "view.get": plannedBinding("none"),
  "view.set": plannedBinding("none"),
  "view.frame": plannedBinding("none"),
  "object.measure": plannedBinding("none"),
  "mesh.getTopology": plannedBinding("none"),
  "mesh.extrudeFaces": plannedBinding("authoring"),
  "mesh.insetFaces": plannedBinding("authoring"),
  "mesh.mergeVertices": plannedBinding("authoring"),
  "mesh.deleteElements": plannedBinding("authoring"),
  "mesh.splitFace": plannedBinding("authoring"),
  "mesh.bevelEdges": plannedBinding("authoring"),
  "mesh.loopCut": plannedBinding("authoring"),
  "mesh.bridge": plannedBinding("authoring"),
  "snap.get": plannedBinding("none"),
  "snap.configure": plannedBinding("none"),
  "snap.findCandidate": plannedBinding("none"),
  "workplane.set": plannedBinding("none"),
};

/**
 * Composição da fundação: carrega o catálogo canônico (import direto, G2) e registra
 * cada descriptor com seu binding explícito. Rejeição do catálogo canônico é violação
 * de contrato e lança erro explícito; não há fallback silencioso nem handler fake.
 */
export function createFoundationCommandRegistry(): CommandRegistry {
  return composeCatalogRegistry(FOUNDATION_BINDINGS);
}

/**
 * Bindings da fatia MIX-005 (adição; não altera FOUNDATION_BINDINGS nem a composição
 * MIX-004 acima, preservando seus testes). Cinco mutações reais mínimas ganham handler;
 * tool, selection.set, save e open permanecem planned (MIX-006/007). history.undo/redo
 * manipulam stacks (undoPolicy none); createPrimitive/transform criam Undo (authoring).
 */
const WRITER_BINDINGS: Readonly<Record<string, HandlerBinding>> = {
  ...FOUNDATION_BINDINGS,
  "project.create": { availability: "available", undoPolicy: "none", handler: createProject },
  "object.createPrimitive": {
    availability: "available",
    undoPolicy: "authoring",
    handler: createPrimitive,
  },
  "object.transform": {
    availability: "available",
    undoPolicy: "authoring",
    handler: transformObject,
  },
  "history.undo": { availability: "available", undoPolicy: "none", handler: undoHistory },
  "history.redo": { availability: "available", undoPolicy: "none", handler: redoHistory },
};

/**
 * Composição do writer serializado (MIX-005): mesmo catálogo canônico, bindings com as
 * cinco mutações reais disponíveis. O dispatcher resolve descriptors/schemas por aqui.
 * Rejeição do catálogo é violação de contrato e lança erro explícito, sem fallback.
 */
export function createFoundationWriterRegistry(): CommandRegistry {
  return composeCatalogRegistry(WRITER_BINDINGS);
}

/**
 * Bindings da fatia MIX-006 (adição sobre WRITER_BINDINGS; composições anteriores
 * preservadas): selection.set, tool.begin/update/cancel/commit e history.get ganham
 * handlers reais. tool.commit cria Undo quando aplicado (authoring); no-op não cria.
 * save/open permanecem planned (MIX-007).
 */
const SELECTION_PREVIEW_BINDINGS: Readonly<Record<string, HandlerBinding>> = {
  ...WRITER_BINDINGS,
  "selection.set": { availability: "available", undoPolicy: "none", handler: setSelection },
  "history.get": { availability: "available", undoPolicy: "none", handler: getHistory },
  "tool.begin": { availability: "available", undoPolicy: "none", handler: beginTransformPreview },
  "tool.update": { availability: "available", undoPolicy: "none", handler: updateTransformPreview },
  "tool.cancel": { availability: "available", undoPolicy: "none", handler: cancelTransformPreview },
  "tool.commit": {
    availability: "available",
    undoPolicy: "authoring",
    handler: commitTransformPreview,
  },
  // v0.2 (ADR-008): sessão de view e medidas.
  "view.get": { availability: "available", undoPolicy: "none", handler: getView },
  "view.set": { availability: "available", undoPolicy: "none", handler: setView },
  "view.frame": { availability: "available", undoPolicy: "none", handler: frameView },
  "object.measure": { availability: "available", undoPolicy: "none", handler: measureObject },
  // v0.4 (MIX-019): primitiva → malha editável (replaceGeometry, um Undo).
  "object.convertToEditableMesh": {
    availability: "available",
    undoPolicy: "authoring",
    handler: convertToEditableMesh,
  },
  // v0.4 (MIX-020): inspeção topológica e operadores half-edge (1 Undo por operação).
  "mesh.getTopology": { availability: "available", undoPolicy: "none", handler: getMeshTopology },
  "mesh.extrudeFaces": {
    availability: "available",
    undoPolicy: "authoring",
    handler: extrudeFaces,
  },
  "mesh.insetFaces": {
    availability: "available",
    undoPolicy: "authoring",
    handler: insetFaces,
  },
  "mesh.mergeVertices": {
    availability: "available",
    undoPolicy: "authoring",
    handler: mergeVertices,
  },
  "mesh.deleteElements": {
    availability: "available",
    undoPolicy: "authoring",
    handler: deleteElements,
  },
  "mesh.splitFace": {
    availability: "available",
    undoPolicy: "authoring",
    handler: splitFace,
  },
  // v0.4 (MIX-021): bevel, loopCut, bridge e snap/workplane espaciais.
  "mesh.bevelEdges": {
    availability: "available",
    undoPolicy: "authoring",
    handler: bevelEdges,
  },
  "mesh.loopCut": {
    availability: "available",
    undoPolicy: "authoring",
    handler: loopCut,
  },
  "mesh.bridge": {
    availability: "available",
    undoPolicy: "authoring",
    handler: bridge,
  },
  "snap.get": { availability: "available", undoPolicy: "none", handler: getSnapState },
  "snap.configure": { availability: "available", undoPolicy: "none", handler: configureSnap },
  "snap.findCandidate": {
    availability: "available",
    undoPolicy: "none",
    handler: findSnapCandidateQuery,
  },
  "workplane.set": { availability: "available", undoPolicy: "none", handler: setWorkplane },
};

/**
 * Composição de seleção/preview (MIX-006): mesmo catálogo canônico, 16 handlers reais
 * disponíveis (6 queries + 10 commands); apenas save/open planned. Rejeição do catálogo
 * é violação de contrato e lança erro explícito, sem fallback.
 */
export function createFoundationSelectionPreviewRegistry(): CommandRegistry {
  return composeCatalogRegistry(SELECTION_PREVIEW_BINDINGS);
}

/**
 * Bindings da fatia MIX-007 fase 2 (adição sobre SELECTION_PREVIEW_BINDINGS; composições
 * MIX-004/005/006 preservadas): project.save/project.open ganham handlers reais de I/O
 * externo, parametrizados pelos ports de storage/hash do host. Ambos exigem dispatchAsync.
 * undoPolicy "none": save/open não criam entrada de Undo autoral.
 */
function storageBindings(
  storage: ProjectStorage,
  hash: Sha256Port,
): Readonly<Record<string, HandlerBinding>> {
  return {
    ...SELECTION_PREVIEW_BINDINGS,
    "project.save": {
      availability: "available",
      undoPolicy: "none",
      handler: createProjectSaveHandler(storage, hash),
      requiresAsyncDispatch: true,
    },
    "project.open": {
      availability: "available",
      undoPolicy: "none",
      handler: createProjectOpenHandler(storage, hash),
      requiresAsyncDispatch: true,
    },
  };
}

/**
 * Composição de persistência (MIX-007 fase 2): mesmo catálogo canônico, 18 handlers reais
 * disponíveis (6 queries + 12 commands), incluindo save/open. Discovery os anuncia.
 * Os ports (memory/Node) e o hash são injetados pelo host; rejeição do catálogo é violação
 * de contrato e lança erro explícito, sem fallback nem handler fake.
 */
export function createFoundationStorageRegistry(
  storage: ProjectStorage,
  hash: Sha256Port,
): CommandRegistry {
  return composeCatalogRegistry(storageBindings(storage, hash));
}

/** Composição explícita catálogo↔bindings; sem singleton global, sem handler fake. */
function composeCatalogRegistry(
  bindings: Readonly<Record<string, HandlerBinding>>,
): CommandRegistry {
  const registry = createCommandRegistry();
  for (const descriptor of readCatalogDescriptors(catalog)) {
    const binding = bindings[descriptor.identifier];
    if (binding === undefined) {
      throw new Error(`descriptor "${descriptor.identifier}" sem binding explícito na composição.`);
    }
    const result = registry.register(descriptor, binding);
    if (!result.success) {
      throw new Error(
        `catálogo canônico rejeitado em "${descriptor.identifier}": ${result.reason} — ${result.message}`,
      );
    }
  }
  return registry;
}
