import { Vector3 } from "three";
import {
  HalfedgeDS,
  type Face,
  type Halfedge,
  type Vertex,
} from "three-mesh-halfedge/build/index.esm.js";
import { numberAt } from "./dense-array-access.ts";
import type { PolygonSoup } from "./half-edge-mesh.ts";

/**
 * Adapter running the SAME polygon-soup corpus against three-mesh-halfedge
 * (MIT, installed as devDependency for this spike only). The library has no
 * polygon-soup importer; faces are assembled with addVertex/addEdge/addFace.
 * setFromGeometry is triangle-only and is exercised separately in tests.
 * The ESM bundle is imported by subpath because the package entry resolves
 * to a UMD file with no named exports under native Node ESM.
 */
export function buildLibraryFromSoup(soup: PolygonSoup): HalfedgeDS {
  const structure = new HalfedgeDS();
  const vertices = soup.positions.map((position) =>
    structure.addVertex(new Vector3(position[0], position[1], position[2])),
  );
  for (const face of soup.faces) {
    const loop: Halfedge[] = [];
    for (const [cornerIndex, originIndex] of face.vertexIndices.entries()) {
      const destinationIndex = numberAt(
        face.vertexIndices,
        (cornerIndex + 1) % face.vertexIndices.length,
      );
      const origin = vertexAt(vertices, originIndex);
      const destination = vertexAt(vertices, destinationIndex);
      const halfedge = structure.addEdge(origin, destination);
      loop.push(halfedge.vertex === origin ? halfedge : halfedge.twin);
    }
    structure.addFace(loop);
  }
  return structure;
}

function vertexAt(vertices: readonly Vertex[], index: number): Vertex {
  const vertex = vertices[index];
  if (vertex === undefined) {
    throw new RangeError(`Soup vertex index ${index} out of range.`);
  }
  return vertex;
}

/** Face loop via the library nextLoop generator, in winding order. */
export function libraryFaceLoop(face: Face): Halfedge[] {
  return [...face.halfedge.nextLoop()];
}

export function libraryBoundaryHalfEdges(structure: HalfedgeDS): Halfedge[] {
  return structure.halfedges.filter((halfedge) => halfedge.isBoundary());
}

export function libraryFaceVertexPositions(face: Face): Vector3[] {
  return libraryFaceLoop(face).map((halfedge) => halfedge.vertex.position);
}
