import { describe, expect, it } from "vitest";
import {
  createCommandRegistry,
  createFoundationCommandRegistry,
  type HandlerBinding,
} from "../../src/application/commands/command-registry.ts";
import { validateArguments } from "../../src/application/commands/command-validation.ts";
import type { CommandDescriptor } from "../../src/application/commands/command-descriptor.ts";
import { getSelection } from "../../src/application/queries/get-selection.ts";
import {
  descriptors,
  expectValidationFailure,
  expectValidationSuccess,
  findDescriptor,
} from "./contract-test-helpers.ts";

const availableBinding: HandlerBinding = {
  availability: "available",
  undoPolicy: "none",
  handler: getSelection,
};
const plannedBinding: HandlerBinding = {
  availability: "planned",
  undoPolicy: "none",
  handler: null,
};

function customDescriptor(identifier: string): CommandDescriptor {
  return {
    ...findDescriptor("selection.get"),
    identifier,
  };
}

describe("registry da fundação (composição explícita)", () => {
  it("registra os 36 descriptors canônicos e resolve cada um", () => {
    const registry = createFoundationCommandRegistry();
    expect(descriptors).toHaveLength(36);
    for (const descriptor of descriptors) {
      const entry = registry.resolve(descriptor.identifier);
      expect(entry?.descriptor.identifier).toBe(descriptor.identifier);
    }
    expect(registry.resolve("object.missing")).toBeNull();
  });

  it("discovery lista somente os 5 handlers disponíveis, ordenados por code unit", () => {
    const registry = createFoundationCommandRegistry();
    const available = registry.listAvailable();
    expect(available.map((entry) => entry.descriptor.identifier)).toEqual([
      "geometry.validate",
      "object.inspect",
      "object.list",
      "project.getSummary",
      "selection.get",
    ]);
    for (const entry of available) {
      expect(entry.binding.availability).toBe("available");
      expect(entry.binding.handler).not.toBeNull();
      expect(entry.descriptor.kind).toBe("query");
    }
  });

  it("descriptors planejados são inspecionáveis mas nunca anunciados", () => {
    const registry = createFoundationCommandRegistry();
    const planned = descriptors.filter(
      (descriptor) => registry.resolve(descriptor.identifier)?.binding.availability === "planned",
    );
    expect(planned).toHaveLength(31);
    for (const descriptor of planned) {
      const entry = registry.resolve(descriptor.identifier);
      expect(entry?.binding.handler).toBeNull();
    }
    expect(registry.listAvailable().map((entry) => entry.descriptor.identifier)).not.toContain(
      "history.get",
    );
    expect(registry.resolve("history.get")?.descriptor.kind).toBe("query");
  });

  it("undoPolicy authoring apenas nas mutações autorais planejadas", () => {
    const registry = createFoundationCommandRegistry();
    const authoring = descriptors
      .filter(
        (descriptor) => registry.resolve(descriptor.identifier)?.binding.undoPolicy === "authoring",
      )
      .map((descriptor) => descriptor.identifier)
      .sort();
    expect(authoring).toEqual([
      "mesh.bevelEdges",
      "mesh.bridge",
      "mesh.deleteElements",
      "mesh.extrudeFaces",
      "mesh.insetFaces",
      "mesh.loopCut",
      "mesh.mergeVertices",
      "mesh.splitFace",
      "object.convertToEditableMesh",
      "object.createPrimitive",
      "object.transform",
      "tool.commit",
    ]);
  });

  it("nenhuma mutação tem handler disponível (sem fake handlers)", () => {
    const registry = createFoundationCommandRegistry();
    for (const entry of registry.listAvailable()) {
      expect(entry.descriptor.kind).toBe("query");
    }
    for (const descriptor of descriptors.filter((candidate) => candidate.kind === "command")) {
      expect(registry.resolve(descriptor.identifier)?.binding.handler).toBeNull();
    }
  });

  it("schemas compilados do registry validam arguments (integração registro↔validação)", () => {
    const registry = createFoundationCommandRegistry();
    const entry = registry.resolve("object.list");
    expect(entry).not.toBeNull();
    if (entry !== null) {
      expectValidationSuccess(validateArguments(entry.schemas, { offset: 0, limit: 100 }));
      expectValidationFailure(validateArguments(entry.schemas, { offset: -1 }));
    }
  });

  it("registries são independentes (sem singleton global)", () => {
    const first = createCommandRegistry();
    const second = createCommandRegistry();
    expect(first.register(customDescriptor("alpha.query"), availableBinding).success).toBe(true);
    expect(second.resolve("alpha.query")).toBeNull();
    expect(first.resolve("alpha.query")).not.toBeNull();
  });
});

describe("rejeições de registro (G5/G7)", () => {
  it("duplicata do mesmo identifier+schemaVersion+kind", () => {
    const registry = createCommandRegistry();
    const descriptor = findDescriptor("object.list");
    expect(registry.register(descriptor, plannedBinding).success).toBe(true);
    const duplicate = registry.register(descriptor, plannedBinding);
    expect(duplicate.success).toBe(false);
    if (!duplicate.success) {
      expect(duplicate.reason).toBe("duplicateIdentifier");
    }
  });

  it("conflito de kind no mesmo identifier", () => {
    const registry = createCommandRegistry();
    expect(registry.register(findDescriptor("object.list"), plannedBinding).success).toBe(true);
    const conflicting = registry.register(
      { ...findDescriptor("object.list"), kind: "command" },
      plannedBinding,
    );
    expect(conflicting.success).toBe(false);
    if (!conflicting.success) {
      expect(conflicting.reason).toBe("conflictingDescriptor");
    }
  });

  it("conflito de schemaVersion no mesmo identifier", () => {
    const registry = createCommandRegistry();
    expect(registry.register(findDescriptor("object.list"), plannedBinding).success).toBe(true);
    const conflicting = registry.register(
      { ...findDescriptor("object.list"), schemaVersion: 2 },
      plannedBinding,
    );
    expect(conflicting.success).toBe(false);
    if (!conflicting.success) {
      expect(conflicting.reason).toBe("conflictingDescriptor");
    }
  });

  it("prefixos compartilhados são válidos: object.list query + object.transform command", () => {
    const registry = createCommandRegistry();
    expect(registry.register(findDescriptor("object.list"), availableBinding).success).toBe(true);
    expect(registry.register(findDescriptor("object.transform"), plannedBinding).success).toBe(
      true,
    );
    expect(registry.resolve("object.list")?.descriptor.kind).toBe("query");
    expect(registry.resolve("object.transform")?.descriptor.kind).toBe("command");
  });

  it("schema inválido: type malformado e minimum string rejeitados no meta-schema", () => {
    const registry = createCommandRegistry();
    for (const inputSchema of [{ type: "nonsense" }, { type: "number", minimum: "0" }]) {
      const result = registry.register(
        { ...customDescriptor("broken.query"), inputSchema },
        plannedBinding,
      );
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe("invalidSchema");
        expect(result.diagnostics.length).toBeGreaterThan(0);
      }
    }
    const outputResult = registry.register(
      { ...customDescriptor("broken.query"), outputSchema: { type: "nonsense" } },
      plannedBinding,
    );
    expect(outputResult.success).toBe(false);
    if (!outputResult.success) {
      expect(outputResult.reason).toBe("invalidSchema");
    }
  });

  it("$ref interno quebrado é rejeitado por resolvabilidade", () => {
    const registry = createCommandRegistry();
    const result = registry.register(
      { ...customDescriptor("broken.query"), inputSchema: { $ref: "#/$defs/missing" } },
      plannedBinding,
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.reason).toBe("unresolvedReference");
      expect(result.diagnostics[0]?.message).toContain("#/$defs/missing");
    }
  });

  it("binding inconsistente: available sem handler e planned com handler", () => {
    const registry = createCommandRegistry();
    const withoutHandler = registry.register(customDescriptor("alpha.query"), {
      availability: "available",
      undoPolicy: "none",
      handler: null,
    });
    expect(withoutHandler.success).toBe(false);
    if (!withoutHandler.success) {
      expect(withoutHandler.reason).toBe("invalidBinding");
    }
    const plannedWithHandler = registry.register(customDescriptor("beta.query"), {
      availability: "planned",
      undoPolicy: "none",
      handler: getSelection,
    });
    expect(plannedWithHandler.success).toBe(false);
    if (!plannedWithHandler.success) {
      expect(plannedWithHandler.reason).toBe("invalidBinding");
    }
  });

  it("descriptor inválido: identifier vazio e schemaVersion não inteiro positivo", () => {
    const registry = createCommandRegistry();
    for (const descriptor of [
      { ...customDescriptor("alpha.query"), identifier: "" },
      { ...customDescriptor("alpha.query"), schemaVersion: 0 },
      { ...customDescriptor("alpha.query"), schemaVersion: 1.5 },
    ]) {
      const result = registry.register(descriptor, plannedBinding);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.reason).toBe("invalidDescriptor");
      }
    }
  });

  it("discovery ordena por code unit, não por locale", () => {
    const registry = createCommandRegistry();
    for (const identifier of ["zeta.query", "alpha.query", "Alpha.query"]) {
      expect(registry.register(customDescriptor(identifier), availableBinding).success).toBe(true);
    }
    expect(registry.listAvailable().map((entry) => entry.descriptor.identifier)).toEqual([
      "Alpha.query",
      "alpha.query",
      "zeta.query",
    ]);
  });

  it("registro rejected não entra no discovery nem no resolve", () => {
    const registry = createCommandRegistry();
    const result = registry.register(
      { ...customDescriptor("broken.query"), inputSchema: { type: "nonsense" } },
      plannedBinding,
    );
    expect(result.success).toBe(false);
    expect(registry.resolve("broken.query")).toBeNull();
    expect(registry.listAvailable()).toEqual([]);
  });
});
