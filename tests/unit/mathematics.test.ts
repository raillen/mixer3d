import { describe, expect, it } from "vitest";
import { evaluateCube, type EvaluatedCube } from "../../src/engine/geometry/cube.ts";
import { calculateWorldBounds } from "../../src/engine/geometry/world-bounds.ts";
import {
  QUATERNION_UNIT_TOLERANCE,
  validateQuaternion,
} from "../../src/engine/mathematics/quaternion.ts";
import type { MathematicsResult } from "../../src/engine/mathematics/result.ts";
import {
  transformPoint,
  validateObjectTransform,
  type ObjectTransform,
} from "../../src/engine/mathematics/transform.ts";
import {
  COORDINATE_LIMIT,
  validateVector3,
  type Vector3,
} from "../../src/engine/mathematics/vector3.ts";

const identityTransform: ObjectTransform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

function expectSuccess<Value>(result: MathematicsResult<Value>): Value {
  if (!result.success) {
    throw new Error(`${result.fieldPath}: ${result.message}`);
  }
  return result.value;
}

function evaluateUnitCube(): EvaluatedCube {
  return expectSuccess(evaluateCube({ kind: "cube", dimensions: [1, 1, 1] }));
}

function expectVectorClose(actual: Vector3, expected: Vector3): void {
  for (const axis of [0, 1, 2] as const) {
    expect(actual[axis]).toBeCloseTo(expected[axis], 12);
  }
}

describe("validateVector3", () => {
  it("aceita tuplas finitas e rejeita shape ou valores inválidos", () => {
    expect(validateVector3([1.5, -2, 0])).toBe(true);
    expect(validateVector3([Number.NaN, 0, 0])).toBe(false);
    expect(validateVector3([Number.POSITIVE_INFINITY, 0, 0])).toBe(false);
    expect(validateVector3([Number.NEGATIVE_INFINITY, 0, 0])).toBe(false);
    expect(validateVector3([1, 2])).toBe(false);
    expect(validateVector3([1, 2, 3, 4])).toBe(false);
    expect(validateVector3([1, "2", 3])).toBe(false);
    expect(validateVector3("1,2,3")).toBe(false);
    expect(validateVector3({ x: 1, y: 2, z: 3 })).toBe(false);
  });

  it("não aplica o limite de autoria ao vetor livre", () => {
    expect(validateVector3([COORDINATE_LIMIT * 10, 0, 0])).toBe(true);
  });
});

describe("validateQuaternion", () => {
  it("aceita unitários e q/-q", () => {
    expect(validateQuaternion([0, 0, 0, 1])).toBe(true);
    expect(validateQuaternion([0.5, 0.5, 0.5, 0.5])).toBe(true);
    expect(validateQuaternion([0, Math.SQRT1_2, 0, Math.SQRT1_2])).toBe(true);
    expect(validateQuaternion([-0, -Math.SQRT1_2, -0, -Math.SQRT1_2])).toBe(true);
  });

  it("aceita norma dentro da tolerância", () => {
    const slightlyShort = [0, 0, 0.6, 0.7999995] as const;
    const deviation = Math.abs(Math.hypot(...slightlyShort) - 1);
    expect(deviation).toBeLessThanOrEqual(QUATERNION_UNIT_TOLERANCE);
    expect(validateQuaternion(slightlyShort)).toBe(true);
  });

  it("rejeita norma fora da tolerância, componentes fora de [-1,1] e não finitos", () => {
    expect(validateQuaternion([0, 0, 0, 0.5])).toBe(false);
    expect(validateQuaternion([0, 0, 0.6, 0.799])).toBe(false);
    expect(validateQuaternion([1.0000005, 0, 0, 0])).toBe(false);
    expect(validateQuaternion([0, 0, Number.NaN, 1])).toBe(false);
    expect(validateQuaternion([0, 0, 0])).toBe(false);
  });
});

describe("validateObjectTransform", () => {
  it("aceita o transform identidade", () => {
    expect(validateObjectTransform(identityTransform)).toBe(true);
  });

  it("rejeita campos ausentes, limites e quaternion inválido", () => {
    expect(validateObjectTransform("transform")).toBe(false);
    expect(validateObjectTransform({ translation: [0, 0, 0] })).toBe(false);
    expect(
      validateObjectTransform({
        translation: [COORDINATE_LIMIT + 1, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
      }),
    ).toBe(false);
    expect(
      validateObjectTransform({
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 0, 1],
      }),
    ).toBe(false);
    expect(
      validateObjectTransform({
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [COORDINATE_LIMIT + 1, 1, 1],
      }),
    ).toBe(false);
    expect(
      validateObjectTransform({
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 0.5],
        scale: [1, 1, 1],
      }),
    ).toBe(false);
  });
});

describe("transformPoint", () => {
  it("aplica escala, rotação e translação nessa ordem (T×R×S)", () => {
    const transform: ObjectTransform = {
      translation: [0, 0, 1],
      rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
      scale: [2, 1, 1],
    };

    // (1,0,0) → escala (2,0,0) → rotação 90° Y (0,0,-2) → translação (0,0,-1).
    expectVectorClose(expectSuccess(transformPoint([1, 0, 0], transform)), [0, 0, -1]);
  });

  it("trata q e -q como a mesma rotação", () => {
    const quarterTurn: ObjectTransform = {
      translation: [0, 0, 0],
      rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
      scale: [1, 1, 1],
    };
    const oppositeTurn: ObjectTransform = {
      ...quarterTurn,
      rotation: [-0, -Math.SQRT1_2, -0, -Math.SQRT1_2],
    };
    const point: Vector3 = [0.25, -1, 2];

    expectVectorClose(
      expectSuccess(transformPoint(point, quarterTurn)),
      expectSuccess(transformPoint(point, oppositeTurn)),
    );
  });

  it("não muta ponto nem transform", () => {
    const point = Object.freeze([1, 2, 3] as const);
    const transform = Object.freeze({
      translation: Object.freeze([1, 0, 0] as const),
      rotation: Object.freeze([0, 0, 0, 1] as const),
      scale: Object.freeze([2, 2, 2] as const),
    });

    expect(expectSuccess(transformPoint(point, transform))).toEqual([3, 4, 6]);
    expect(point).toEqual([1, 2, 3]);
    expect(transform.translation).toEqual([1, 0, 0]);
  });

  it("rejeita entrada inválida com INVALID_INPUT e fieldPath", () => {
    const invalidPoint = transformPoint([Number.NaN, 0, 0], identityTransform);
    expect(invalidPoint).toMatchObject({
      success: false,
      code: "INVALID_INPUT",
      fieldPath: "point",
    });

    const invalidTransform = transformPoint([0, 0, 0], {
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 0.5],
      scale: [1, 1, 1],
    });
    expect(invalidTransform).toMatchObject({
      success: false,
      code: "INVALID_INPUT",
      fieldPath: "transform.rotation",
    });
  });

  it("aceita valores extremos finitos e representáveis sem limites arbitrários", () => {
    expect(expectSuccess(transformPoint([Number.MAX_VALUE, 0, 0], identityTransform))).toEqual([
      Number.MAX_VALUE,
      0,
      0,
    ]);
    expect(
      expectSuccess(
        transformPoint([Number.MAX_VALUE / 2, 0, 0], {
          translation: [0, 0, 0],
          rotation: [0, 0, 0, 1],
          scale: [2, 1, 1],
        }),
      ),
    ).toEqual([Number.MAX_VALUE, 0, 0]);
  });

  it("rejeita overflow de escala e multiplicações não representáveis", () => {
    expect(
      transformPoint([Number.MAX_VALUE, 0, 0], {
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [2, 1, 1],
      }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT", fieldPath: "point" });

    expect(
      transformPoint([Number.MAX_VALUE / 2, 0, 0], {
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [3, 1, 1],
      }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT", fieldPath: "point" });

    expect(
      transformPoint([-Number.MAX_VALUE, 0, 0], {
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1.5, 1, 1],
      }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT", fieldPath: "point" });
  });

  it("rejeita overflow e NaN intermediários na rotação de valores extremos", () => {
    const fortyFiveDegreesZ = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)] as const;
    expect(
      transformPoint([Number.MAX_VALUE, Number.MAX_VALUE, 0], {
        translation: [0, 0, 0],
        rotation: fortyFiveDegreesZ,
        scale: [1, 1, 1],
      }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT", fieldPath: "point" });

    const diagonalHalfTurn = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3), 0] as const;
    expect(
      transformPoint([Number.MAX_VALUE, -Number.MAX_VALUE, 0], {
        translation: [0, 0, 0],
        rotation: diagonalHalfTurn,
        scale: [1, 1, 1],
      }),
    ).toMatchObject({ success: false, code: "INVALID_INPUT", fieldPath: "point" });
  });
});

describe("calculateWorldBounds", () => {
  it("mantém o AABB sob identidade", () => {
    const bounds = expectSuccess(calculateWorldBounds(evaluateUnitCube(), identityTransform));
    expectVectorClose(bounds.minimum, [-0.5, -0.5, -0.5]);
    expectVectorClose(bounds.maximum, [0.5, 0.5, 0.5]);
  });

  it("cresce o AABB sob rotação de 45° em Z", () => {
    const half = Math.SQRT1_2;
    const bounds = expectSuccess(
      calculateWorldBounds(evaluateUnitCube(), {
        translation: [0, 0, 0],
        rotation: [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)],
        scale: [1, 1, 1],
      }),
    );

    expect(bounds.minimum[0]).toBeCloseTo(-half, 12);
    expect(bounds.maximum[0]).toBeCloseTo(half, 12);
    expect(bounds.minimum[2]).toBeCloseTo(-0.5, 12);
    expect(bounds.maximum[2]).toBeCloseTo(0.5, 12);
  });

  it("permite bounds derivados acima do limite de entrada", () => {
    const largeCube = expectSuccess(
      evaluateCube({ kind: "cube", dimensions: [COORDINATE_LIMIT, 1, 1] }),
    );
    const bounds = expectSuccess(
      calculateWorldBounds(largeCube, {
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [COORDINATE_LIMIT, 1, 1],
      }),
    );

    expect(bounds.maximum[0]).toBe(COORDINATE_LIMIT ** 2 / 2);
  });

  it("não altera localBounds da geometria avaliada", () => {
    const cube = evaluateUnitCube();
    calculateWorldBounds(cube, identityTransform);
    expectVectorClose(cube.localBounds.minimum, [-0.5, -0.5, -0.5]);
    expectVectorClose(cube.localBounds.maximum, [0.5, 0.5, 0.5]);
  });

  it("rejeita geometria vazia, vértice não finito e transform inválido", () => {
    const empty = { ...evaluateUnitCube(), vertices: [] };
    expect(calculateWorldBounds(empty, identityTransform)).toMatchObject({
      success: false,
      fieldPath: "cube.vertices",
    });

    const nonFinite = { ...evaluateUnitCube(), vertices: [[Number.NaN, 0, 0] as Vector3] };
    expect(calculateWorldBounds(nonFinite, identityTransform)).toMatchObject({
      success: false,
      fieldPath: "cube.vertices",
    });

    expect(
      calculateWorldBounds(evaluateUnitCube(), {
        translation: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [0, 1, 1],
      }),
    ).toMatchObject({ success: false, fieldPath: "transform" });
  });

  it("aceita bounds extremos representáveis e rejeita overflow em worldBounds", () => {
    const extremeCube: EvaluatedCube = {
      ...evaluateUnitCube(),
      vertices: [
        [-Number.MAX_VALUE, 0, 0],
        [Number.MAX_VALUE, 0, 0],
      ],
    };

    const representable = expectSuccess(calculateWorldBounds(extremeCube, identityTransform));
    expect(representable).toEqual({
      minimum: [-Number.MAX_VALUE, 0, 0],
      maximum: [Number.MAX_VALUE, 0, 0],
    });

    const scaleOverflow = calculateWorldBounds(extremeCube, {
      translation: [0, 0, 0],
      rotation: [0, 0, 0, 1],
      scale: [2, 1, 1],
    });
    expect(scaleOverflow).toMatchObject({ success: false, code: "INVALID_INPUT" });

    const rotationOverflow = calculateWorldBounds(
      {
        ...evaluateUnitCube(),
        vertices: [[Number.MAX_VALUE, -Number.MAX_VALUE, 0]],
      },
      {
        translation: [0, 0, 0],
        rotation: [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3), 0],
        scale: [1, 1, 1],
      },
    );
    expect(rotationOverflow).toMatchObject({ success: false, code: "INVALID_INPUT" });
  });
});
