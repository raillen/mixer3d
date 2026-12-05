import { describe, expect, it } from "vitest";
import {
  has2dSelfIntersection,
  maxLoopPlanarityDeviation,
  triangulatePolygonFace,
} from "../../src/engine/geometry/triangulate-polygon.ts";
import type { Vector3 } from "../../src/engine/mathematics/vector3.ts";

function triangleNormal(a: Vector3, b: Vector3, c: Vector3): Vector3 {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function vertexAt(vertices: readonly Vector3[], index: number): Vector3 {
  const value = vertices[index];
  if (value === undefined) {
    throw new Error(`Missing vertex at ${index}`);
  }
  return value;
}

describe("triangulatePolygonFace (ear-clipping planar)", () => {
  it("preserva paridade exata de quad convexo [0,1,2,3] -> [0,1,2, 0,2,3]", () => {
    const vertices: readonly Vector3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    const result = triangulatePolygonFace(vertices, [0, 1, 2, 3], [0, 0, 1]);
    expect(result).toEqual({ success: true, value: [0, 1, 2, 0, 2, 3] });
  });

  it("triangula hexágono côncavo em L sem inversão de triângulos", () => {
    const vertices: readonly Vector3[] = [
      [0, 0, 0],
      [2, 0, 0],
      [2, 1, 0],
      [1, 1, 0],
      [1, 2, 0],
      [0, 2, 0],
    ];
    const normal: Vector3 = [0, 0, 1];
    const result = triangulatePolygonFace(vertices, [0, 1, 2, 3, 4, 5], normal);
    expect(result.success).toBe(true);
    if (!result.success) {
      return;
    }
    expect(result.value).toHaveLength(12); // 4 triângulos
    let totalArea = 0;
    for (let i = 0; i < result.value.length; i += 3) {
      const a = vertexAt(vertices, result.value[i] ?? 0);
      const b = vertexAt(vertices, result.value[i + 1] ?? 0);
      const c = vertexAt(vertices, result.value[i + 2] ?? 0);
      const cross = triangleNormal(a, b, c);
      const signedTwiceArea = cross[0] * normal[0] + cross[1] * normal[1] + cross[2] * normal[2];
      expect(signedTwiceArea).toBeGreaterThan(0);
      totalArea += signedTwiceArea * 0.5;
    }
    expect(totalArea).toBeCloseTo(3, 6);
  });

  it("triangula polígono côncavo (seta/bumerangue) em plano 3D inclinado sem inverter", () => {
    // Plano x + y + z = 0 com eixo Z projetado normalizado.
    const vertices: readonly Vector3[] = [
      [0, 0, 0],
      [3, -1, -2],
      [1, 0, -1],
      [2, 2, -4],
    ];
    const invSqrt3 = 1 / Math.sqrt(3);
    const normal: Vector3 = [invSqrt3, invSqrt3, invSqrt3];
    const tri0 = triangleNormal(
      vertexAt(vertices, 0),
      vertexAt(vertices, 1),
      vertexAt(vertices, 2),
    );
    const sign = tri0[0] * normal[0] + tri0[1] * normal[1] + tri0[2] * normal[2];
    const effectiveNormal: Vector3 = sign >= 0 ? normal : [-normal[0], -normal[1], -normal[2]];

    const result = triangulatePolygonFace(vertices, [0, 1, 2, 3], effectiveNormal);
    expect(result.success).toBe(true);
    if (!result.success) {
      return;
    }
    expect(result.value).toHaveLength(6);
    for (let i = 0; i < result.value.length; i += 3) {
      const cross = triangleNormal(
        vertexAt(vertices, result.value[i] ?? 0),
        vertexAt(vertices, result.value[i + 1] ?? 0),
        vertexAt(vertices, result.value[i + 2] ?? 0),
      );
      const dot =
        cross[0] * effectiveNormal[0] +
        cross[1] * effectiveNormal[1] +
        cross[2] * effectiveNormal[2];
      expect(dot).toBeGreaterThan(0);
    }
  });

  it("lida com vértices colineares em borda de polígono", () => {
    const vertices: readonly Vector3[] = [
      [0, 0, 0],
      [0.5, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    const result = triangulatePolygonFace(vertices, [0, 1, 2, 3, 4], [0, 0, 1]);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.value).toHaveLength(9);
    }
  });

  it("rejeita contorno autointersectante (gravata-borboleta)", () => {
    const vertices: readonly Vector3[] = [
      [0, 0, 0],
      [1, 1, 0],
      [1, 0, 0],
      [0, 1, 0],
    ];
    expect(
      has2dSelfIntersection([
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
      ]),
    ).toBe(true);
    const result = triangulatePolygonFace(vertices, [0, 1, 2, 3], [0, 0, 1]);
    expect(result.success).toBe(false);
  });

  it("rejeita laço com menos de 3 cantos ou área nula", () => {
    const vertices: readonly Vector3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [2, 0, 0],
    ];
    expect(triangulatePolygonFace(vertices, [0, 1], [0, 0, 1]).success).toBe(false);
    expect(triangulatePolygonFace(vertices, [0, 1, 2], [0, 0, 1]).success).toBe(false);
  });

  it("mede desvio máximo de planaridade", () => {
    const vertices: readonly Vector3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0.2],
      [0, 1, 0],
    ];
    expect(maxLoopPlanarityDeviation(vertices, [0, 1, 2, 3], [0, 0, 1])).toBeGreaterThan(0.05);
    const planar: readonly Vector3[] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ];
    expect(maxLoopPlanarityDeviation(planar, [0, 1, 2, 3], [0, 0, 1])).toBe(0);
  });
});
