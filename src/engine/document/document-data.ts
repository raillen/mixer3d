import type { CubeRecipe } from "../geometry/cube.ts";
import type { EditableMeshWire } from "../geometry/editable-mesh/serialize-editable-mesh.ts";
import type { PrimitiveRecipe } from "../geometry/primitive.ts";
import type { ObjectTransform } from "../mathematics/transform.ts";

// Tipos canônicos do contrato v0.1 reaproveitados sem modificar mathematics/geometry.
export type { CubeRecipe, EditableMeshWire, ObjectTransform, PrimitiveRecipe };

/** Versões de schema aceitas na leitura; o kernel grava sempre a versão corrente. */
export type DocumentSchemaVersion = 1 | 2;
export const DOCUMENT_SCHEMA_VERSION: DocumentSchemaVersion = 2;

/** Unidades autorais aceitas na v1; conversão de entrada é explícita. */
export type DocumentUnits = "meters" | "generic";

/** maxLength de `identifier` e `name` no schema v1 (minLength 1). */
export const DOCUMENT_TEXT_MAX_LENGTH = 128;

/** maxItems por array de recursos no schema v1. */
export const DOCUMENT_ARRAY_MAX_ITEMS = 10_000;

export interface SceneObject {
  readonly identifier: string;
  readonly name: string;
  readonly geometryIdentifier: string;
  /** Sempre null na v0.1; hierarquia reservada para versão posterior. */
  readonly parentIdentifier: string | null;
  readonly transform: ObjectTransform;
  readonly visible: boolean;
  readonly locked: boolean;
}

export interface PrimitiveGeometry {
  readonly identifier: string;
  readonly kind: "primitive";
  readonly recipe: PrimitiveRecipe;
}

export interface EditableMeshGeometry {
  readonly identifier: string;
  readonly kind: "editableMesh";
  readonly mesh: EditableMeshWire;
}

export type DocumentGeometry = PrimitiveGeometry | EditableMeshGeometry;

export interface DocumentData {
  readonly schemaVersion: DocumentSchemaVersion;
  readonly identifier: string;
  readonly name: string;
  readonly units: DocumentUnits;
  readonly objects: readonly SceneObject[];
  readonly geometries: readonly DocumentGeometry[];
}

/** Estado autoral publicado com sua revisão; revision incrementa só em commits autorais. */
export interface DocumentSnapshot {
  readonly document: DocumentData;
  readonly revision: number;
}
