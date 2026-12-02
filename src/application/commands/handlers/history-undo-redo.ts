import {
  historyOutput,
  invertPatch,
  moveTopToRedo,
  moveTopToUndo,
} from "../../history/document-history.ts";
import { mutationFailure, type MutationHandler } from "./mutation-handler.ts";

/**
 * history.undo: aplica inverse do topo, move entrada para redo, +1 revision (dispatcher).
 * Stack vazia → NOT_AVAILABLE. expectedRevision obrigatório é imposto pelo pipeline.
 * Sanitização de seleção é do dispatcher (session ChangeSet separado), sem auto re-select.
 */
export const undoHistory: MutationHandler = (context) => {
  const move = moveTopToRedo(context.history);
  if (move === null) {
    return mutationFailure("NOT_AVAILABLE", "history.undo: nenhuma entrada para desfazer.");
  }
  return {
    success: true,
    kind: "history",
    patch: invertPatch(move.entry.patch),
    history: move.history,
    output: historyOutput(move.history),
    diagnostics: [],
  };
};

/** history.redo: reaplica forward do topo de redo, move entrada para undo, +1 revision. */
export const redoHistory: MutationHandler = (context) => {
  const move = moveTopToUndo(context.history);
  if (move === null) {
    return mutationFailure("NOT_AVAILABLE", "history.redo: nenhuma entrada para refazer.");
  }
  return {
    success: true,
    kind: "history",
    patch: move.entry.patch,
    history: move.history,
    output: historyOutput(move.history),
    diagnostics: [],
  };
};
