import { describe, expect, it } from "vitest";
import {
  createChangeSetEmitter,
  freezeChangeSet,
  type ChangeSet,
} from "../../src/application/events/change-set.ts";
import type { CommandDiagnostic } from "../../src/application/commands/command-validation.ts";

function changeSet(eventIdentifier: string): ChangeSet {
  return {
    eventIdentifier,
    requestIdentifier: "cube",
    documentIdentifier: "document-001",
    previousRevision: 0,
    documentRevision: 1,
    changedObjectIdentifiers: ["object-001"],
    changedGeometryIdentifiers: ["geometry-001"],
    categories: ["objectAdded", "historyChanged"],
    diagnostics: [],
  };
}

describe("emissor de ChangeSet: ordenado, imutável, à prova de falha de subscriber", () => {
  it("entrega na ordem de registro e congela o evento", () => {
    const order: string[] = [];
    const received: ChangeSet[] = [];
    const emitter = createChangeSetEmitter(
      [
        (event) => {
          order.push("first");
          received.push(event);
        },
        () => order.push("second"),
      ],
      () => undefined,
    );
    emitter.emit(changeSet("event-001"));
    expect(order).toEqual(["first", "second"]);
    expect(Object.isFrozen(received[0])).toBe(true);
    expect(Object.isFrozen(received[0]?.changedObjectIdentifiers)).toBe(true);
    expect(Object.isFrozen(received[0]?.categories)).toBe(true);
  });

  it("exceção de subscriber não desfaz commit nem interrompe os demais; loga diagnóstico", () => {
    const errors: CommandDiagnostic[] = [];
    const delivered: string[] = [];
    const emitter = createChangeSetEmitter(
      [
        () => {
          throw new Error("subscriber falhou");
        },
        (event) => delivered.push(event.eventIdentifier),
      ],
      (diagnostic) => errors.push(diagnostic),
    );
    expect(() => {
      emitter.emit(changeSet("event-001"));
    }).not.toThrow();
    expect(delivered).toEqual(["event-001"]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe("INTERNAL_ERROR");
    expect(errors[0]?.relatedIdentifiers).toEqual(["event-001"]);
  });

  it("freezeChangeSet não muta o input e produz record congelado", () => {
    const input = changeSet("event-001");
    const frozen = freezeChangeSet(input);
    expect(frozen).not.toBe(input);
    expect(frozen.changedObjectIdentifiers).toEqual(["object-001"]);
    expect(Object.isFrozen(frozen)).toBe(true);
  });
});
