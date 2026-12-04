import type { DocumentData } from "./document-data.ts";

/**
 * Mecanismo de ownership (D5): freeze profundo nos pontos de entrada.
 * createEmptyDocument e validateDocumentData devolvem documentos congelados;
 * lookups entregam a referência armazenada sem cópia porque nada pode mutá-la.
 * A estrutura é rasa e fixa, então cada tupla/record é congelado explicitamente.
 */
export function freezeDocumentData(document: DocumentData): DocumentData {
  for (const object of document.objects) {
    Object.freeze(object.transform.translation);
    Object.freeze(object.transform.rotation);
    Object.freeze(object.transform.scale);
    Object.freeze(object.transform);
    Object.freeze(object);
  }
  for (const geometry of document.geometries) {
    if (geometry.recipe.kind === "cube") {
      Object.freeze(geometry.recipe.dimensions);
    }
    Object.freeze(geometry.recipe);
    Object.freeze(geometry);
  }
  Object.freeze(document.objects);
  Object.freeze(document.geometries);
  return Object.freeze(document);
}
