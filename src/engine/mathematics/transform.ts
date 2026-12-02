import { invalid, success, type MathematicsResult } from "./result.ts";
import { tryRotateVector, validateQuaternion, type Quaternion } from "./quaternion.ts";
import { isRecord } from "./value-guards.ts";
import { COORDINATE_LIMIT, validateVector3, type Vector3 } from "./vector3.ts";

/** TRS local: aplicado como `T × R × S` sobre o ponto do objeto. */
export interface ObjectTransform {
  readonly translation: Vector3;
  readonly rotation: Quaternion;
  readonly scale: Vector3;
}

/** Guard de validação do transform completo, incluindo limites de autoria. */
export function validateObjectTransform(value: unknown): value is ObjectTransform {
  return readObjectTransform(value).success;
}

/**
 * Aplica escala, depois rotação, depois translação (`T × R × S`). Revalida as
 * entradas para cobrir chamadas diretas com dados externos.
 */
export function transformPoint(
  point: Vector3,
  transform: ObjectTransform,
): MathematicsResult<Vector3> {
  if (!validateVector3(point)) {
    return invalid("point", "point deve ser uma tupla de três números finitos.");
  }

  const parsedTransform = readObjectTransform(transform);
  if (!parsedTransform.success) {
    return parsedTransform;
  }

  const { translation, rotation, scale } = parsedTransform.value;
  const scaled: Vector3 = [point[0] * scale[0], point[1] * scale[1], point[2] * scale[2]];
  if (!validateVector3(scaled)) {
    return invalid(
      "point",
      "resultado intermediário da escala excedeu o intervalo finito representável.",
    );
  }

  const rotated = tryRotateVector(scaled, rotation);
  if (rotated === null) {
    return invalid(
      "point",
      "resultado intermediário da rotação excedeu o intervalo finito representável.",
    );
  }

  const translated: Vector3 = [
    rotated[0] + translation[0],
    rotated[1] + translation[1],
    rotated[2] + translation[2],
  ];
  if (!validateVector3(translated)) {
    return invalid(
      "point",
      "resultado final da translação excedeu o intervalo finito representável.",
    );
  }

  return success(translated);
}

function readObjectTransform(value: unknown): MathematicsResult<ObjectTransform> {
  if (!isRecord(value)) {
    return invalid("transform", "transform deve ser um objeto com translation, rotation e scale.");
  }

  const translation = readTranslation(value.translation);
  if (!translation.success) {
    return translation;
  }

  const rotation = readRotation(value.rotation);
  if (!rotation.success) {
    return rotation;
  }

  const scale = readScale(value.scale);
  if (!scale.success) {
    return scale;
  }

  return success({
    translation: translation.value,
    rotation: rotation.value,
    scale: scale.value,
  });
}

function readTranslation(value: unknown): MathematicsResult<Vector3> {
  if (!validateVector3(value)) {
    return invalid(
      "transform.translation",
      "translation deve ser uma tupla de três números finitos.",
    );
  }
  if (value.some((coordinate) => Math.abs(coordinate) > COORDINATE_LIMIT)) {
    return invalid(
      "transform.translation",
      `translation excede o limite de ${COORDINATE_LIMIT} por componente.`,
    );
  }

  return success(value);
}

function readRotation(value: unknown): MathematicsResult<Quaternion> {
  if (!validateQuaternion(value)) {
    return invalid(
      "transform.rotation",
      "rotation deve ser um quaternion unitário com componentes em [-1, 1].",
    );
  }

  return success(value);
}

function readScale(value: unknown): MathematicsResult<Vector3> {
  if (!validateVector3(value)) {
    return invalid("transform.scale", "scale deve ser uma tupla de três números finitos.");
  }
  if (value.some((coordinate) => coordinate <= 0)) {
    return invalid("transform.scale", "scale deve conter apenas valores estritamente positivos.");
  }
  if (value.some((coordinate) => coordinate > COORDINATE_LIMIT)) {
    return invalid(
      "transform.scale",
      `scale excede o limite de ${COORDINATE_LIMIT} por componente.`,
    );
  }

  return success(value);
}
