import { createEmptyHistory, historyOutput } from "../history/document-history.ts";
import type { QueryHandler } from "./query-handler.ts";

/**
 * history.get (MIX-006): projeção read-only de contagens/disponibilidade dos stacks
 * (outputSchema canônico: undoCount/redoCount/canUndo/canRedo). Determinística, sem
 * mutação; reusa historyOutput (fonte única da projeção, também usada por undo/redo).
 * Host sem histórico injetado projeta stacks vazias (QueryContext.history opcional).
 */
export const getHistory: QueryHandler = (context) => ({
  success: true,
  output: historyOutput(context.history ?? createEmptyHistory()),
  diagnostics: [],
});
