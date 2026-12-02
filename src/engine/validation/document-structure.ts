import {
  DOCUMENT_ARRAY_MAX_ITEMS,
  DOCUMENT_TEXT_MAX_LENGTH,
  type CubeRecipe,
  type DocumentData,
  type PrimitiveGeometry,
  type SceneObject,
} from "../document/document-data.ts";
import { QUATERNION_UNIT_TOLERANCE } from "../mathematics/quaternion.ts";
import { validateObjectTransform, type ObjectTransform } from "../mathematics/transform.ts";
import { isRecord } from "../mathematics/value-guards.ts";
import { COORDINATE_LIMIT, validateVector3, type Vector3 } from "../mathematics/vector3.ts";
import {
  invalidDocument,
  type DocumentReadResult,
  type DocumentValidationFailure,
} from "./document-validation-result.ts";

const DOCUMENT_KEYS: readonly string[] = [
  "schemaVersion",
  "identifier",
  "name",
  "units",
  "objects",
  "geometries",
];
const SCENE_OBJECT_KEYS: readonly string[] = [
  "identifier",
  "name",
  "geometryIdentifier",
  "parentIdentifier",
  "transform",
  "visible",
  "locked",
];
const PRIMITIVE_GEOMETRY_KEYS: readonly string[] = ["identifier", "kind", "recipe"];
const CUBE_RECIPE_KEYS: readonly string[] = ["kind", "dimensions"];
const TRANSFORM_KEYS: readonly string[] = ["translation", "rotation", "scale"];

/** `identifier` e `name` compartilham minLength 1 / maxLength 128 no schema v1. */
export function isSchemaText(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= DOCUMENT_TEXT_MAX_LENGTH;
}

/** Versão futura é distinguível de estrutura inválida; ausência/lixo é INVALID_DOCUMENT. */
export function checkSchemaVersion(value: unknown): DocumentValidationFailure | null {
  if (typeof value === "number" && value > 1) {
    return {
      success: false,
      code: "UNSUPPORTED_SCHEMA_VERSION",
      fieldPath: "schemaVersion",
      message: `schemaVersion ${value} não suportada; este kernel lê apenas a versão 1.`,
    };
  }
  if (value !== 1) {
    return invalidDocument("schemaVersion", "schemaVersion deve ser o inteiro 1.");
  }
  return null;
}

/**
 * Estrutura espelhada de document-v1.schema.json (additionalProperties false).
 * Reconstrói records e tuplas para o resultado ser dono dos dados; o input não
 * é mutado nem congelado. schemaVersion já verificado por checkSchemaVersion.
 */
export function readDocumentStructure(
  input: Readonly<Record<string, unknown>>,
): DocumentReadResult<DocumentData> {
  const unexpected = findUnexpectedKey(input, DOCUMENT_KEYS, "");
  if (unexpected !== null) {
    return unexpected;
  }
  const identifier = readSchemaText(input.identifier, "identifier");
  if (!identifier.success) {
    return identifier;
  }
  const name = readSchemaText(input.name, "name");
  if (!name.success) {
    return name;
  }
  if (input.units !== "meters" && input.units !== "generic") {
    return invalidDocument("units", 'units deve ser "meters" ou "generic".');
  }
  const objects = readResourceArray(input.objects, "objects", readSceneObject);
  if (!objects.success) {
    return objects;
  }
  const geometries = readResourceArray(input.geometries, "geometries", readPrimitiveGeometry);
  if (!geometries.success) {
    return geometries;
  }

  return {
    success: true,
    value: {
      schemaVersion: 1,
      identifier: identifier.value,
      name: name.value,
      units: input.units,
      objects: objects.value,
      geometries: geometries.value,
    },
  };
}

function readResourceArray<Value>(
  value: unknown,
  fieldPath: string,
  readElement: (element: unknown, elementPath: string) => DocumentReadResult<Value>,
): DocumentReadResult<readonly Value[]> {
  if (!Array.isArray(value)) {
    return invalidDocument(fieldPath, `${fieldPath} deve ser um array.`);
  }
  const elements: readonly unknown[] = value;
  if (elements.length > DOCUMENT_ARRAY_MAX_ITEMS) {
    return invalidDocument(fieldPath, `${fieldPath} excede maxItems ${DOCUMENT_ARRAY_MAX_ITEMS}.`);
  }
  const parsedElements: Value[] = [];
  for (const [index, element] of elements.entries()) {
    const parsed = readElement(element, `${fieldPath}[${index}]`);
    if (!parsed.success) {
      return parsed;
    }
    parsedElements.push(parsed.value);
  }
  return { success: true, value: parsedElements };
}

function readSceneObject(value: unknown, fieldPath: string): DocumentReadResult<SceneObject> {
  if (!isRecord(value)) {
    return invalidDocument(fieldPath, "sceneObject deve ser um objeto.");
  }
  const unexpected = findUnexpectedKey(value, SCENE_OBJECT_KEYS, fieldPath);
  if (unexpected !== null) {
    return unexpected;
  }
  const identifier = readSchemaText(value.identifier, joinPath(fieldPath, "identifier"));
  if (!identifier.success) {
    return identifier;
  }
  const name = readSchemaText(value.name, joinPath(fieldPath, "name"));
  if (!name.success) {
    return name;
  }
  const geometryIdentifier = readSchemaText(
    value.geometryIdentifier,
    joinPath(fieldPath, "geometryIdentifier"),
  );
  if (!geometryIdentifier.success) {
    return geometryIdentifier;
  }
  if (value.parentIdentifier !== null) {
    return invalidDocument(
      joinPath(fieldPath, "parentIdentifier"),
      "parentIdentifier deve ser null: hierarquia fora do subset v0.1.",
    );
  }
  const transform = readTransform(value.transform, joinPath(fieldPath, "transform"));
  if (!transform.success) {
    return transform;
  }
  if (typeof value.visible !== "boolean") {
    return invalidDocument(joinPath(fieldPath, "visible"), "visible deve ser boolean.");
  }
  if (typeof value.locked !== "boolean") {
    return invalidDocument(joinPath(fieldPath, "locked"), "locked deve ser boolean.");
  }

  return {
    success: true,
    value: {
      identifier: identifier.value,
      name: name.value,
      geometryIdentifier: geometryIdentifier.value,
      parentIdentifier: null,
      transform: transform.value,
      visible: value.visible,
      locked: value.locked,
    },
  };
}

function readTransform(value: unknown, fieldPath: string): DocumentReadResult<ObjectTransform> {
  if (!isRecord(value)) {
    return invalidDocument(fieldPath, "transform deve ser um objeto.");
  }
  // validateObjectTransform não verifica additionalProperties; o schema v1 exige.
  const unexpected = findUnexpectedKey(value, TRANSFORM_KEYS, fieldPath);
  if (unexpected !== null) {
    return unexpected;
  }
  if (!validateObjectTransform(value)) {
    return invalidDocument(
      fieldPath,
      `transform inválido: translation finita com |componente| ≤ ${COORDINATE_LIMIT}, ` +
        `rotation quaternion unitário (tolerância ${QUATERNION_UNIT_TOLERANCE}) ` +
        `e scale estritamente positivo ≤ ${COORDINATE_LIMIT}.`,
    );
  }
  return {
    success: true,
    value: {
      translation: [value.translation[0], value.translation[1], value.translation[2]],
      rotation: [value.rotation[0], value.rotation[1], value.rotation[2], value.rotation[3]],
      scale: [value.scale[0], value.scale[1], value.scale[2]],
    },
  };
}

function readPrimitiveGeometry(
  value: unknown,
  fieldPath: string,
): DocumentReadResult<PrimitiveGeometry> {
  if (!isRecord(value)) {
    return invalidDocument(fieldPath, "primitiveGeometry deve ser um objeto.");
  }
  const unexpected = findUnexpectedKey(value, PRIMITIVE_GEOMETRY_KEYS, fieldPath);
  if (unexpected !== null) {
    return unexpected;
  }
  const identifier = readSchemaText(value.identifier, joinPath(fieldPath, "identifier"));
  if (!identifier.success) {
    return identifier;
  }
  if (value.kind !== "primitive") {
    return invalidDocument(joinPath(fieldPath, "kind"), 'kind deve ser "primitive".');
  }
  const recipe = readCubeRecipe(value.recipe, joinPath(fieldPath, "recipe"));
  if (!recipe.success) {
    return recipe;
  }
  return {
    success: true,
    value: { identifier: identifier.value, kind: "primitive", recipe: recipe.value },
  };
}

function readCubeRecipe(value: unknown, fieldPath: string): DocumentReadResult<CubeRecipe> {
  if (!isRecord(value)) {
    return invalidDocument(fieldPath, "recipe deve ser um objeto.");
  }
  const unexpected = findUnexpectedKey(value, CUBE_RECIPE_KEYS, fieldPath);
  if (unexpected !== null) {
    return unexpected;
  }
  if (value.kind !== "cube") {
    return invalidDocument(joinPath(fieldPath, "kind"), 'recipe.kind deve ser "cube".');
  }
  const dimensions = readDimensions(value.dimensions, joinPath(fieldPath, "dimensions"));
  if (!dimensions.success) {
    return dimensions;
  }
  return { success: true, value: { kind: "cube", dimensions: dimensions.value } };
}

function readDimensions(value: unknown, fieldPath: string): DocumentReadResult<Vector3> {
  if (!validateVector3(value)) {
    return invalidDocument(fieldPath, "dimensions deve ser tupla de três números finitos.");
  }
  if (value.some((dimension) => dimension <= 0)) {
    return invalidDocument(
      fieldPath,
      "dimensions deve conter apenas valores estritamente positivos.",
    );
  }
  if (value.some((dimension) => dimension > COORDINATE_LIMIT)) {
    return invalidDocument(
      fieldPath,
      `dimensions excede o limite de ${COORDINATE_LIMIT} por componente.`,
    );
  }
  return { success: true, value: [value[0], value[1], value[2]] };
}

function readSchemaText(value: unknown, fieldPath: string): DocumentReadResult<string> {
  if (!isSchemaText(value)) {
    return invalidDocument(
      fieldPath,
      `deve ser string de 1 a ${DOCUMENT_TEXT_MAX_LENGTH} caracteres.`,
    );
  }
  return { success: true, value };
}

function findUnexpectedKey(
  record: Readonly<Record<string, unknown>>,
  allowedKeys: readonly string[],
  fieldPath: string,
): DocumentValidationFailure | null {
  for (const key of Object.keys(record)) {
    if (!allowedKeys.includes(key)) {
      return invalidDocument(
        joinPath(fieldPath, key),
        `propriedade desconhecida "${key}" (additionalProperties: false).`,
      );
    }
  }
  return null;
}

function joinPath(prefix: string, key: string): string {
  return prefix === "" ? key : `${prefix}.${key}`;
}
