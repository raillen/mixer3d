import { describe, expect, it } from "vitest";
import { boundsCorners } from "../../src/engine/mathematics/bounds";
import {
  QUATERNION_UNIT_TOLERANCE,
  quaternionNorm,
  rotateVectorByQuaternion,
  validateQuaternion,
} from "../../src/engine/mathematics/quaternion";
import {
  transformBounds,
  transformPoint,
  validateObjectTransform,
} from "../../src/engine/mathematics/transform";
import {
  COORDINATE_LIMIT,
  normalizeNegativeZero,
  validatePositiveVector3,
  validateVector3,
  type Vector3,
} from "../../src/engine/mathematics/vector3";

const identityRotation = [0, 0, 0, 1] as const;
const identityTransform = {
  translation: [0, 0, 0] as const,
  rotation: identityRotation,
  scale: [1, 1, 1] as const,
};

function expectVectorClose(actual: Vector3, expected: Vector3): void {
  for (const axis of [0, 1, 2] as const) {
    expect(actual[axis]).toBeCloseTo(expected[axis], 12);
  }
}

describe("validateVector3", () => {
  it("aceita coordenadas finitas dentro do limite", () => {
    const result = validateVector3([1.5, -2, 0]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual([1.5, -2, 0]);
    }
  });

  it("aceita limite exato e rejeita acima dele", () => {
    expect(validateVector3([COORDINATE_LIMIT, 0, 0]).ok).toBe(true);
    expect(validateVector3([COORDINATE_LIMIT + 1, 0, 0])).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
  });

  it.each([
    ["NaN", [Number.NaN, 0, 0]],
    ["Infinity", [Number.POSITIVE_INFINITY, 0, 0]],
    ["-Infinity", [0, Number.NEGATIVE_INFINITY, 0]],
  ])("rejeita %s", (_label, input) => {
    expect(validateVector3(input)).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
  });

  it.each([
    ["tupla curta", [1, 2]],
    ["tupla longa", [1, 2, 3, 4]],
    ["string", "1,2,3"],
    ["objeto", { x: 1, y: 2, z: 3 }],
    ["componente textual", [1, "2", 3]],
  ])("rejeita %s", (_label, input) => {
    expect(validateVector3(input)).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
  });
});

describe("validatePositiveVector3", () => {
  it("aceita valores estritamente positivos", () => {
    expect(validatePositiveVector3([0.5, 1, 2]).ok).toBe(true);
  });

  it.each([
    ["zero", [0, 1, 1]],
    ["zero negativo", [-0, 1, 1]],
    ["negativo", [-1, 1, 1]],
  ])("rejeita %s", (_label, input) => {
    expect(validatePositiveVector3(input)).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
  });
});

describe("normalizeNegativeZero", () => {
  it("converte -0 em +0 sem alterar outros valores", () => {
    expect(Object.is(normalizeNegativeZero(-0), 0)).toBe(true);
    expect(normalizeNegativeZero(0)).toBe(0);
    expect(normalizeNegativeZero(-0.5)).toBe(-0.5);
  });
});

describe("validateQuaternion", () => {
  it("aceita identidade e quaternions unitários dentro da tolerância", () => {
    expect(validateQuaternion([0, 0, 0, 1]).ok).toBe(true);
    expect(validateQuaternion([0, 0, 0, 1 + QUATERNION_UNIT_TOLERANCE / 2]).ok).toBe(true);
  });

  it("aceita q e -q como unitários equivalentes", () => {
    const rotation = [0, Math.SQRT1_2, 0, Math.SQRT1_2] as const;
    const opposite = [-0, -Math.SQRT1_2, -0, -Math.SQRT1_2] as const;
    expect(validateQuaternion(rotation).ok).toBe(true);
    expect(validateQuaternion(opposite).ok).toBe(true);
  });

  it("rejeita quaternion não unitário e componentes não finitas", () => {
    expect(validateQuaternion([0, 0, 0, 0.5])).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
    expect(validateQuaternion([0, 0, Number.NaN, 1])).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT" },
    });
  });
});

describe("rotateVectorByQuaternion", () => {
  it("rotaciona +X por +90° em Y para -Z", () => {
    const rotation = [0, Math.SQRT1_2, 0, Math.SQRT1_2] as const;
    expectVectorClose(rotateVectorByQuaternion([1, 0, 0], rotation), [0, 0, -1]);
  });

  it("trata q e -q como a mesma rotação", () => {
    const rotation = [0, Math.SQRT1_2, 0, Math.SQRT1_2] as const;
    const opposite = [-0, -Math.SQRT1_2, -0, -Math.SQRT1_2] as const;
    const point: Vector3 = [0.25, -1, 2];
    expectVectorClose(
      rotateVectorByQuaternion(point, rotation),
      rotateVectorByQuaternion(point, opposite),
    );
  });

  it("normaliza localmente sem alterar a fonte", () => {
    const nearlyUnit = Object.freeze([0, 1e-7, 0, 1] as const);
    const point = Object.freeze([0, 0, 1] as const);
    expect(quaternionNorm(nearlyUnit)).not.toBe(1);

    rotateVectorByQuaternion(point, nearlyUnit);

    expect(nearlyUnit).toEqual([0, 1e-7, 0, 1]);
    expect(point).toEqual([0, 0, 1]);
  });

  it("não aceita quaternion nulo", () => {
    expect(() => rotateVectorByQuaternion([1, 0, 0], [0, 0, 0, 0])).toThrow(RangeError);
  });
});

describe("transformPoint", () => {
  it("aplica escala, rotação e translação nessa ordem (T×R×S)", () => {
    const transform = {
      translation: [0, 0, 1] as const,
      rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] as const,
      scale: [2, 1, 1] as const,
    };

    // (1,0,0) → escala (2,0,0) → rotação 90° Y (0,0,-2) → translação (0,0,-1).
    expectVectorClose(transformPoint([1, 0, 0], transform), [0, 0, -1]);
  });

  it("não muta ponto nem transform", () => {
    const point = Object.freeze([1, 2, 3] as const);
    const transform = Object.freeze({
      translation: Object.freeze([1, 0, 0] as const),
      rotation: Object.freeze([0, 0, 0, 1] as const),
      scale: Object.freeze([2, 2, 2] as const),
    });

    expect(transformPoint(point, transform)).toEqual([3, 4, 6]);
    expect(point).toEqual([1, 2, 3]);
  });
});

describe("validateObjectTransform", () => {
  it("aceita transform válido", () => {
    expect(validateObjectTransform(identityTransform).ok).toBe(true);
  });

  it("rejeita objeto, campos ausentes e valores fora do contrato com caminho", () => {
    expect(validateObjectTransform("transform")).toMatchObject({
      ok: false,
      diagnostic: { code: "INVALID_INPUT", path: "transform" },
    });
    expect(validateObjectTransform({ translation: [0, 0, 0] })).toMatchObject({
      ok: false,
      diagnostic: { path: "transform.rotation" },
    });
    expect(
      validateObjectTransform({
        translation: [COORDINATE_LIMIT + 1, 0, 0],
        rotation: identityRotation,
        scale: [1, 1, 1],
      }),
    ).toMatchObject({ ok: false, diagnostic: { path: "transform.translation" } });
    expect(
      validateObjectTransform({
        translation: [0, 0, 0],
        rotation: identityRotation,
        scale: [1, 0, 1],
      }),
    ).toMatchObject({ ok: false, diagnostic: { path: "transform.scale" } });
  });
});

describe("transformBounds", () => {
  it("gera oito cantos para o AABB", () => {
    const corners = boundsCorners({ minimum: [-1, -2, -3], maximum: [1, 2, 3] });
    expect(corners).toHaveLength(8);
    expect(new Set(corners.map((corner) => corner.join(","))).size).toBe(8);
  });

  it("mantém o AABB sob identidade", () => {
    const bounds = { minimum: [-1, -2, -3] as const, maximum: [1, 2, 3] as const };
    expect(transformBounds(bounds, identityTransform)).toEqual(bounds);
  });

  it("cresce o AABB sob rotação de 45° em Z", () => {
    const half = Math.SQRT1_2;
    const rotation = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)] as const;
    const world = transformBounds(
      { minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] },
      { translation: [0, 0, 0], rotation, scale: [1, 1, 1] },
    );

    expect(world.minimum[0]).toBeCloseTo(-half, 12);
    expect(world.maximum[0]).toBeCloseTo(half, 12);
    expect(world.minimum[2]).toBeCloseTo(-0.5, 12);
    expect(world.maximum[2]).toBeCloseTo(0.5, 12);
  });

  it("permite bounds derivados acima do limite de entrada", () => {
    const world = transformBounds(
      { minimum: [-COORDINATE_LIMIT / 2, -0.5, -0.5], maximum: [COORDINATE_LIMIT / 2, 0.5, 0.5] },
      { translation: [0, 0, 0], rotation: identityRotation, scale: [COORDINATE_LIMIT, 1, 1] },
    );

    expect(world.maximum[0]).toBe(COORDINATE_LIMIT ** 2 / 2);
  });
});
