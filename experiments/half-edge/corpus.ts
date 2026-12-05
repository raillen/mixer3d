import type {
  CreateIdentifier,
  PolygonSoup,
} from "../../src/engine/geometry/editable-mesh/editable-mesh.ts";

/**
 * Deterministic corpus for the MIX-012 spike. The cube comes from the golden
 * fixture (docs/10-contracts/fixtures/cube-mathematics.json); the remaining
 * cases exercise boundary, concave n-gon and non-manifold rejection.
 */

export interface FixtureUnitCube {
  readonly vertices: readonly (readonly number[])[];
  readonly faces: readonly { readonly vertexIndices: readonly number[] }[];
}

export function cubeSoupFromFixture(unitCube: FixtureUnitCube): PolygonSoup {
  const positions: [number, number, number][] = unitCube.vertices.map((vertex) => {
    const [x, y, z] = vertex;
    if (x === undefined || y === undefined || z === undefined) {
      throw new Error("Fixture vertex must have three components.");
    }
    return [x, y, z];
  });
  return {
    positions,
    faces: unitCube.faces.map((face) => ({ vertexIndices: face.vertexIndices })),
  };
}

/** 2x2 quad grid on z=0, open border: 9 vertices, 4 quads, 8 border edges. */
export function openPlaneSoup(): PolygonSoup {
  return quadGridSoup(2);
}

/** Concave L-shaped hexagon on z=0, CCW seen from +Z. */
export function concaveNGonSoup(): PolygonSoup {
  return {
    positions: [
      [0, 0, 0],
      [2, 0, 0],
      [2, 1, 0],
      [1, 1, 0],
      [1, 2, 0],
      [0, 2, 0],
    ],
    faces: [{ vertexIndices: [0, 1, 2, 3, 4, 5] }],
  };
}

/** Three triangles around edge 0-1: more than two faces on one edge. */
export function nonManifoldEdgeSoup(): PolygonSoup {
  return {
    positions: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      [0, -1, 0],
    ],
    faces: [
      { vertexIndices: [0, 1, 2] },
      { vertexIndices: [1, 0, 3] },
      { vertexIndices: [0, 1, 4] },
    ],
  };
}

/** Two triangles sharing only vertex 0: two border loops meet at a vertex. */
export function nonManifoldVertexSoup(): PolygonSoup {
  return {
    positions: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [-1, 0, 0],
      [0, -1, 0],
    ],
    faces: [{ vertexIndices: [0, 1, 2] }, { vertexIndices: [0, 3, 4] }],
  };
}

/** resolution x resolution quad grid on z=0; scaled corpus for measurement. */
export function quadGridSoup(resolution: number): PolygonSoup {
  if (!Number.isInteger(resolution) || resolution < 1) {
    throw new Error("Grid resolution must be a positive integer.");
  }
  const positions: [number, number, number][] = [];
  for (let row = 0; row <= resolution; row += 1) {
    for (let column = 0; column <= resolution; column += 1) {
      positions.push([column, row, 0]);
    }
  }
  const faces: { vertexIndices: number[] }[] = [];
  const stride = resolution + 1;
  for (let row = 0; row < resolution; row += 1) {
    for (let column = 0; column < resolution; column += 1) {
      const lowerLeft = row * stride + column;
      faces.push({
        vertexIndices: [lowerLeft, lowerLeft + 1, lowerLeft + stride + 1, lowerLeft + stride],
      });
    }
  }
  return { positions, faces };
}

/** Deterministic injected identifier source for fixtures and measurements. */
export function createDeterministicIdentifierSource(): CreateIdentifier {
  let counter = 0;
  return () => {
    counter += 1;
    return `spike-${String(counter).padStart(6, "0")}`;
  };
}
