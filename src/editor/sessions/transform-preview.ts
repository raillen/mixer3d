import type { DocumentData } from "../../engine/document/document-data.ts";
import type { ObjectTransform } from "../../engine/mathematics/transform.ts";

/**
 * Sessão de preview v0.1 (foundation-semantics §Regras por ação / dispatcher §Preview).
 * Token opaco escopado a cliente + geração + source revision + snapshot FIXO: a fonte
 * nunca é relida do estado autoral durante o preview. Dados de sessão, separados do
 * documento; o dispatcher é o único escritor do registry.
 */
export interface TransformPreviewSession {
  readonly previewIdentifier: string;
  readonly clientIdentifier: string;
  readonly generation: number;
  readonly documentIdentifier: string;
  readonly sourceRevision: number;
  /** Snapshot fixo capturado no begin; nunca substituído por estado autoral corrente. */
  readonly sourceDocument: DocumentData;
  readonly objectIdentifier: string;
  readonly proposedTransform: ObjectTransform;
  readonly previewRevision: number;
}

/** Tokens ativos por previewIdentifier; imutável para os handlers (propõem novo map). */
export type PreviewRegistry = ReadonlyMap<string, TransformPreviewSession>;

export function emptyPreviewRegistry(): PreviewRegistry {
  return new Map();
}

/** Cópia com o token inserido/substituído; não muta o registry recebido. */
export function withPreview(
  registry: PreviewRegistry,
  preview: TransformPreviewSession,
): PreviewRegistry {
  const next = new Map(registry);
  next.set(preview.previewIdentifier, preview);
  return next;
}

/** Cópia sem o token (cancel/consumo); não muta o registry recebido. */
export function withoutPreview(
  registry: PreviewRegistry,
  previewIdentifier: string,
): PreviewRegistry {
  const next = new Map(registry);
  next.delete(previewIdentifier);
  return next;
}
