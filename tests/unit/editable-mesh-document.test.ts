import { describe, expect, it } from "vitest";
import documentV2Schema from "../../docs/10-contracts/document-v2.schema.json";
import { compileSchema } from "../../src/application/commands/schema-validator.ts";
import { canonicalJson } from "../../src/engine/document/canonical-json.ts";
import type {
  DocumentData,
  EditableMeshGeometry,
} from "../../src/engine/document/document-data.ts";
import { evaluateDocumentGeometry } from "../../src/engine/document/evaluate-document-geometry.ts";
import { buildEditableMesh } from "../../src/engine/geometry/editable-mesh/build-editable-mesh.ts";
import {
  toEditableMeshWire,
  type EditableMeshWire,
} from "../../src/engine/geometry/editable-mesh/serialize-editable-mesh.ts";
import { evaluateCube } from "../../src/engine/geometry/cube.ts";
import { validateDocumentData } from "../../src/engine/validation/validate-document-data.ts";

/**
 * MIX-019: o Document v2 guarda a malha na forma de wire (arrays simples,
 * congeláveis e serializáveis). A validação normaliza v1→v2 e rejeita malha
 * corrompida sem reparar. A avaliação devolve a mesma saída do renderer.
 */

function cubeWire(): EditableMeshWire {
  const cube = evaluateCube({ kind: "cube", dimensions: [1, 1, 1] });
  if (!cube.success) {
    throw new Error(cube.message);
  }
  const mesh = buildEditableMesh(
    {
      positions: cube.value.vertices.map((vertex) => [vertex[0], vertex[1], vertex[2]]),
      faces: cube.value.faces.map((face) => ({ vertexIndices: [...face.vertexIndices] })),
    },
    (() => {
      let next = 0;
      return () => `mesh-element-${(next += 1)}`;
    })(),
  );
  if (!mesh.success) {
    throw new Error(mesh.message);
  }
  return toEditableMeshWire(mesh.value);
}

function meshDocument(wire: EditableMeshWire, schemaVersion: 1 | 2): DocumentData {
  return {
    schemaVersion,
    identifier: "document-001",
    name: "Mesh document",
    units: "meters",
    objects: [
      {
        identifier: "object-001",
        name: "Cube",
        geometryIdentifier: "geometry-001",
        parentIdentifier: null,
        transform: { translation: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        visible: true,
        locked: false,
      },
    ],
    geometries: [{ identifier: "geometry-001", kind: "editableMesh", mesh: wire }],
  };
}

describe("Document v2 com malha editável (MIX-019)", () => {
  it("v1 e v2 validam; a saída é sempre normalizada para v2 congelado", () => {
    const wire = cubeWire();
    const v2 = validateDocumentData(meshDocument(wire, 2));
    expect(v2.success).toBe(true);
    if (!v2.success) {
      return;
    }
    expect(v2.value.schemaVersion).toBe(2);
    const geometry = v2.value.geometries[0];
    expect(geometry?.kind).toBe("editableMesh");
    if (geometry?.kind === "editableMesh") {
      expect(Object.isFrozen(geometry.mesh)).toBe(true);
      expect(Object.isFrozen(geometry.mesh.vertexPositions)).toBe(true);
      expect(Object.isFrozen(geometry.mesh.vertexIds)).toBe(true);
    }

    const v1 = validateDocumentData(meshDocument(wire, 1));
    expect(v1.success).toBe(true);
    if (v1.success) {
      expect(v1.value.schemaVersion).toBe(2);
      expect(canonicalJson(v1.value)).toBe(canonicalJson(v2.value));
    }
  });

  it("rejeita malha com topologia truncada sem reparar (INVALID_DOCUMENT em mesh)", () => {
    const wire = cubeWire();
    const corrupt: EditableMeshWire = {
      ...wire,
      halfEdgeNext: wire.halfEdgeNext.slice(0, -1),
    };
    const result = validateDocumentData(meshDocument(corrupt, 2));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("INVALID_DOCUMENT");
      expect(result.fieldPath).toBe("geometries[0].mesh");
    }
  });

  it("editableMesh é JSON-safe: canonicalJson é estável e re-parseável", () => {
    const validated = validateDocumentData(meshDocument(cubeWire(), 2));
    if (!validated.success) {
      throw new Error(validated.message);
    }
    const canonical = canonicalJson(validated.value);
    expect(JSON.parse(canonical)).toEqual(JSON.parse(canonicalJson(validated.value)));
  });

  it("a geometria avaliada da malha coincide em contagem com o cubo de origem", () => {
    const evaluated = evaluateDocumentGeometry({
      identifier: "geometry-001",
      kind: "editableMesh",
      mesh: cubeWire(),
    } satisfies EditableMeshGeometry);
    expect(evaluated.success).toBe(true);
    if (evaluated.success) {
      expect(evaluated.value.topology).toMatchObject({
        vertexCount: 8,
        edgeCount: 12,
        faceCount: 6,
        triangleCount: 12,
      });
    }
  });

  it("o schema v2 aceita geometria primitiva e malha editável", () => {
    const documentV2Check = compileSchema(documentV2Schema);
    const mesh = validateDocumentData(meshDocument(cubeWire(), 2));
    const primitive = validateDocumentData({
      ...meshDocument(cubeWire(), 2),
      geometries: [
        {
          identifier: "geometry-001",
          kind: "primitive",
          recipe: { kind: "cube", dimensions: [1, 1, 1] },
        },
      ],
    });
    expect(mesh.success).toBe(true);
    expect(primitive.success).toBe(true);
    if (mesh.success && primitive.success) {
      expect(documentV2Check(mesh.value)).toEqual([]);
      expect(documentV2Check(primitive.value)).toEqual([]);
    }
  });
});
