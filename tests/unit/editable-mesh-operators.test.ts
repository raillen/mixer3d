import { describe, expect, it } from "vitest";
import { buildEditableMesh } from "../../src/engine/geometry/editable-mesh/build-editable-mesh.ts";
import { deleteEditableMeshElements } from "../../src/engine/geometry/editable-mesh/delete-elements.ts";
import { diagnoseEditableMesh } from "../../src/engine/geometry/editable-mesh/diagnose-editable-mesh.ts";
import type {
  EditableMesh,
  PolygonSoup,
} from "../../src/engine/geometry/editable-mesh/editable-mesh.ts";
import { evaluateEditableMesh } from "../../src/engine/geometry/editable-mesh/evaluate-editable-mesh.ts";
import { extrudeEditableMeshFaces } from "../../src/engine/geometry/editable-mesh/extrude-faces.ts";
import { insetEditableMeshFaces } from "../../src/engine/geometry/editable-mesh/inset-faces.ts";
import { mergeEditableMeshVertices } from "../../src/engine/geometry/editable-mesh/merge-vertices.ts";
import {
  boundaryLoops,
  validateEditableMesh,
} from "../../src/engine/geometry/editable-mesh/navigate-editable-mesh.ts";
import { serializeEditableMesh } from "../../src/engine/geometry/editable-mesh/serialize-editable-mesh.ts";

function makeIdentifierFactory(prefix = "id"): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}-${next}`;
  };
}

function idAt(ids: readonly string[], slot: number): string {
  const identifier = ids[slot];
  if (identifier === undefined) {
    throw new Error(`Missing identifier at slot ${slot}`);
  }
  return identifier;
}

function buildCubeMesh(): { mesh: EditableMesh; nextId: () => string } {
  const nextId = makeIdentifierFactory("cube");
  const soup: PolygonSoup = {
    positions: [
      [-0.5, -0.5, -0.5],
      [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [-0.5, -0.5, 0.5],
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
    faces: [
      { vertexIndices: [0, 3, 2, 1] }, // -Z
      { vertexIndices: [4, 5, 6, 7] }, // +Z
      { vertexIndices: [0, 1, 5, 4] }, // -Y
      { vertexIndices: [2, 3, 7, 6] }, // +Y
      { vertexIndices: [0, 4, 7, 3] }, // -X
      { vertexIndices: [1, 2, 6, 5] }, // +X
    ],
  };
  const built = buildEditableMesh(soup, nextId);
  if (!built.success) {
    throw new Error(built.message);
  }
  return { mesh: built.value, nextId };
}

function buildTwoQuadGrid(): { mesh: EditableMesh; nextId: () => string } {
  const nextId = makeIdentifierFactory("grid");
  const soup: PolygonSoup = {
    positions: [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
      [2, 1, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
    faces: [{ vertexIndices: [0, 1, 4, 5] }, { vertexIndices: [1, 2, 3, 4] }],
  };
  const built = buildEditableMesh(soup, nextId);
  if (!built.success) {
    throw new Error(built.message);
  }
  return { mesh: built.value, nextId };
}

describe("extrudeEditableMeshFaces", () => {
  it("extrude 1 face do cubo ao longo da normal sem mutar entrada", () => {
    const { mesh, nextId } = buildCubeMesh();
    const before = serializeEditableMesh(mesh);
    const frontFaceId = idAt(mesh.faceIds, 1);
    const extruded = extrudeEditableMeshFaces(mesh, [frontFaceId], 0.5, nextId);
    expect(extruded.success).toBe(true);
    expect(serializeEditableMesh(mesh)).toBe(before);
    if (!extruded.success) {
      return;
    }
    expect(validateEditableMesh(extruded.value.mesh)).toEqual([]);
    expect(boundaryLoops(extruded.value.mesh)).toEqual([]);
    expect(extruded.value.mesh.vertexIds).toHaveLength(12);
    expect(extruded.value.mesh.edgeIds).toHaveLength(20);
    expect(extruded.value.mesh.faceIds).toHaveLength(10);
    expect(extruded.value.createdVertexIdentifiers).toHaveLength(4);
    expect(extruded.value.createdFaceIdentifiers).toHaveLength(4);
    expect(extruded.value.remap).toEqual([
      {
        oldIdentifier: frontFaceId,
        newIdentifiers: [frontFaceId, ...extruded.value.createdFaceIdentifiers],
      },
    ]);
    const evaluated = evaluateEditableMesh(extruded.value.mesh);
    expect(evaluated.success).toBe(true);
    if (evaluated.success) {
      expect(evaluated.value.localBounds.maximum[2]).toBeCloseTo(1.0, 6);
    }
  });

  it("extrude região contígua de 2 faces adjacentes em grade sem paredes internas", () => {
    const { mesh, nextId } = buildTwoQuadGrid();
    const extruded = extrudeEditableMeshFaces(mesh, [...mesh.faceIds], 1.0, nextId);
    expect(extruded.success).toBe(true);
    if (!extruded.success) {
      return;
    }
    expect(validateEditableMesh(extruded.value.mesh)).toEqual([]);
    expect(extruded.value.mesh.faceIds).toHaveLength(8);
    expect(boundaryLoops(extruded.value.mesh)).toHaveLength(1);
  });

  it("rejeita distância zero, direção nula e seleção bowtie não manifold", () => {
    const { mesh, nextId } = buildCubeMesh();
    const face0 = idAt(mesh.faceIds, 0);
    expect(extrudeEditableMeshFaces(mesh, [face0], 0, nextId).success).toBe(false);
    expect(extrudeEditableMeshFaces(mesh, [face0], 1, nextId, [0, 0, 0]).success).toBe(false);

    const gridIds = makeIdentifierFactory("checker");
    const grid = buildEditableMesh(
      {
        positions: [
          [0, 0, 0],
          [1, 0, 0],
          [2, 0, 0],
          [0, 1, 0],
          [1, 1, 0],
          [2, 1, 0],
          [0, 2, 0],
          [1, 2, 0],
          [2, 2, 0],
        ],
        faces: [
          { vertexIndices: [0, 1, 4, 3] },
          { vertexIndices: [1, 2, 5, 4] },
          { vertexIndices: [3, 4, 7, 6] },
          { vertexIndices: [4, 5, 8, 7] },
        ],
      },
      gridIds,
    );
    expect(grid.success).toBe(true);
    if (!grid.success) {
      return;
    }
    const bowtie = extrudeEditableMeshFaces(
      grid.value,
      [idAt(grid.value.faceIds, 0), idAt(grid.value.faceIds, 3)],
      0.5,
      gridIds,
    );
    expect(bowtie.success).toBe(false);
    if (!bowtie.success) {
      expect(bowtie.code).toBe("NON_MANIFOLD_VERTEX");
    }
  });
});

describe("insetEditableMeshFaces", () => {
  it("aplica inset em modo individual e region preservando topologia e remap", () => {
    const { mesh, nextId } = buildCubeMesh();
    const faceId = idAt(mesh.faceIds, 1);
    const individual = insetEditableMeshFaces(mesh, [faceId], 0.15, "individual", nextId);
    expect(individual.success).toBe(true);
    if (!individual.success) {
      return;
    }
    expect(validateEditableMesh(individual.value.mesh)).toEqual([]);
    expect(individual.value.mesh.vertexIds).toHaveLength(12);
    expect(individual.value.mesh.faceIds).toHaveLength(10);
    expect(individual.value.remap[0]?.newIdentifiers).toHaveLength(5);

    const grid = buildTwoQuadGrid();
    const region = insetEditableMeshFaces(
      grid.mesh,
      [...grid.mesh.faceIds],
      0.1,
      "region",
      grid.nextId,
    );
    expect(region.success).toBe(true);
    if (region.success) {
      expect(validateEditableMesh(region.value.mesh)).toEqual([]);
      expect(region.value.mesh.faceIds).toHaveLength(8);
    }
  });

  it("rejeita offset excessivo que causa inversão ou colapso sem mutar entrada", () => {
    const { mesh, nextId } = buildCubeMesh();
    const before = serializeEditableMesh(mesh);
    const collapsed = insetEditableMeshFaces(
      mesh,
      [idAt(mesh.faceIds, 0)],
      0.8,
      "individual",
      nextId,
    );
    expect(collapsed.success).toBe(false);
    expect(serializeEditableMesh(mesh)).toBe(before);
  });
});

describe("mergeEditableMeshVertices", () => {
  it("recusa colapsar aresta de face triangular sem flag explícita removeDegenerateFaces", () => {
    const triIds = makeIdentifierFactory("tri");
    const built = buildEditableMesh(
      {
        positions: [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 2] }, { vertexIndices: [0, 2, 3] }],
      },
      triIds,
    );
    expect(built.success).toBe(true);
    if (!built.success) {
      return;
    }
    const mesh = built.value;
    const v1 = idAt(mesh.vertexIds, 1);
    const v2 = idAt(mesh.vertexIds, 2);
    const rejected = mergeEditableMeshVertices(
      mesh,
      { vertexIdentifiers: [v1, v2], mode: "center" },
      triIds,
    );
    expect(rejected.success).toBe(false);

    const allowed = mergeEditableMeshVertices(
      mesh,
      { vertexIdentifiers: [v1, v2], mode: "first", removeDegenerateFaces: true },
      triIds,
    );
    expect(allowed.success).toBe(true);
    if (!allowed.success) {
      return;
    }
    expect(allowed.value.changed).toBe(true);
    expect(validateEditableMesh(allowed.value.mesh)).toEqual([]);
    expect(allowed.value.mesh.vertexIds).toHaveLength(3);
    expect(allowed.value.mesh.faceIds).toHaveLength(1);
    expect(allowed.value.remap).toContainEqual({
      oldIdentifier: idAt(mesh.faceIds, 0),
      newIdentifiers: [],
    });
  });

  it("byDistance mescla vértices sobrepostos e retorna changed:false quando nenhum está próximo", () => {
    const { mesh, nextId } = buildCubeMesh();
    const noop = mergeEditableMeshVertices(
      mesh,
      { vertexIdentifiers: [], mode: "byDistance", tolerance: 0.01 },
      nextId,
    );
    expect(noop.success).toBe(true);
    if (noop.success) {
      expect(noop.value.changed).toBe(false);
    }

    const dupId = makeIdentifierFactory("dup");
    const quadWithTinyEdge = buildEditableMesh(
      {
        positions: [
          [0, 0, 0],
          [1e-5, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 2, 3, 4] }],
      },
      dupId,
    );
    expect(quadWithTinyEdge.success).toBe(true);
    if (!quadWithTinyEdge.success) {
      return;
    }
    const merged = mergeEditableMeshVertices(
      quadWithTinyEdge.value,
      { vertexIdentifiers: [], mode: "byDistance", tolerance: 1e-3 },
      dupId,
    );
    expect(merged.success).toBe(true);
    if (merged.success) {
      expect(merged.value.changed).toBe(true);
      expect(merged.value.mesh.vertexIds).toHaveLength(4);
      expect(validateEditableMesh(merged.value.mesh)).toEqual([]);
    }
  });
});

describe("deleteEditableMeshElements", () => {
  it("exclui face criando borda aberta; nunca reutiliza ID deletado; exclui vértices em cascata", () => {
    const { mesh, nextId } = buildCubeMesh();
    const deletedFaceId = idAt(mesh.faceIds, 0);
    const afterFaceDelete = deleteEditableMeshElements(mesh, "face", [deletedFaceId], nextId);
    expect(afterFaceDelete.success).toBe(true);
    if (!afterFaceDelete.success) {
      return;
    }
    expect(validateEditableMesh(afterFaceDelete.value.mesh)).toEqual([]);
    expect(afterFaceDelete.value.mesh.faceIds).toHaveLength(5);
    expect(boundaryLoops(afterFaceDelete.value.mesh)).toHaveLength(1);
    expect(afterFaceDelete.value.deletedIdentifiers).toContain(deletedFaceId);

    const cornerId = idAt(mesh.vertexIds, 0);
    const afterVertexDelete = deleteEditableMeshElements(mesh, "vertex", [cornerId], nextId);
    expect(afterVertexDelete.success).toBe(true);
    if (afterVertexDelete.success) {
      expect(validateEditableMesh(afterVertexDelete.value.mesh)).toEqual([]);
      expect(afterVertexDelete.value.mesh.faceIds).toHaveLength(3);
      expect(afterVertexDelete.value.mesh.vertexIds).toHaveLength(7);
    }

    const empty = deleteEditableMeshElements(mesh, "face", [...mesh.faceIds], nextId);
    expect(empty.success).toBe(false);
  });
});

describe("diagnoseEditableMesh (Geometry Doctor)", () => {
  it("reporta limpa em cubo fechado e info de borda em cubo aberto", () => {
    const { mesh, nextId } = buildCubeMesh();
    expect(diagnoseEditableMesh(mesh, "object-1")).toEqual({
      valid: true,
      boundaryLoopCount: 0,
      findings: [],
    });

    const opened = deleteEditableMeshElements(mesh, "face", [idAt(mesh.faceIds, 0)], nextId);
    expect(opened.success).toBe(true);
    if (!opened.success) {
      return;
    }
    const openReport = diagnoseEditableMesh(opened.value.mesh, "object-1");
    expect(openReport.valid).toBe(true);
    expect(openReport.boundaryLoopCount).toBe(1);
    expect(openReport.findings).toHaveLength(1);
    expect(openReport.findings[0]?.severity).toBe("info");
  });

  it("detecta face não planar, autointersectante e vértices sobrepostos com remediação", () => {
    const docIds = makeIdentifierFactory("doc");
    const nonPlanar = buildEditableMesh(
      {
        positions: [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0.25],
          [0, 1, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 2, 3] }],
      },
      docIds,
    );
    expect(nonPlanar.success).toBe(true);
    if (nonPlanar.success) {
      const report = diagnoseEditableMesh(nonPlanar.value, "object-np");
      expect(report.valid).toBe(false);
      expect(report.findings.some((f) => f.remediationCommandIdentifier === "mesh.splitFace")).toBe(
        true,
      );
    }

    const overlapping = buildEditableMesh(
      {
        positions: [
          [0, 0, 0],
          [1e-7, 0, 0],
          [1, 0, 0],
          [0, 1, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 2, 3] }],
      },
      docIds,
    );
    expect(overlapping.success).toBe(true);
    if (overlapping.success) {
      const report = diagnoseEditableMesh(overlapping.value, "object-dup");
      expect(report.valid).toBe(false);
      expect(
        report.findings.some((f) => f.remediationCommandIdentifier === "mesh.mergeVertices"),
      ).toBe(true);
    }

    const bowtie = buildEditableMesh(
      {
        positions: [
          [0, 0, 0],
          [1, 1, 0],
          [1, 0, 0],
          [0, 1, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 2, 3] }],
      },
      docIds,
    );
    expect(bowtie.success).toBe(true);
    if (bowtie.success) {
      const report = diagnoseEditableMesh(bowtie.value, "object-bow");
      expect(report.valid).toBe(false);
      expect(
        report.findings.some((f) => f.remediationCommandIdentifier === "mesh.deleteElements"),
      ).toBe(true);
    }
  });
});
