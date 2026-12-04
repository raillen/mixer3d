import { describe, expect, it } from "vitest";
import {
  evaluatePrimitive,
  PRIMITIVE_FIELDS,
  PRIMITIVE_KINDS,
  readPrimitiveRecipe,
  type EvaluatedGeometry,
  type PrimitiveKind,
  type PrimitiveRecipe,
} from "../../src/engine/geometry/primitive.ts";

function defaultRecipe(kind: PrimitiveKind): PrimitiveRecipe {
  if (kind === "cube") {
    return { kind, dimensions: [1, 1, 1] };
  }
  return Object.fromEntries([
    ["kind", kind],
    ...PRIMITIVE_FIELDS[kind].map((field) => [field.name, field.default]),
  ]) as PrimitiveRecipe;
}

function evaluate(recipe: PrimitiveRecipe): EvaluatedGeometry {
  const result = evaluatePrimitive(recipe);
  if (!result.success) {
    throw new Error(result.message);
  }
  return result.value;
}

/** Volume por divergência: positivo somente se o winding é outward. */
function signedVolume(geometry: EvaluatedGeometry): number {
  let volume = 0;
  for (let index = 0; index < geometry.triangleIndices.length; index += 3) {
    const [a, b, c] = [0, 1, 2].map(
      (corner) => geometry.vertices[geometry.triangleIndices[index + corner] ?? 0] ?? [0, 0, 0],
    );
    if (a === undefined || b === undefined || c === undefined) {
      continue;
    }
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) -
        a[1] * (b[0] * c[2] - b[2] * c[0]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6;
  }
  return volume;
}

/** Cada aresta dirigida aparece uma vez e tem a oposta: fechada e orientada. */
function isClosedOriented(geometry: EvaluatedGeometry): boolean {
  const directed = new Set<string>();
  for (const face of geometry.faces) {
    for (const [position, from] of face.vertexIndices.entries()) {
      const to = face.vertexIndices[(position + 1) % face.vertexIndices.length];
      const key = `${from}>${to}`;
      if (directed.has(key)) {
        return false;
      }
      directed.add(key);
    }
  }
  return [...directed].every((key) => directed.has(key.split(">").reverse().join(">")));
}

const SOLIDS = PRIMITIVE_KINDS.filter((kind) => kind !== "plane");

describe("primitivas paramétricas", () => {
  it.each(SOLIDS)("%s: fechada, orientada para fora e com Euler correto", (kind) => {
    const geometry = evaluate(defaultRecipe(kind));
    const { vertexCount, edgeCount, faceCount } = geometry.topology;
    expect(isClosedOriented(geometry)).toBe(true);
    expect(signedVolume(geometry)).toBeGreaterThan(0);
    expect(vertexCount - edgeCount + faceCount).toBe(kind === "torus" ? 0 : 2);
  });

  it("plane: um quad voltado para +Y", () => {
    const geometry = evaluate({ kind: "plane", width: 2, depth: 4 });
    expect(geometry.faces).toHaveLength(1);
    expect(geometry.faces[0]?.normal).toEqual([0, 1, 0]);
    expect(geometry.localBounds).toEqual({ minimum: [-1, 0, -2], maximum: [1, 0, 2] });
  });

  it("volume converge para o analítico em alta resolução", () => {
    const sphere = evaluate({ kind: "sphere", radius: 1, segments: 64, rings: 64 });
    expect(signedVolume(sphere)).toBeCloseTo((4 / 3) * Math.PI, 1);
    const cylinder = evaluate({ kind: "cylinder", radius: 1, height: 2, segments: 64 });
    expect(signedVolume(cylinder)).toBeCloseTo(2 * Math.PI, 1);
  });

  it("capsule: height é total, incluindo as calotas", () => {
    const geometry = evaluate({ kind: "capsule", radius: 0.25, height: 2, segments: 8, rings: 3 });
    expect(geometry.localBounds.minimum[1]).toBeCloseTo(-1);
    expect(geometry.localBounds.maximum[1]).toBeCloseTo(1);
  });

  it.each([
    [{ kind: "sphere", radius: 0, segments: 8, rings: 4 }, "recipe.radius"],
    [{ kind: "sphere", radius: 1, segments: 2, rings: 4 }, "recipe.segments"],
    [{ kind: "sphere", radius: 1, segments: 65, rings: 4 }, "recipe.segments"],
    [{ kind: "cylinder", radius: 1, height: Number.NaN, segments: 8 }, "recipe.height"],
    [{ kind: "cone", radius: 1, height: 1, segments: 8.5 }, "recipe.segments"],
    [
      { kind: "torus", radius: 1, tubeRadius: 1, segments: 8, tubeSegments: 8 },
      "recipe.tubeRadius",
    ],
    [{ kind: "capsule", radius: 1, height: 2, segments: 8, rings: 2 }, "recipe.height"],
    [{ kind: "plane", width: 1, depth: 1, extra: 1 }, "recipe.extra"],
    [{ kind: "pyramid" }, "recipe.kind"],
  ])("rejeita receita inválida %j sem reparar", (recipe, fieldPath) => {
    const result = readPrimitiveRecipe(recipe);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.fieldPath).toBe(fieldPath);
    }
  });
});
