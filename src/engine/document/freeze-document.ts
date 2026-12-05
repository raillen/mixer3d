import type { EditableMeshWire } from "../geometry/editable-mesh/serialize-editable-mesh.ts";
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
    if (geometry.kind === "primitive") {
      if (geometry.recipe.kind === "cube") {
        Object.freeze(geometry.recipe.dimensions);
      }
      Object.freeze(geometry.recipe);
    } else {
      freezeEditableMeshWire(geometry.mesh);
    }
    Object.freeze(geometry);
  }
  Object.freeze(document.objects);
  Object.freeze(document.geometries);
  return Object.freeze(document);
}

function freezeEditableMeshWire(mesh: EditableMeshWire): void {
  Object.freeze(mesh.vertexPositions);
  Object.freeze(mesh.vertexIds);
  Object.freeze(mesh.vertexHalfEdge);
  Object.freeze(mesh.halfEdgeIds);
  Object.freeze(mesh.halfEdgeOrigin);
  Object.freeze(mesh.halfEdgeTwin);
  Object.freeze(mesh.halfEdgeNext);
  Object.freeze(mesh.halfEdgePrevious);
  Object.freeze(mesh.halfEdgeFace);
  Object.freeze(mesh.halfEdgeEdge);
  Object.freeze(mesh.edgeIds);
  Object.freeze(mesh.faceIds);
  Object.freeze(mesh.faceHalfEdge);
  Object.freeze(mesh.cornerUv);
  Object.freeze(mesh.cornerMaterial);
  Object.freeze(mesh);
}
