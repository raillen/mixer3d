import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import type { EditorSessionData } from "../../../editor/sessions/editor-session.ts";
import { mutationFailure, type MutationHandler } from "./mutation-handler.ts";

/**
 * selection.set (MIX-006): seleção ordenada e única de IDs existentes; active ∈ seleção
 * (ou null iff seleção vazia) — ratificação MIX-003 imposta AQUI, não no sanitize.
 * Session command: zero mudança autoral (revision/history/redo intactos); o dispatcher
 * emite ChangeSet de sessão separado. Duplicatas são INVALID_INPUT pelo schema canônico
 * (uniqueItems); a ordem fornecida é preservada verbatim.
 */
export const setSelection: MutationHandler = (context, input) => {
  if (!isRecord(input) || !Array.isArray(input.objectIdentifiers)) {
    return mutationFailure(
      "INVALID_INPUT",
      "objectIdentifiers deve ser array de strings.",
      "/arguments/objectIdentifiers",
    );
  }
  const values: readonly unknown[] = input.objectIdentifiers;
  const identifiers: string[] = [];
  for (const value of values) {
    if (!isSchemaText(value)) {
      return mutationFailure(
        "INVALID_INPUT",
        "objectIdentifiers deve conter strings de 1 a 128 caracteres.",
        "/arguments/objectIdentifiers",
      );
    }
    identifiers.push(value);
  }
  if (new Set(identifiers).size !== identifiers.length) {
    return mutationFailure(
      "INVALID_INPUT",
      "objectIdentifiers deve conter IDs únicos (uniqueItems).",
      "/arguments/objectIdentifiers",
    );
  }
  const active = input.activeObjectIdentifier;
  if (active !== null && !isSchemaText(active)) {
    return mutationFailure(
      "INVALID_INPUT",
      "activeObjectIdentifier deve ser string de 1 a 128 caracteres ou null.",
      "/arguments/activeObjectIdentifier",
    );
  }
  const activeIsValid =
    identifiers.length === 0 ? active === null : active !== null && identifiers.includes(active);
  if (!activeIsValid) {
    return mutationFailure(
      "INVALID_INPUT",
      "activeObjectIdentifier deve pertencer à seleção, ou null apenas com seleção vazia.",
      "/arguments/activeObjectIdentifier",
    );
  }
  const existing = new Set(
    (context.document?.document.objects ?? []).map((object) => object.identifier),
  );
  const missing = identifiers.find((identifier) => !existing.has(identifier));
  if (missing !== undefined) {
    return mutationFailure(
      "NOT_FOUND",
      `objeto "${missing}" não existe no documento ativo.`,
      "/arguments/objectIdentifiers",
      [missing],
    );
  }
  const session: EditorSessionData = Object.freeze({
    ...context.session,
    orderedSelection: Object.freeze([...identifiers]),
    activeElementIdentifier: active,
  });
  return {
    success: true,
    kind: "selection",
    session,
    output: { objectIdentifiers: [...identifiers], activeObjectIdentifier: active },
    diagnostics: [],
  };
};
