import { DEFAULT_CAMERA, type CameraState } from "../../engine/mathematics/camera.ts";

export type ViewportShading = "solid" | "clay" | "wireframe";
export type ViewportTool = "select" | "translate" | "rotate" | "scale";

/** Estado de visualização da sessão (v0.2): nunca autoral, nunca entra em Undo. */
export interface ViewState {
  readonly camera: CameraState;
  readonly shading: ViewportShading;
  readonly tool: ViewportTool;
}

export const DEFAULT_VIEW: ViewState = Object.freeze({
  camera: DEFAULT_CAMERA,
  shading: "solid",
  tool: "select",
});

/**
 * Subset v0.1 de sessão do editor: dados separados do autoral, sem dispatcher,
 * comandos ou Undo. Seleção não avança documentRevision.
 */
export interface EditorSessionData {
  readonly sessionIdentifier: string;
  readonly activeDocumentIdentifier: string | null;
  readonly orderedSelection: readonly string[];
  readonly activeElementIdentifier: string | null;
  readonly view: ViewState;
}

/** Sessão vazia com identidade injetada pelo host; record congelado. */
export function createEmptySession(sessionIdentifier: string): EditorSessionData {
  return Object.freeze({
    sessionIdentifier,
    activeDocumentIdentifier: null,
    orderedSelection: Object.freeze([]),
    activeElementIdentifier: null,
    view: DEFAULT_VIEW,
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
    ...session,
    orderedSelection: Object.freeze(orderedSelection),
    activeElementIdentifier,
  });
}
