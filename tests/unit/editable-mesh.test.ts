import { describe, expect, it } from "vitest";
import fixture from "../../docs/10-contracts/fixtures/cube-mathematics.json";
import {
  concaveNGonSoup,
  createDeterministicIdentifierSource,
  cubeSoupFromFixture,
  nonManifoldEdgeSoup,
  nonManifoldVertexSoup,
  openPlaneSoup,
} from "../../experiments/half-edge/corpus.ts";
import { buildEditableMesh } from "../../src/engine/geometry/editable-mesh/build-editable-mesh.ts";
import type {
  CreateIdentifier,
  EditableMesh,
  EditableMeshResult,
  PolygonSoup,
} from "../../src/engine/geometry/editable-mesh/editable-mesh.ts";
import {
  boundaryHalfEdgeSlots,
  boundaryLoops,
  faceHalfEdgeLoop,
  faceSlotByIdentifier,
  faceVertexSlots,
  validateEditableMesh,
} from "../../src/engine/geometry/editable-mesh/navigate-editable-mesh.ts";
import {
  deserializeEditableMesh,
  serializeEditableMesh,
} from "../../src/engine/geometry/editable-mesh/serialize-editable-mesh.ts";
import { splitFaceBetweenCorners } from "../../src/engine/geometry/editable-mesh/split-face.ts";

const cubeSoup = cubeSoupFromFixture(fixture.unitCube);

function expectSuccess<Value>(result: EditableMeshResult<Value>): Value {
  if (!result.success) {
    throw new Error(`${result.code} ${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

function buildOwn(soup: PolygonSoup, source?: CreateIdentifier): EditableMesh {
  return expectSuccess(buildEditableMesh(soup, source ?? createDeterministicIdentifierSource()));
}

describe("kernel editable mesh (v0.4)", () => {
  it("cube do fixture: topologia, loops de face e posições fiéis ao corpus", () => {
    const mesh = buildOwn(cubeSoup);

    expect(mesh.vertexIds.length).toBe(fixture.unitCube.topology.vertexCount);
    expect(mesh.edgeIds.length).toBe(fixture.unitCube.topology.edgeCount);
    expect(mesh.faceIds.length).toBe(fixture.unitCube.topology.faceCount);
    expect(mesh.halfEdgeIds.length).toBe(2 * fixture.unitCube.topology.edgeCount);
    expect(validateEditableMesh(mesh)).toEqual([]);
    expect(boundaryHalfEdgeSlots(mesh)).toEqual([]);

    fixture.unitCube.faces.forEach((face, faceIndex) => {
      expect(faceVertexSlots(mesh, faceIndex)).toEqual(face.vertexIndices);
    });
    expect(Array.from(mesh.vertexPositions)).toEqual(fixture.unitCube.vertices.flat());
  });

  it("open plane: borda fechada de 8 half-edges, sem costura interna exposta", () => {
    const mesh = buildOwn(openPlaneSoup());

    expect(validateEditableMesh(mesh)).toEqual([]);
    expect(mesh.faceIds.length).toBe(4);
    expect(boundaryHalfEdgeSlots(mesh).length).toBe(8);
    const loops = boundaryLoops(mesh);
    expect(loops.length).toBe(1);
    expect(loops[0]?.length).toBe(8);
    for (const slot of boundaryHalfEdgeSlots(mesh)) {
      expect(mesh.halfEdgeFace[slot]).toBe(-1);
      expect(mesh.cornerMaterial[slot]).toBe(-1);
    }
  });

  it("n-gon côncavo: loop de 6 corners preservado e split diagonal válido", () => {
    const source = createDeterministicIdentifierSource();
    const mesh = buildOwn(concaveNGonSoup(), source);

    expect(faceHalfEdgeLoop(mesh, 0).length).toBe(6);
    expect(validateEditableMesh(mesh)).toEqual([]);

    const split = expectSuccess(splitFaceBetweenCorners(mesh, 0, 0, 3, source));
    expect(validateEditableMesh(split.mesh)).toEqual([]);
    expect(split.mesh.faceIds.length).toBe(2);
    expect(faceVertexSlots(split.mesh, 0)).toEqual([0, 1, 2, 3]);
    expect(faceVertexSlots(split.mesh, 1)).toEqual([3, 4, 5, 0]);
  });

  it("rejeita non-manifold de aresta e de vértice com códigos distintos", () => {
    const edgeResult = buildEditableMesh(
      nonManifoldEdgeSoup(),
      createDeterministicIdentifierSource(),
    );
    expect(edgeResult.success).toBe(false);
    if (!edgeResult.success) {
      expect(edgeResult.code).toBe("NON_MANIFOLD_EDGE");
    }

    const vertexResult = buildEditableMesh(
      nonManifoldVertexSoup(),
      createDeterministicIdentifierSource(),
    );
    expect(vertexResult.success).toBe(false);
    if (!vertexResult.success) {
      expect(vertexResult.code).toBe("NON_MANIFOLD_VERTEX");
    }
  });

  it("limite documentado: bowtie interior é aceito (navegação não cruza leques)", () => {
    // Dois tetraedros fechados que compartilham apenas o vértice 0.
    const interiorBowtie: PolygonSoup = {
      positions: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
        [-1, 0, 0],
        [0, -1, 0],
        [0, 0, -1],
      ],
      faces: [
        { vertexIndices: [0, 2, 1] },
        { vertexIndices: [0, 1, 3] },
        { vertexIndices: [1, 2, 3] },
        { vertexIndices: [2, 0, 3] },
        { vertexIndices: [0, 4, 5] },
        { vertexIndices: [0, 6, 4] },
        { vertexIndices: [4, 6, 5] },
        { vertexIndices: [5, 6, 0] },
      ],
    };
    const mesh = buildOwn(interiorBowtie);

    expect(validateEditableMesh(mesh)).toEqual([]);
    expect(boundaryHalfEdgeSlots(mesh)).toEqual([]);
  });

  it.each<{ name: string; soup: PolygonSoup }>([
    {
      name: "posição NaN",
      soup: { positions: [[Number.NaN, 0, 0]], faces: [{ vertexIndices: [0, 0, 0] }] },
    },
    {
      name: "face com menos de 3 corners",
      soup: {
        positions: [
          [0, 0, 0],
          [1, 0, 0],
        ],
        faces: [{ vertexIndices: [0, 1] }],
      },
    },
    {
      name: "índice fora da faixa",
      soup: { positions: [[0, 0, 0]], faces: [{ vertexIndices: [0, 1, 2] }] },
    },
    {
      name: "vértice repetido na face",
      soup: {
        positions: [
          [0, 0, 0],
          [1, 0, 0],
          [0, 1, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 0] }],
      },
    },
  ])("rejeita entrada inválida: $name", ({ soup }) => {
    const result = buildEditableMesh(soup, createDeterministicIdentifierSource());
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("INVALID_INPUT");
    }
  });

  it("split de face do cube: remap old→many, elementos criados, input intacto", () => {
    const source = createDeterministicIdentifierSource();
    const mesh = buildOwn(cubeSoup, source);
    const oldFaceIdentifier = mesh.faceIds[0] ?? "";
    const inputHalfEdgeCount = mesh.halfEdgeIds.length;

    const split = expectSuccess(splitFaceBetweenCorners(mesh, 0, 0, 2, source));

    expect(validateEditableMesh(split.mesh)).toEqual([]);
    expect(split.mesh.faceIds.length).toBe(7);
    expect(faceVertexSlots(split.mesh, 0)).toEqual([0, 3, 2]);
    expect(faceVertexSlots(split.mesh, 6)).toEqual([2, 1, 0]);
    expect(split.remap).toEqual([
      {
        oldIdentifier: oldFaceIdentifier,
        newIdentifiers: [oldFaceIdentifier, split.mesh.faceIds[6]],
      },
    ]);
    expect(split.deletedIdentifiers).toEqual([]);
    expect(split.createdFaceIdentifiers).toEqual([split.mesh.faceIds[6]]);
    for (const identifier of split.createdHalfEdgeIdentifiers) {
      expect(split.mesh.halfEdgeIds).toContain(identifier);
    }
    for (const identifier of split.createdEdgeIdentifiers) {
      expect(split.mesh.edgeIds).toContain(identifier);
    }
    expect(faceSlotByIdentifier(split.mesh, oldFaceIdentifier)).toBe(0);

    expect(mesh.faceIds.length).toBe(6);
    expect(mesh.halfEdgeIds.length).toBe(inputHalfEdgeCount);
    expect(validateEditableMesh(mesh)).toEqual([]);
  });

  it("split rejeita corners adjacentes, iguais ou fora da faixa", () => {
    const mesh = buildOwn(cubeSoup);
    for (const [cornerA, cornerB] of [
      [0, 1],
      [0, 3],
      [2, 2],
      [0, 9],
    ]) {
      const result = splitFaceBetweenCorners(
        mesh,
        0,
        cornerA ?? 0,
        cornerB ?? 0,
        createDeterministicIdentifierSource(),
      );
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe("INVALID_INPUT");
      }
    }
  });

  it("atributos por corner: preservados no split e herdados pela diagonal", () => {
    const soup: PolygonSoup = {
      positions: cubeSoup.positions,
      faces: cubeSoup.faces.map((face, faceIndex) => ({
        vertexIndices: face.vertexIndices,
        cornerUv: face.vertexIndices.map((_, cornerIndex): [number, number] => [
          cornerIndex,
          faceIndex,
        ]),
        cornerMaterial: face.vertexIndices.map(() => faceIndex % 2),
      })),
    };
    const source = createDeterministicIdentifierSource();
    const mesh = buildOwn(soup, source);
    const split = expectSuccess(splitFaceBetweenCorners(mesh, 0, 0, 2, source));
    const result = split.mesh;

    const pieceA = faceHalfEdgeLoop(result, 0);
    const pieceB = faceHalfEdgeLoop(result, 6);
    // Peça A mantém os corners originais 0,1; peça B mantém 2,3.
    for (const [piece, expectedCorners] of [
      [pieceA, [0, 1]],
      [pieceB, [2, 3]],
    ] as const) {
      for (const [position, cornerIndex] of expectedCorners.entries()) {
        const slot = piece[position] ?? -1;
        expect(result.cornerUv[slot * 2]).toBe(cornerIndex);
        expect(result.cornerUv[slot * 2 + 1]).toBe(0);
        expect(result.cornerMaterial[slot]).toBe(0);
      }
    }
    // Corners da diagonal herdam do corner de origem no mesmo vértice.
    const diagonalA = pieceA[2] ?? -1;
    const diagonalB = pieceB[2] ?? -1;
    expect(result.cornerUv[diagonalA * 2]).toBe(2);
    expect(result.cornerUv[diagonalB * 2]).toBe(0);
    expect(result.cornerMaterial[diagonalA]).toBe(0);
    expect(result.cornerMaterial[diagonalB]).toBe(0);
  });

  it("serialização roundtrip preserva estrutura, atributos e IDs", () => {
    const source = createDeterministicIdentifierSource();
    const mesh = buildOwn(cubeSoup, source);
    const split = expectSuccess(splitFaceBetweenCorners(mesh, 0, 0, 2, source));
    const plane = buildOwn(openPlaneSoup());

    for (const original of [mesh, split.mesh, plane]) {
      const restored = expectSuccess(deserializeEditableMesh(serializeEditableMesh(original)));
      expect(validateEditableMesh(restored)).toEqual([]);
      expect(serializeEditableMesh(restored)).toBe(serializeEditableMesh(original));
    }
  });

  it("desserialização rejeita dados corrompidos sem reparar", () => {
    const mesh = buildOwn(cubeSoup);
    const wire = serializeEditableMesh(mesh);
    const corruptions = [
      wire.replace('"schemaVersion":1', '"schemaVersion":2'),
      wire.replace('"vertexIds":[', '"vertexIds":"not-an-array"'),
      wire.replace(/"halfEdgeTwin":\[\d+,/, '"halfEdgeTwin":[999,'),
      wire.replace('"vertexPositions":[', '"vertexPositions":[1e999,'),
      "{not json",
    ];
    for (const corrupt of corruptions) {
      const result = deserializeEditableMesh(corrupt);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe("INVALID_INPUT");
      }
    }
  });

  it("desserialização rejeita topologia/material fracionários sem truncar (MIX-012-F01)", () => {
    const mesh = buildOwn(cubeSoup);
    const wire = serializeEditableMesh(mesh);
    const fractionalCases = [
      {
        corrupt: wire.replace(/"vertexHalfEdge":\[-?\d+,/, '"vertexHalfEdge":[0.5,'),
        fieldPath: "vertexHalfEdge",
      },
      {
        corrupt: wire.replace(/"cornerMaterial":\[-?\d+,/, '"cornerMaterial":[0.5,'),
        fieldPath: "cornerMaterial",
      },
    ];
    for (const testCase of fractionalCases) {
      expect(testCase.corrupt).not.toBe(wire);
      const result = deserializeEditableMesh(testCase.corrupt);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe("INVALID_INPUT");
        expect(result.fieldPath).toBe(testCase.fieldPath);
      }
    }
  });

  it("IDs estáveis e opacos: únicos, independentes de slot, preservados no split", () => {
    const source = createDeterministicIdentifierSource();
    const mesh = buildOwn(cubeSoup, source);
    const identifiersBefore = [...mesh.faceIds];
    const split = expectSuccess(splitFaceBetweenCorners(mesh, 0, 0, 2, source));

    expect(new Set(split.mesh.faceIds).size).toBe(split.mesh.faceIds.length);
    expect(new Set(split.mesh.halfEdgeIds).size).toBe(split.mesh.halfEdgeIds.length);
    expect(split.mesh.faceIds.slice(0, 6)).toEqual(identifiersBefore);
    expect(faceSlotByIdentifier(split.mesh, identifiersBefore[1] ?? "")).toBe(1);
  });
});
