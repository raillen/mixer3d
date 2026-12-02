import { describe, expect, it } from "vitest";
import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { HalfedgeDS } from "three-mesh-halfedge/build/index.esm.js";
import fixture from "../../docs/10-contracts/fixtures/cube-mathematics.json";
import { buildHalfEdgeMesh } from "../../experiments/half-edge/build-half-edge-mesh.ts";
import {
  concaveNGonSoup,
  createDeterministicIdentifierSource,
  cubeSoupFromFixture,
  nonManifoldEdgeSoup,
  nonManifoldVertexSoup,
  openPlaneSoup,
} from "../../experiments/half-edge/corpus.ts";
import type {
  CreateIdentifier,
  HalfEdgeMesh,
  HalfEdgeResult,
  PolygonSoup,
} from "../../experiments/half-edge/half-edge-mesh.ts";
import {
  buildLibraryFromSoup,
  libraryBoundaryHalfEdges,
  libraryFaceLoop,
} from "../../experiments/half-edge/library-half-edge-adapter.ts";
import {
  boundaryHalfEdgeSlots,
  boundaryLoops,
  faceHalfEdgeLoop,
  faceSlotByIdentifier,
  faceVertexSlots,
  validateHalfEdgeMesh,
} from "../../experiments/half-edge/navigate-half-edge-mesh.ts";
import {
  deserializeHalfEdgeMesh,
  serializeHalfEdgeMesh,
} from "../../experiments/half-edge/serialize-half-edge-mesh.ts";
import { splitFaceBetweenCorners } from "../../experiments/half-edge/split-face.ts";

const cubeSoup = cubeSoupFromFixture(fixture.unitCube);

function expectSuccess<Value>(result: HalfEdgeResult<Value>): Value {
  if (!result.success) {
    throw new Error(`${result.code} ${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

function buildOwn(soup: PolygonSoup, source?: CreateIdentifier): HalfEdgeMesh {
  return expectSuccess(buildHalfEdgeMesh(soup, source ?? createDeterministicIdentifierSource()));
}

describe("MIX-012 spike — implementação própria half-edge", () => {
  it("cube do fixture: topologia, loops de face e posições fiéis ao corpus", () => {
    const mesh = buildOwn(cubeSoup);

    expect(mesh.vertexIds.length).toBe(fixture.unitCube.topology.vertexCount);
    expect(mesh.edgeIds.length).toBe(fixture.unitCube.topology.edgeCount);
    expect(mesh.faceIds.length).toBe(fixture.unitCube.topology.faceCount);
    expect(mesh.halfEdgeIds.length).toBe(2 * fixture.unitCube.topology.edgeCount);
    expect(validateHalfEdgeMesh(mesh)).toEqual([]);
    expect(boundaryHalfEdgeSlots(mesh)).toEqual([]);

    fixture.unitCube.faces.forEach((face, faceIndex) => {
      expect(faceVertexSlots(mesh, faceIndex)).toEqual(face.vertexIndices);
    });
    expect(Array.from(mesh.vertexPositions)).toEqual(fixture.unitCube.vertices.flat());
  });

  it("open plane: borda fechada de 8 half-edges, sem costura interna exposta", () => {
    const mesh = buildOwn(openPlaneSoup());

    expect(validateHalfEdgeMesh(mesh)).toEqual([]);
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
    expect(validateHalfEdgeMesh(mesh)).toEqual([]);

    const split = expectSuccess(splitFaceBetweenCorners(mesh, 0, 0, 3, source));
    expect(validateHalfEdgeMesh(split.mesh)).toEqual([]);
    expect(split.mesh.faceIds.length).toBe(2);
    expect(faceVertexSlots(split.mesh, 0)).toEqual([0, 1, 2, 3]);
    expect(faceVertexSlots(split.mesh, 1)).toEqual([3, 4, 5, 0]);
  });

  it("rejeita non-manifold de aresta e de vértice com códigos distintos", () => {
    const edgeResult = buildHalfEdgeMesh(
      nonManifoldEdgeSoup(),
      createDeterministicIdentifierSource(),
    );
    expect(edgeResult.success).toBe(false);
    if (!edgeResult.success) {
      expect(edgeResult.code).toBe("NON_MANIFOLD_EDGE");
    }

    const vertexResult = buildHalfEdgeMesh(
      nonManifoldVertexSoup(),
      createDeterministicIdentifierSource(),
    );
    expect(vertexResult.success).toBe(false);
    if (!vertexResult.success) {
      expect(vertexResult.code).toBe("NON_MANIFOLD_VERTEX");
    }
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
    const result = buildHalfEdgeMesh(soup, createDeterministicIdentifierSource());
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

    expect(validateHalfEdgeMesh(split.mesh)).toEqual([]);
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
    expect(validateHalfEdgeMesh(mesh)).toEqual([]);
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
    // Piece A keeps original corners 0,1; piece B keeps original corners 2,3.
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
    // Diagonal corners inherit from the source corner at the same vertex.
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
      const restored = expectSuccess(deserializeHalfEdgeMesh(serializeHalfEdgeMesh(original)));
      expect(validateHalfEdgeMesh(restored)).toEqual([]);
      expect(serializeHalfEdgeMesh(restored)).toBe(serializeHalfEdgeMesh(original));
    }
  });

  it("desserialização rejeita dados corrompidos sem reparar", () => {
    const mesh = buildOwn(cubeSoup);
    const wire = serializeHalfEdgeMesh(mesh);
    const corruptions = [
      wire.replace('"schemaVersion":1', '"schemaVersion":2'),
      wire.replace('"vertexIds":[', '"vertexIds":"not-an-array"'),
      wire.replace(/"halfEdgeTwin":\[\d+,/, '"halfEdgeTwin":[999,'),
      wire.replace('"vertexPositions":[', '"vertexPositions":[1e999,'),
      "{not json",
    ];
    for (const corrupt of corruptions) {
      const result = deserializeHalfEdgeMesh(corrupt);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.code).toBe("INVALID_INPUT");
      }
    }
  });

  it("desserialização rejeita topologia/material fracionários sem truncar (MIX-012-F01)", () => {
    const mesh = buildOwn(cubeSoup);
    const wire = serializeHalfEdgeMesh(mesh);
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
      const result = deserializeHalfEdgeMesh(testCase.corrupt);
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

describe("MIX-012 spike — three-mesh-halfedge 1.0.3 (MIT, devDependency)", () => {
  it("mesmo corpus polygon soup: cube com 6 quads via addVertex/addEdge/addFace", () => {
    const structure = buildLibraryFromSoup(cubeSoup);

    expect(structure.vertices.length).toBe(8);
    expect(structure.halfedges.length).toBe(24);
    expect(structure.faces.length).toBe(6);
    expect(libraryFaceLoop(structure.faces[0] ?? throwMissing()).length).toBe(4);
    const firstFaceVertices = libraryFaceLoop(structure.faces[0] ?? throwMissing()).map(
      (halfedge) => halfedge.vertex.position.toArray(),
    );
    expect(firstFaceVertices).toEqual([
      [-0.5, -0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, -0.5, -0.5],
    ]);
  });

  it("setFromGeometry é triangle-only: cube vira 12 triângulos, não 6 quads", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(fixture.unitCube.vertices.flat(), 3),
    );
    geometry.setIndex([...fixture.unitCube.triangleIndices]);
    const structure = new HalfedgeDS();
    structure.setFromGeometry(geometry, 1e-9);

    expect(structure.vertices.length).toBe(8);
    expect(structure.faces.length).toBe(12);
    for (const face of structure.faces) {
      expect(libraryFaceLoop(face).length).toBe(3);
    }
  });

  it("open plane e n-gon côncavo: borda e loop preservados", () => {
    const plane = buildLibraryFromSoup(openPlaneSoup());
    expect(libraryBoundaryHalfEdges(plane).length).toBe(8);
    expect(plane.faces.length).toBe(4);

    const concave = buildLibraryFromSoup(concaveNGonSoup());
    expect(libraryFaceLoop(concave.faces[0] ?? throwMissing()).length).toBe(6);
  });

  it("non-manifold de aresta lança; bowtie de vértice é aceito (divergência documentada)", () => {
    expect(() => buildLibraryFromSoup(nonManifoldEdgeSoup())).toThrow(
      /Halfedge already has a face/,
    );
    const bowtie = buildLibraryFromSoup(nonManifoldVertexSoup());
    expect(bowtie.faces.length).toBe(2);
  });

  it("cutFace faz split diagonal equivalente ao da implementação própria", () => {
    const structure = buildLibraryFromSoup(cubeSoup);
    const face = structure.faces[0] ?? throwMissing();
    const vertices = libraryFaceLoop(face).map((halfedge) => halfedge.vertex);
    const cutting = structure.cutFace(
      face,
      vertices[0] ?? throwMissing(),
      vertices[2] ?? throwMissing(),
      true,
    );

    expect(structure.faces.length).toBe(7);
    expect(libraryFaceLoop(cutting.face ?? throwMissing()).length).toBe(3);
    expect(libraryFaceLoop(cutting.twin.face ?? throwMissing()).length).toBe(3);
  });

  it("splitEdge: lado twin perde o vértice novo e 2 links next.prev ficam quebrados (defeito)", () => {
    const structure = buildLibraryFromSoup(cubeSoup);
    const target =
      structure.halfedges.find((halfedge) => halfedge.face && halfedge.twin.face) ?? throwMissing();
    const twinFace = target.twin.face ?? throwMissing();
    const newVertex = structure.splitEdge(target, new Vector3(-0.5, 0, -0.5));

    expect(libraryFaceLoop(target.face ?? throwMissing()).length).toBe(5);
    expect(libraryFaceLoop(target.face ?? throwMissing()).some((h) => h.vertex === newVertex)).toBe(
      true,
    );
    // Defeito observado: o loop next do lado twin não recebe o vértice novo.
    expect(libraryFaceLoop(twinFace).length).toBe(4);
    expect(libraryFaceLoop(twinFace).some((halfedge) => halfedge.vertex === newVertex)).toBe(false);
    const brokenPreviousLinks = structure.halfedges.filter(
      (halfedge) => halfedge.next.prev !== halfedge,
    ).length;
    expect(brokenPreviousLinks).toBe(2);
  });

  it("prevLoop percorre next (defeito de copy-paste observado)", () => {
    const structure = buildLibraryFromSoup(concaveNGonSoup());
    const start = (structure.faces[0] ?? throwMissing()).halfedge;
    const forward = [...start.nextLoop()].map((halfedge) => halfedge.id);
    const backward = [...start.prevLoop()].map((halfedge) => halfedge.id);
    expect(backward).toEqual(forward);
  });

  it("identidade: contador global de vértice, halfedge id derivado, face sem id", () => {
    const first = buildLibraryFromSoup(cubeSoup);
    const second = buildLibraryFromSoup(cubeSoup);
    const firstVertexId = (first.vertices[0] ?? throwMissing()).id;
    const secondVertexId = (second.vertices[0] ?? throwMissing()).id;
    expect(typeof firstVertexId).toBe("number");
    expect(secondVertexId).toBeGreaterThan(firstVertexId);

    const halfedge = first.halfedges[0] ?? throwMissing();
    expect(halfedge.id).toBe(`${halfedge.vertex.id}-${halfedge.twin.vertex.id}`);
    expect("id" in (first.faces[0] ?? throwMissing())).toBe(false);
  });

  it("sem API de serialização e sem atributos por corner na estrutura", () => {
    const structure = buildLibraryFromSoup(cubeSoup);
    expect("serialize" in structure).toBe(false);
    expect("toJSON" in structure).toBe(false);
    const halfedge = structure.halfedges[0] ?? throwMissing();
    expect("uv" in halfedge).toBe(false);
    expect("normal" in halfedge).toBe(false);
    expect("material" in halfedge).toBe(false);
  });

  it("importar a biblioteca polui Array.prototype globalmente (clear/remove)", () => {
    expect(typeof [].remove).toBe("function");
    expect(typeof [].clear).toBe("function");
  });
});

function throwMissing(): never {
  throw new Error("Elemento esperado ausente no corpus.");
}
