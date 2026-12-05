import {
  DOCUMENT_ARRAY_MAX_ITEMS,
  DOCUMENT_SCHEMA_VERSION,
  DOCUMENT_TEXT_MAX_LENGTH,
  type DocumentData,
  type DocumentGeometry,
  type EditableMeshGeometry,
  type PrimitiveGeometry,
  type SceneObject,
} from "../document/document-data.ts";
import {
  readEditableMeshWire,
  toEditableMeshWire,
} from "../geometry/editable-mesh/serialize-editable-mesh.ts";
import { readPrimitiveRecipe } from "../geometry/primitive.ts";
import { QUATERNION_UNIT_TOLERANCE } from "../mathematics/quaternion.ts";
import { validateObjectTransform, type ObjectTransform } from "../mathematics/transform.ts";
import { isRecord } from "../mathematics/value-guards.ts";
import { COORDINATE_LIMIT } from "../mathematics/vector3.ts";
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
const EDITABLE_MESH_GEOMETRY_KEYS: readonly string[] = ["identifier", "kind", "mesh"];
const EDITABLE_MESH_WIRE_KEYS: readonly string[] = [
  "schemaVersion",
  "vertexPositions",
  "vertexIds",
  "vertexHalfEdge",
  "halfEdgeIds",
  "halfEdgeOrigin",
  "halfEdgeTwin",
  "halfEdgeNext",
  "halfEdgePrevious",
  "halfEdgeFace",
  "halfEdgeEdge",
  "edgeIds",
  "faceIds",
  "faceHalfEdge",
  "cornerUv",
  "cornerMaterial",
];
const TRANSFORM_KEYS: readonly string[] = ["translation", "rotation", "scale"];

/** `identifier` e `name` compartilham minLength 1 / maxLength 128 no schema v1. */
export function isSchemaText(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= DOCUMENT_TEXT_MAX_LENGTH;
}

/**
 * v1 e v2 são lidas; a v2 só acrescenta geometria `editableMesh`. Versão futura
 * é distinguível de estrutura inválida; ausência/lixo é INVALID_DOCUMENT.
 */
export function checkSchemaVersion(value: unknown): DocumentValidationFailure | null {
  if (typeof value === "number" && value > DOCUMENT_SCHEMA_VERSION) {
    return {
      success: false,
      code: "UNSUPPORTED_SCHEMA_VERSION",
      fieldPath: "schemaVersion",
      message: `schemaVersion ${value} não suportada; este kernel lê apenas até a versão ${DOCUMENT_SCHEMA_VERSION}.`,
    };
  }
  if (value !== 1 && value !== DOCUMENT_SCHEMA_VERSION) {
    return invalidDocument(
      "schemaVersion",
      `schemaVersion deve ser o inteiro 1 ou ${DOCUMENT_SCHEMA_VERSION}.`,
    );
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
  const geometries = readResourceArray(input.geometries, "geometries", readDocumentGeometry);
  if (!geometries.success) {
    return geometries;
  }

  return {
    success: true,
    value: {
      schemaVersion: DOCUMENT_SCHEMA_VERSION,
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

function readDocumentGeometry(
  value: unknown,
  fieldPath: string,
): DocumentReadResult<DocumentGeometry> {
  if (!isRecord(value)) {
    return invalidDocument(fieldPath, "geometry deve ser um objeto.");
  }
  if (value.kind === "primitive") {
    return readPrimitiveGeometry(value, fieldPath);
  }
  if (value.kind === "editableMesh") {
    return readEditableMeshGeometry(value, fieldPath);
  }
  return invalidDocument(
    joinPath(fieldPath, "kind"),
    'kind deve ser "primitive" ou "editableMesh".',
  );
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
  const recipe = readPrimitiveRecipe(value.recipe);
  if (!recipe.success) {
    const field = recipe.fieldPath.replace(/^recipe/, "");
    return invalidDocument(`${joinPath(fieldPath, "recipe")}${field}`, recipe.message);
  }
  return {
    success: true,
    value: { identifier: identifier.value, kind: "primitive", recipe: recipe.value },
  };
}

function readEditableMeshGeometry(
  value: unknown,
  fieldPath: string,
): DocumentReadResult<EditableMeshGeometry> {
  if (!isRecord(value)) {
    return invalidDocument(fieldPath, "editableMeshGeometry deve ser um objeto.");
  }
  const unexpected = findUnexpectedKey(value, EDITABLE_MESH_GEOMETRY_KEYS, fieldPath);
  if (unexpected !== null) {
    return unexpected;
  }
  const identifier = readSchemaText(value.identifier, joinPath(fieldPath, "identifier"));
  if (!identifier.success) {
    return identifier;
  }
  if (value.kind !== "editableMesh") {
    return invalidDocument(joinPath(fieldPath, "kind"), 'kind deve ser "editableMesh".');
  }
  if (!isRecord(value.mesh)) {
    return invalidDocument(joinPath(fieldPath, "mesh"), "mesh deve ser um objeto.");
  }
  const unexpectedMeshKey = findUnexpectedKey(
    value.mesh,
    EDITABLE_MESH_WIRE_KEYS,
    joinPath(fieldPath, "mesh"),
  );
  if (unexpectedMeshKey !== null) {
    return unexpectedMeshKey;
  }
  const mesh = readEditableMeshWire(value.mesh);
  if (!mesh.success) {
    const meshPath = mesh.fieldPath === "mesh" ? "mesh" : `mesh.${mesh.fieldPath}`;
    return invalidDocument(joinPath(fieldPath, meshPath), mesh.message);
  }
  return {
    success: true,
    value: {
      identifier: identifier.value,
      kind: "editableMesh",
      mesh: toEditableMeshWire(mesh.value),
    },
  };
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
