import { DEFAULT_VIEW } from "../../src/editor/sessions/editor-session.ts";
import { describe, expect, it } from "vitest";
import {
  createEmptySession,
  sanitizeSelection,
  type EditorSessionData,
} from "../../src/editor/sessions/editor-session.ts";

function makeSession(
  orderedSelection: readonly string[],
  activeElementIdentifier: string | null,
): EditorSessionData {
  return {
    sessionIdentifier: "session-001",
    activeDocumentIdentifier: "document-001",
    orderedSelection,
    activeElementIdentifier,
    view: DEFAULT_VIEW,
  };
}

describe("createEmptySession", () => {
  it("cria sessão vazia com identidade injetada e record congelado", () => {
    const session = createEmptySession("session-001");
    expect(session).toEqual({
      sessionIdentifier: "session-001",
      activeDocumentIdentifier: null,
      orderedSelection: [],
      activeElementIdentifier: null,
      view: DEFAULT_VIEW,
    });
    expect(Object.isFrozen(session)).toBe(true);
    expect(Object.isFrozen(session.orderedSelection)).toBe(true);
    expect(Reflect.set(session, "activeDocumentIdentifier", "document-001")).toBe(false);
    expect(Reflect.set(session.orderedSelection, 0, "object-001")).toBe(false);
  });
});

describe("sanitizeSelection", () => {
  it("remove IDs inexistentes preservando a ordem e o active válido", () => {
    const session = makeSession(["object-002", "fantasma", "object-001"], "object-001");
    const sanitized = sanitizeSelection(session, ["object-001", "object-002"]);
    expect(sanitized.orderedSelection).toEqual(["object-002", "object-001"]);
    expect(sanitized.activeElementIdentifier).toBe("object-001");
    expect(sanitized.sessionIdentifier).toBe("session-001");
    expect(sanitized.activeDocumentIdentifier).toBe("document-001");
  });

  it("active inexistente vira null", () => {
    const session = makeSession(["object-001", "fantasma"], "fantasma");
    const sanitized = sanitizeSelection(session, ["object-001"]);
    expect(sanitized.orderedSelection).toEqual(["object-001"]);
    expect(sanitized.activeElementIdentifier).toBeNull();
  });

  it("active null permanece null", () => {
    const session = makeSession(["object-001"], null);
    const sanitized = sanitizeSelection(session, ["object-001"]);
    expect(sanitized.activeElementIdentifier).toBeNull();
  });

  it("active existente fora da seleção é preservado (validade = objeto existe)", () => {
    const session = makeSession(["object-001"], "object-002");
    const sanitized = sanitizeSelection(session, ["object-001", "object-002"]);
    expect(sanitized.orderedSelection).toEqual(["object-001"]);
    expect(sanitized.activeElementIdentifier).toBe("object-002");
  });

  it("sem objetos existentes limpa seleção e active", () => {
    const session = makeSession(["object-001", "object-002"], "object-001");
    const sanitized = sanitizeSelection(session, []);
    expect(sanitized.orderedSelection).toEqual([]);
    expect(sanitized.activeElementIdentifier).toBeNull();
  });

  it("seleção já válida permanece igual em conteúdo", () => {
    const session = makeSession(["object-001", "object-002"], "object-002");
    const sanitized = sanitizeSelection(session, ["object-001", "object-002"]);
    expect(sanitized.orderedSelection).toEqual(["object-001", "object-002"]);
    expect(sanitized.activeElementIdentifier).toBe("object-002");
  });

  it("é pura: não muta a sessão recebida e devolve record congelado", () => {
    const session = makeSession(["object-001", "fantasma"], "fantasma");
    const sanitized = sanitizeSelection(session, ["object-001"]);
    expect(session.orderedSelection).toEqual(["object-001", "fantasma"]);
    expect(session.activeElementIdentifier).toBe("fantasma");
    expect(Object.isFrozen(session)).toBe(false);
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(Object.isFrozen(sanitized.orderedSelection)).toBe(true);
    expect(Reflect.set(sanitized.orderedSelection, 0, "invadido")).toBe(false);
    expect(Reflect.set(sanitized, "activeElementIdentifier", "invadido")).toBe(false);
  });
});
