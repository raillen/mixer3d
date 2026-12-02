import { getObjectById } from "../../../engine/document/document-lookup.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import {
  validateObjectTransform,
  type ObjectTransform,
} from "../../../engine/mathematics/transform.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import {
  withPreview,
  withoutPreview,
  type TransformPreviewSession,
} from "../../../editor/sessions/transform-preview.ts";
import type { JsonObject } from "../command-descriptor.ts";
import {
  mutationFailure,
  type MutationContext,
  type MutationHandler,
  type MutationOutcome,
} from "./mutation-handler.ts";
import { isNoOpTransform } from "./transform-object.ts";

/**
 * tool.begin/update/cancel/commit (MIX-006): preview de object.transform sobre fonte FIXA
 * (foundation-semantics §Preview). Handlers puros propõem o registry de tokens; o dispatcher
 * aplica. Token opaco escopado a cliente+geração+source revision; begin concorrente do mesmo
 * cliente → CONFLICT; token de outro cliente → PERMISSION_DENIED sem detalhes; inexistente/
 * consumido → NOT_FOUND; update/commit stale → STALE_REVISION sem aplicar; cancel válido
 * mesmo stale. Commit revalida locks e aplica UMA vez via dispatcher (authoring/noChange),
 * consumindo o token somente em sucesso; no-op não cria history.
 */

export const beginTransformPreview: MutationHandler = (context, input) => {
  if (context.document === null) {
    return mutationFailure("NOT_AVAILABLE", "tool.begin exige um documento aberto.");
  }
  if (!isRecord(input) || !isSchemaText(input.objectIdentifier)) {
    return mutationFailure(
      "INVALID_INPUT",
      "objectIdentifier deve ser string de 1 a 128 caracteres.",
      "/arguments/objectIdentifier",
    );
  }
  if (input.operationIdentifier !== "object.transform") {
    return mutationFailure(
      "INVALID_INPUT",
      'operationIdentifier deve ser "object.transform" (única operação com preview na v0.1).',
      "/arguments/operationIdentifier",
    );
  }
  const object = getObjectById(context.document.document, input.objectIdentifier);
  if (object === null) {
    return mutationFailure(
      "NOT_FOUND",
      `objeto "${input.objectIdentifier}" não existe.`,
      "/arguments/objectIdentifier",
      [input.objectIdentifier],
    );
  }
  if (object.locked) {
    return mutationFailure(
      "LOCKED",
      `objeto "${input.objectIdentifier}" está locked.`,
      "/arguments/objectIdentifier",
      [input.objectIdentifier],
    );
  }
  for (const preview of context.previews.values()) {
    if (preview.clientIdentifier === context.clientIdentifier) {
      return mutationFailure(
        "CONFLICT",
        "cliente já possui preview ativo; cancele explicitamente antes de iniciar outro.",
      );
    }
  }
  const preview: TransformPreviewSession = {
    previewIdentifier: context.createIdentifier("preview"),
    clientIdentifier: context.clientIdentifier,
    generation: context.generation,
    sourceRevision: context.document.revision,
    sourceDocument: context.document.document,
    objectIdentifier: object.identifier,
    proposedTransform: object.transform,
    previewRevision: 0,
  };
  return {
    success: true,
    kind: "preview",
    previews: withPreview(context.previews, preview),
    output: previewOutput(preview, true),
    diagnostics: [],
  };
};

export const updateTransformPreview: MutationHandler = (context, input) => {
  if (!isRecord(input) || !isSchemaText(input.previewIdentifier)) {
    return mutationFailure(
      "INVALID_INPUT",
      "previewIdentifier deve ser string de 1 a 128 caracteres.",
      "/arguments/previewIdentifier",
    );
  }
  const token = input.previewIdentifier;
  const lookup = lookupOwnedPreview(context, token);
  if (!lookup.found) {
    return lookup.failure;
  }
  const preview = lookup.preview;
  if (context.document === null) {
    return mutationFailure("NOT_AVAILABLE", "tool.update exige um documento aberto.");
  }
  if (preview.sourceRevision !== context.document.revision) {
    return mutationFailure(
      "STALE_REVISION",
      `source revision ${preview.sourceRevision} obsoleta; revisão corrente ${context.document.revision}.`,
    );
  }
  if (!validateObjectTransform(input.transform)) {
    return mutationFailure(
      "INVALID_INPUT",
      "transform deve ser TRS absoluto válido (quaternion unitário, escala positiva).",
      "/arguments/transform",
    );
  }
  const object = getObjectById(context.document.document, preview.objectIdentifier);
  const canCommit = object !== null && !object.locked;
  if (isNoOpTransform(preview.proposedTransform, input.transform)) {
    return {
      success: true,
      kind: "noChange",
      output: previewOutput(preview, canCommit),
      diagnostics: [],
    };
  }
  const updated: TransformPreviewSession = {
    ...preview,
    // Cópia writer-owned (D-M6-1/F01): o registry nunca aliasa memória mutável do caller;
    // scratch reutilizado por gesto incremental não pode auto-comparar como noChange.
    proposedTransform: {
      translation: [...input.transform.translation],
      rotation: [...input.transform.rotation],
      scale: [...input.transform.scale],
    },
    previewRevision: preview.previewRevision + 1,
  };
  return {
    success: true,
    kind: "preview",
    previews: withPreview(context.previews, updated),
    output: previewOutput(updated, canCommit),
    diagnostics: [],
  };
};

export const cancelTransformPreview: MutationHandler = (context, input) => {
  if (!isRecord(input) || !isSchemaText(input.previewIdentifier)) {
    return mutationFailure(
      "INVALID_INPUT",
      "previewIdentifier deve ser string de 1 a 128 caracteres.",
      "/arguments/previewIdentifier",
    );
  }
  const token = input.previewIdentifier;
  const lookup = lookupOwnedPreview(context, token);
  if (!lookup.found) {
    return lookup.failure;
  }
  // Cancel é válido mesmo com source revision stale: descarte sem mutação autoral.
  return {
    success: true,
    kind: "preview",
    previews: withoutPreview(context.previews, token),
    output: { previewIdentifier: token, cancelled: true },
    diagnostics: [],
  };
};

export const commitTransformPreview: MutationHandler = (context, input) => {
  if (!isRecord(input) || !isSchemaText(input.previewIdentifier)) {
    return mutationFailure(
      "INVALID_INPUT",
      "previewIdentifier deve ser string de 1 a 128 caracteres.",
      "/arguments/previewIdentifier",
    );
  }
  const token = input.previewIdentifier;
  const lookup = lookupOwnedPreview(context, token);
  if (!lookup.found) {
    return lookup.failure;
  }
  const preview = lookup.preview;
  if (context.document === null) {
    return mutationFailure("NOT_AVAILABLE", "tool.commit exige um documento aberto.");
  }
  if (preview.sourceRevision !== context.document.revision) {
    return mutationFailure(
      "STALE_REVISION",
      `source revision ${preview.sourceRevision} obsoleta; revisão corrente ${context.document.revision}. Commit não aplicado; token pode ser cancelado.`,
    );
  }
  const object = getObjectById(context.document.document, preview.objectIdentifier);
  if (object === null) {
    return mutationFailure(
      "NOT_FOUND",
      `objeto "${preview.objectIdentifier}" não existe mais.`,
      "/arguments/previewIdentifier",
      [preview.objectIdentifier],
    );
  }
  if (object.locked) {
    return mutationFailure(
      "LOCKED",
      `objeto "${preview.objectIdentifier}" está locked.`,
      "/arguments/previewIdentifier",
      [preview.objectIdentifier],
    );
  }
  const after = preview.proposedTransform;
  const output: JsonObject = {
    objectIdentifier: object.identifier,
    transform: transformOutput(after),
  };
  if (isNoOpTransform(object.transform, after)) {
    return {
      success: true,
      kind: "noChange",
      consumePreviewIdentifier: token,
      output,
      diagnostics: [],
    };
  }
  return {
    success: true,
    kind: "authoring",
    consumePreviewIdentifier: token,
    patch: {
      kind: "replaceObjectTransform",
      objectIdentifier: object.identifier,
      before: object.transform,
      after,
    },
    output,
    diagnostics: [],
  };
};

type PreviewLookup =
  | { readonly found: true; readonly preview: TransformPreviewSession }
  | { readonly found: false; readonly failure: MutationOutcome };

/** Posse antes de detalhes: token alheio → PERMISSION_DENIED genérico, sem revision/IDs. */
function lookupOwnedPreview(context: MutationContext, token: string): PreviewLookup {
  const preview = context.previews.get(token);
  if (preview?.generation !== context.generation) {
    return {
      found: false,
      failure: mutationFailure(
        "NOT_FOUND",
        "token de preview inexistente ou consumido.",
        "/arguments/previewIdentifier",
      ),
    };
  }
  if (preview.clientIdentifier !== context.clientIdentifier) {
    return {
      found: false,
      failure: mutationFailure("PERMISSION_DENIED", "token de preview não pertence ao cliente."),
    };
  }
  return { found: true, preview };
}

function previewOutput(preview: TransformPreviewSession, canCommit: boolean): JsonObject {
  return {
    previewIdentifier: preview.previewIdentifier,
    sourceRevision: preview.sourceRevision,
    previewRevision: preview.previewRevision,
    canCommit,
    proposedTransform: transformOutput(preview.proposedTransform),
  };
}

function transformOutput(transform: ObjectTransform): JsonObject {
  return {
    translation: [...transform.translation],
    rotation: [...transform.rotation],
    scale: [...transform.scale],
  };
}
