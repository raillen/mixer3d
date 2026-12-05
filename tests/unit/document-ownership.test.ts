import { describe, expect, it } from "vitest";
import type { CubeRecipe } from "../../src/engine/geometry/cube.ts";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import { createEmptyDocument } from "../../src/engine/document/create-empty-document.ts";
import { getGeometryById, getObjectById } from "../../src/engine/document/document-lookup.ts";
import { validateDocumentData } from "../../src/engine/validation/validate-document-data.ts";
import {
  expectSingleGeometry,
  expectSingleObject,
  expectSuccess,
  expectValidDocument,
  findValidCase,
} from "./document-fixture-cases.ts";

describe("createEmptyDocument", () => {
  it("usa identidade injetada, revision 0 e documento vazio válido", () => {
    const snapshot = expectSuccess(
      createEmptyDocument({
        createIdentifier: () => "document-001",
        name: "Foundation cube",
        units: "meters",
      }),
    );
    expect(snapshot.revision).toBe(0);
    expect(snapshot.document).toEqual(expectValidDocument(findValidCase("empty").document));
    expect(canonicalJson(snapshot.document)).toBe(findValidCase("empty").canonicalJson);
    expect(validateDocumentData(snapshot.document).success).toBe(true);
  });

  it("snapshot expõe apenas document e revision; dirty é derivado, sem checkpoint", () => {
    // Sem checkpoint persistido o conteúdo é dirty por definição; o snapshot não
    // carrega digest/dirty (comparação com o checkpoint salvo chega em MIX-007).
    const snapshot = expectSuccess(
      createEmptyDocument({
        createIdentifier: () => "document-001",
        name: "Foundation cube",
        units: "meters",
      }),
    );
    expect(Object.keys(snapshot)).toEqual(["document", "revision"]);
    expect(snapshot.revision).toBe(0);
  });

  it("gerador injetado produz identidades distintas por chamada", () => {
    let nextIdentifier = 0;
    const createIdentifier = (): string => {
      nextIdentifier += 1;
      return `document-${nextIdentifier}`;
    };
    const first = expectSuccess(
      createEmptyDocument({ createIdentifier, name: "Primeiro", units: "generic" }),
    );
    const second = expectSuccess(
      createEmptyDocument({ createIdentifier, name: "Segundo", units: "generic" }),
    );
    expect(first.document.identifier).toBe("document-1");
    expect(second.document.identifier).toBe("document-2");
  });

  it("rejeita nome e identifier fora do schema como dados, sem lançar", () => {
    expect(
      createEmptyDocument({ createIdentifier: () => "", name: "Válido", units: "meters" }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT", fieldPath: "identifier" });
    expect(
      createEmptyDocument({
        createIdentifier: () => "document-001",
        name: "",
        units: "meters",
      }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT", fieldPath: "name" });
    expect(
      createEmptyDocument({
        createIdentifier: () => "document-001",
        name: "a".repeat(129),
        units: "meters",
      }).success,
    ).toBe(false);
  });
});

describe("lookup por ID", () => {
  it("encontra objeto e geometria por identifier e devolve null para ausentes", () => {
    const document = expectValidDocument(findValidCase("cube").document);
    expect(getObjectById(document, "object-001")).toBe(document.objects[0]);
    expect(getGeometryById(document, "geometry-001")).toBe(document.geometries[0]);
    expect(getObjectById(document, "inexistente")).toBeNull();
    expect(getGeometryById(document, "inexistente")).toBeNull();

    const empty = expectValidDocument(findValidCase("empty").document);
    expect(getObjectById(empty, "object-001")).toBeNull();
    expect(getGeometryById(empty, "geometry-001")).toBeNull();
  });
});

describe("ownership por freeze profundo (D5)", () => {
  it("documento validado é congelado em todos os níveis", () => {
    const document = expectValidDocument(findValidCase("cube").document);
    const object = expectSingleObject(document);
    const geometry = expectSingleGeometry(document);
    expect(Object.isFrozen(document)).toBe(true);
    expect(Object.isFrozen(document.objects)).toBe(true);
    expect(Object.isFrozen(document.geometries)).toBe(true);
    expect(Object.isFrozen(object)).toBe(true);
    expect(Object.isFrozen(object.transform)).toBe(true);
    expect(Object.isFrozen(object.transform.translation)).toBe(true);
    expect(Object.isFrozen(object.transform.rotation)).toBe(true);
    expect(Object.isFrozen(object.transform.scale)).toBe(true);
    expect(Object.isFrozen(geometry)).toBe(true);
    expect(Object.isFrozen(geometry.recipe)).toBe(true);
    expect(Object.isFrozen((geometry.recipe as CubeRecipe).dimensions)).toBe(true);
  });

  it("mutação hostil via Reflect falha e o conteúdo permanece canônico", () => {
    const document = expectValidDocument(findValidCase("cube").document);
    const object = expectSingleObject(document);
    const geometry = expectSingleGeometry(document);

    expect(Reflect.set(document, "name", "invadido")).toBe(false);
    expect(Reflect.set(document.objects, 0, null)).toBe(false);
    expect(Reflect.set(object, "name", "invadido")).toBe(false);
    expect(Reflect.set(object, "locked", true)).toBe(false);
    expect(Reflect.set(object.transform.translation, 0, 99)).toBe(false);
    expect(Reflect.set(object.transform.rotation, 3, 0)).toBe(false);
    expect(Reflect.set(object.transform.scale, 0, -1)).toBe(false);
    expect(Reflect.set((geometry.recipe as CubeRecipe).dimensions, 0, 42)).toBe(false);

    expect(object.name).toBe("Cube");
    expect(object.locked).toBe(false);
    expect(object.transform.translation[0]).toBe(0);
    expect(object.transform.rotation[3]).toBe(1);
    expect(object.transform.scale[0]).toBe(1);
    expect((geometry.recipe as CubeRecipe).dimensions[0]).toBe(1);
    expect(canonicalJson(document)).toBe(findValidCase("cube").canonicalJson);
  });

  it("lookup devolve a referência congelada, não uma cópia mutável", () => {
    const document = expectValidDocument(findValidCase("cube").document);
    const object = getObjectById(document, "object-001");
    const geometry = getGeometryById(document, "geometry-001");
    expect(object).toBe(expectSingleObject(document));
    expect(geometry).toBe(expectSingleGeometry(document));
    if (object === null || geometry?.kind !== "primitive") {
      throw new Error("Lookup do caso cube deve encontrar objeto e geometria primitiva.");
    }
    expect(Reflect.set(object, "name", "invadido")).toBe(false);
    expect(Reflect.set((geometry.recipe as CubeRecipe).dimensions, 0, 42)).toBe(false);
  });

  it("createEmptyDocument também congela o documento produzido", () => {
    const snapshot = expectSuccess(
      createEmptyDocument({
        createIdentifier: () => "document-001",
        name: "Foundation cube",
        units: "meters",
      }),
    );
    expect(Object.isFrozen(snapshot.document)).toBe(true);
    expect(Object.isFrozen(snapshot.document.objects)).toBe(true);
    expect(Reflect.set(snapshot.document, "name", "invadido")).toBe(false);
    expect(Reflect.set(snapshot.document.objects, 0, null)).toBe(false);
    expect(snapshot.document.name).toBe("Foundation cube");
  });

  it("validação não congela nem muta o input; o sucesso é cópia própria", () => {
    const input = structuredClone(findValidCase("cube").document);
    const document = expectValidDocument(input);
    const inputObject = input.objects[0];
    if (inputObject === undefined) {
      throw new Error("Caso cube deve ter um objeto.");
    }

    expect(Object.isFrozen(input)).toBe(false);
    expect(Reflect.set(inputObject, "name", "mutado")).toBe(true);
    expect(Reflect.set(inputObject.transform.translation, 0, 42)).toBe(true);

    expect(expectSingleObject(document).name).toBe("Cube");
    expect(expectSingleObject(document).transform.translation[0]).toBe(0);
    expect(canonicalJson(document)).toBe(findValidCase("cube").canonicalJson);
  });
});
