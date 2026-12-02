import type { QueryHandler } from "./query-handler.ts";

/**
 * Projeção verbatim da sessão (ordem e ativo preservados); nunca altera autoria.
 * Sanitização da seleção contra o documento é responsabilidade do host/editor
 * (sanitizeSelection, MIX-003), não desta query.
 */
export const getSelection: QueryHandler = (context) => ({
  success: true,
  output: {
    objectIdentifiers: context.session.orderedSelection,
    activeObjectIdentifier: context.session.activeElementIdentifier,
  },
  diagnostics: [],
});
