import type { DocumentData, PrimitiveGeometry, SceneObject } from "./document-data.ts";

/**
 * Lookup por ID estável. Devolve a referência armazenada (ou null); documentos
 * produzidos por createEmptyDocument/validateDocumentData são congelados, então
 * a referência não é mutável (ownership D5 por freeze, sem cópia por leitura).
 */
export function getObjectById(document: DocumentData, identifier: string): SceneObject | null {
  return document.objects.find((object) => object.identifier === identifier) ?? null;
}

export function getGeometryById(
  document: DocumentData,
  identifier: string,
): PrimitiveGeometry | null {
  return document.geometries.find((geometry) => geometry.identifier === identifier) ?? null;
}
