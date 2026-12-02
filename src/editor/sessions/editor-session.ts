/**
 * Subset v0.1 de sessão do editor: dados separados do autoral, sem dispatcher,
 * comandos ou Undo. Seleção não avança documentRevision.
 */
export interface EditorSessionData {
  readonly sessionIdentifier: string;
  readonly activeDocumentIdentifier: string | null;
  readonly orderedSelection: readonly string[];
  readonly activeElementIdentifier: string | null;
}

/** Sessão vazia com identidade injetada pelo host; record congelado. */
export function createEmptySession(sessionIdentifier: string): EditorSessionData {
  return Object.freeze({
    sessionIdentifier,
    activeDocumentIdentifier: null,
    orderedSelection: Object.freeze([]),
    activeElementIdentifier: null,
  });
}

/**
 * Remove IDs inexistentes da seleção preservando a ordem; activeElement válido
 * (objeto ainda existente) ou null. Pura: devolve novo record congelado e não
 * muta a sessão recebida.
 */
export function sanitizeSelection(
  session: EditorSessionData,
  existingObjectIdentifiers: readonly string[],
): EditorSessionData {
  const existingIdentifiers = new Set(existingObjectIdentifiers);
  const orderedSelection = session.orderedSelection.filter((identifier) =>
    existingIdentifiers.has(identifier),
  );
  const activeElementIdentifier =
    session.activeElementIdentifier !== null &&
    existingIdentifiers.has(session.activeElementIdentifier)
      ? session.activeElementIdentifier
      : null;
  return Object.freeze({
    sessionIdentifier: session.sessionIdentifier,
    activeDocumentIdentifier: session.activeDocumentIdentifier,
    orderedSelection: Object.freeze(orderedSelection),
    activeElementIdentifier,
  });
}
