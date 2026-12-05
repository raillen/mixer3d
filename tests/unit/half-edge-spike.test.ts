import { describe, expect, it } from "vitest";
import { BufferGeometry, Float32BufferAttribute, Vector3 } from "three";
import { HalfedgeDS } from "three-mesh-halfedge/build/index.esm.js";
import fixture from "../../docs/10-contracts/fixtures/cube-mathematics.json";
import {
  concaveNGonSoup,
  cubeSoupFromFixture,
  nonManifoldEdgeSoup,
  nonManifoldVertexSoup,
  openPlaneSoup,
} from "../../experiments/half-edge/corpus.ts";
import {
  buildLibraryFromSoup,
  libraryBoundaryHalfEdges,
  libraryFaceLoop,
} from "../../experiments/half-edge/library-half-edge-adapter.ts";

/**
 * MIX-012: comparação com three-mesh-halfedge 1.0.3 (MIT, devDependency), que
 * justificou a implementação própria (ADR-002). O kernel de produção tem o seu
 * próprio teste em `editable-mesh.test.ts`; este arquivo mede apenas a biblioteca
 * descartada, inclusive defeitos observados que motivaram a decisão.
 */

const cubeSoup = cubeSoupFromFixture(fixture.unitCube);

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
