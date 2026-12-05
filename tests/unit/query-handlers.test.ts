import { describe, expect, it } from "vitest";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import type {
  DocumentData,
  PrimitiveGeometry,
  SceneObject,
} from "../../src/engine/document/document-data.ts";
import { getProjectSummary } from "../../src/application/queries/get-project-summary.ts";
import { getSelection } from "../../src/application/queries/get-selection.ts";
import { inspectObject } from "../../src/application/queries/inspect-object.ts";
import { listObjects } from "../../src/application/queries/list-objects.ts";
import { validateGeometry } from "../../src/application/queries/validate-geometry.ts";
import type { QueryContext, QueryOutcome } from "../../src/application/queries/query-handler.ts";
import {
  cubeContext,
  emptyDocumentContext,
  expectQueryOutput,
  fixtureSnapshot,
  noDocumentContext,
} from "../contracts/contract-test-helpers.ts";

function expectQueryFailure(outcome: QueryOutcome, code: string, fieldPath: string): void {
  expect(outcome.success).toBe(false);
  if (!outcome.success) {
    expect(outcome.code).toBe(code);
    expect(outcome.diagnostics[0]?.fieldPath).toBe(fieldPath);
    expect(outcome.diagnostics[0]?.severity).toBe("error");
    expect(outcome.diagnostics[0]?.relatedIdentifiers).toEqual([]);
  }
}

function makeSceneObject(identifier: string, geometryIdentifier: string): SceneObject {
  return {
    identifier,
    name: "Cube",
    geometryIdentifier,
    parentIdentifier: null,
    transform: { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
  };
}

function makeGeometry(identifier: string): PrimitiveGeometry {
  return { identifier, kind: "primitive", recipe: { kind: "cube", dimensions: [1, 1, 1] } };
}

/** Documento multi-objeto para ordenação/paginação; geometrias exclusivas (v0.1). */
function multiObjectContext(): QueryContext {
  const identifiers = ["object-002", "Object-000", "object-010", "object-001"];
  const base = cubeContext();
  const document: DocumentData = {
    ...fixtureSnapshot("empty", 2).document,
    objects: identifiers.map((identifier) => makeSceneObject(identifier, `geometry-${identifier}`)),
    geometries: identifiers.map((identifier) => makeGeometry(`geometry-${identifier}`)),
  };
  return { ...base, document: { document, revision: 2 } };
}

function contextWithRecipeDimensions(dimensions: readonly [number, number, number]): QueryContext {
  const base = cubeContext();
  const geometry = base.document?.document.geometries[0];
  expect(geometry).toBeDefined();
  if (base.document === null || geometry?.kind !== "primitive") {
    throw new Error("fixture cube deve ter geometria primitiva.");
  }
  const document: DocumentData = {
    ...base.document.document,
    geometries: [{ ...geometry, recipe: { kind: "cube", dimensions } }],
  };
  return { ...base, document: { document, revision: 1 } };
}

describe("project.getSummary", () => {
  it("projeta contagens, identidade, unidades e dirty declarado pelo host", () => {
    const output = expectQueryOutput("project.getSummary", getProjectSummary(cubeContext(), {}));
    expect(output).toEqual({
      documentIdentifier: "document-001",
      name: "Foundation cube",
      units: "meters",
      objectCount: 1,
      geometryCount: 1,
      dirty: true,
    });
    const clean = { ...cubeContext(), documentDirty: false };
    expect(expectQueryOutput("project.getSummary", getProjectSummary(clean, {})).dirty).toBe(false);
  });

  it("sem documento aberto → NOT_AVAILABLE", () => {
    expectQueryFailure(getProjectSummary(noDocumentContext(), {}), "NOT_AVAILABLE", "");
  });

  it("documento vazio → contagens zero", () => {
    const output = expectQueryOutput(
      "project.getSummary",
      getProjectSummary(emptyDocumentContext(), {}),
    );
    expect(output.objectCount).toBe(0);
    expect(output.geometryCount).toBe(0);
  });
});

describe("object.list", () => {
  it("ordena por identifier (code unit) e pagina com defaults offset 0 limit 100", () => {
    const output = expectQueryOutput("object.list", listObjects(multiObjectContext(), {}));
    expect(output.total).toBe(4);
    const items = output.items as readonly { identifier: string }[];
    expect(items.map((item) => item.identifier)).toEqual([
      "Object-000",
      "object-001",
      "object-002",
      "object-010",
    ]);
  });

  it("offset/limit recortam a ordem sem alterar total", () => {
    const output = expectQueryOutput(
      "object.list",
      listObjects(multiObjectContext(), { offset: 1, limit: 2 }),
    );
    expect(output.total).toBe(4);
    const items = output.items as readonly { identifier: string }[];
    expect(items.map((item) => item.identifier)).toEqual(["object-001", "object-002"]);
    expect(
      expectQueryOutput("object.list", listObjects(multiObjectContext(), { offset: 9 })).items,
    ).toEqual([]);
  });

  it("projeção completa do objeto conforme outputSchema", () => {
    const output = expectQueryOutput("object.list", listObjects(cubeContext(), {}));
    expect(output.items).toEqual([
      {
        identifier: "object-001",
        name: "Cube",
        geometryIdentifier: "geometry-001",
        parentIdentifier: null,
        transform: { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        visible: true,
        locked: false,
      },
    ]);
  });

  it("documento vazio ou ausente → read model vazio", () => {
    for (const context of [emptyDocumentContext(), noDocumentContext()]) {
      const output = expectQueryOutput("object.list", listObjects(context, {}));
      expect(output).toEqual({ items: [], total: 0 });
    }
  });

  it("guards de chamada direta: offset/limit inválidos e input não objeto", () => {
    const context = cubeContext();
    expectQueryFailure(listObjects(context, { offset: -1 }), "INVALID_INPUT", "/offset");
    expectQueryFailure(listObjects(context, { offset: 1.5 }), "INVALID_INPUT", "/offset");
    expectQueryFailure(listObjects(context, { offset: Number.NaN }), "INVALID_INPUT", "/offset");
    expectQueryFailure(listObjects(context, { offset: "0" }), "INVALID_INPUT", "/offset");
    expectQueryFailure(listObjects(context, { limit: 0 }), "INVALID_INPUT", "/limit");
    expectQueryFailure(listObjects(context, { limit: Number.NaN }), "INVALID_INPUT", "/limit");
    expectQueryFailure(listObjects(context, null), "INVALID_INPUT", "");
  });
});

describe("object.inspect", () => {
  it("devolve objeto, receita, topologia e bounds local/world do fixture translated", () => {
    const context: QueryContext = {
      ...cubeContext(),
      document: fixtureSnapshot("translated", 1),
    };
    const output = expectQueryOutput(
      "object.inspect",
      inspectObject(context, { objectIdentifier: "object-001" }),
    );
    const geometry = output.geometry;
    expect(geometry).toBeTypeOf("object");
    if (typeof geometry !== "object" || geometry === null || Array.isArray(geometry)) {
      return;
    }
    const record = geometry as Readonly<Record<string, unknown>>;
    expect(record.vertices).toHaveLength(8);
    expect(record.faces).toHaveLength(6);
    expect(output.topology).toEqual({
      vertexCount: 8,
      edgeCount: 12,
      faceCount: 6,
      triangleCount: 12,
    });
    expect(output.localBounds).toEqual({ minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] });
    expect(output.worldBounds).toEqual({ minimum: [1.5, -0.5, -0.5], maximum: [2.5, 0.5, 0.5] });
  });

  it("ID inexistente ou sem documento → NOT_FOUND", () => {
    expectQueryFailure(
      inspectObject(cubeContext(), { objectIdentifier: "object-999" }),
      "NOT_FOUND",
      "/objectIdentifier",
    );
    expectQueryFailure(
      inspectObject(noDocumentContext(), { objectIdentifier: "object-001" }),
      "NOT_FOUND",
      "/objectIdentifier",
    );
    expectQueryFailure(inspectObject(cubeContext(), {}), "INVALID_INPUT", "/objectIdentifier");
  });

  it("geometria ausente → INVALID_DOCUMENT; receita não finita em chamada direta → INVALID_INPUT", () => {
    const base = cubeContext();
    const document = base.document?.document;
    const firstObject = document?.objects[0];
    expect(firstObject).toBeDefined();
    if (document === undefined || firstObject === undefined) {
      return;
    }
    const orphan: QueryContext = {
      ...base,
      document: {
        document: {
          ...document,
          objects: [{ ...firstObject, geometryIdentifier: "geometry-999" }],
        },
        revision: 1,
      },
    };
    expectQueryFailure(
      inspectObject(orphan, { objectIdentifier: "object-001" }),
      "INVALID_DOCUMENT",
      "/objectIdentifier",
    );
    expectQueryFailure(
      inspectObject(contextWithRecipeDimensions([Number.NaN, 1, 1]), {
        objectIdentifier: "object-001",
      }),
      "INVALID_INPUT",
      "/objectIdentifier",
    );
  });
});

describe("selection.get", () => {
  it("projeta a sessão verbatim, sem mutar autoria", () => {
    const context = cubeContext();
    const output = expectQueryOutput("selection.get", getSelection(context, {}));
    expect(output).toEqual({
      objectIdentifiers: ["object-001"],
      activeObjectIdentifier: "object-001",
    });
    const empty = expectQueryOutput("selection.get", getSelection(noDocumentContext(), {}));
    expect(empty).toEqual({ objectIdentifiers: [], activeObjectIdentifier: null });
  });
});

describe("geometry.validate", () => {
  it("documento válido → valid:true com contagem; vazio/ausente → 0 objetos", () => {
    expect(expectQueryOutput("geometry.validate", validateGeometry(cubeContext(), {}))).toEqual({
      valid: true,
      checkedObjectCount: 1,
    });
    for (const context of [emptyDocumentContext(), noDocumentContext()]) {
      expect(expectQueryOutput("geometry.validate", validateGeometry(context, {}))).toEqual({
        valid: true,
        checkedObjectCount: 0,
      });
    }
  });

  it("objeto especificado: existente valida; inexistente → NOT_FOUND", () => {
    const output = expectQueryOutput(
      "geometry.validate",
      validateGeometry(cubeContext(), { objectIdentifier: "object-001" }),
    );
    expect(output).toEqual({ valid: true, checkedObjectCount: 1 });
    expectQueryFailure(
      validateGeometry(cubeContext(), { objectIdentifier: "object-999" }),
      "NOT_FOUND",
      "/objectIdentifier",
    );
  });

  it("receita inválida é resultado valid:false com warning, nunca reparo nem falha", () => {
    const outcome = validateGeometry(contextWithRecipeDimensions([Number.NaN, 1, 1]), {});
    const output = expectQueryOutput("geometry.validate", outcome);
    expect(output).toEqual({ valid: false, checkedObjectCount: 1 });
    expect(outcome.success).toBe(true);
    if (outcome.success) {
      expect(outcome.diagnostics).toHaveLength(1);
      expect(outcome.diagnostics[0]?.severity).toBe("warning");
      expect(outcome.diagnostics[0]?.relatedIdentifiers).toEqual(["object-001"]);
    }
  });

  it("múltiplos objetos: contagem total e valid:false se qualquer receita falhar", () => {
    const context = multiObjectContext();
    expect(expectQueryOutput("geometry.validate", validateGeometry(context, {}))).toEqual({
      valid: true,
      checkedObjectCount: 4,
    });
    const document = context.document?.document;
    expect(document).toBeDefined();
    if (document === undefined) {
      return;
    }
    const broken: QueryContext = {
      ...context,
      document: {
        document: {
          ...document,
          geometries: document.geometries.map((geometry, index) =>
            index === 0
              ? { ...geometry, recipe: { kind: "cube", dimensions: [0, 1, 1] } }
              : geometry,
          ),
        },
        revision: 2,
      },
    };
    const output = expectQueryOutput("geometry.validate", validateGeometry(broken, {}));
    expect(output).toEqual({ valid: false, checkedObjectCount: 4 });
  });
});

describe("invariantes transversais das queries", () => {
  it("nenhuma query muta o documento (canonicalJson estável) e resultados são determinísticos", () => {
    const context = multiObjectContext();
    const document = context.document?.document;
    expect(document).toBeDefined();
    if (document === undefined) {
      return;
    }
    const before = canonicalJson(document);
    const handlers = [
      () => getProjectSummary(context, {}),
      () => listObjects(context, { offset: 1, limit: 2 }),
      () => inspectObject(context, { objectIdentifier: "object-001" }),
      () => getSelection(context, {}),
      () => validateGeometry(context, {}),
    ];
    const firstRun = handlers.map((handler) => handler());
    const secondRun = handlers.map((handler) => handler());
    expect(secondRun).toEqual(firstRun);
    expect(canonicalJson(document)).toBe(before);
    for (const outcome of firstRun) {
      expect(outcome.success).toBe(true);
    }
  });
});
