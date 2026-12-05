/**
 * Malha half-edge data-oriented do kernel (v0.4, ADR-002/ADR-009). Arrays
 * densos indexados pelo slot; slot NÃO é identidade. Identificadores opacos
 * vivem nos arrays *Ids e nunca são reutilizados. Half-edges de borda têm
 * face -1 e formam laços fechados. A API é somente leitura: toda edição devolve
 * um novo registro (copy-on-edit), o input nunca é mutado.
 */

export interface PolygonSoupFace {
  readonly vertexIndices: readonly number[];
  /** UV por corner, alinhado com vertexIndices. */
  readonly cornerUv?: readonly (readonly [number, number])[];
  /** Slot de material por corner, alinhado com vertexIndices. */
  readonly cornerMaterial?: readonly number[];
}

/** Entrada construtora: vértices compartilhados + faces poligonais CCW. */
export interface PolygonSoup {
  readonly positions: readonly (readonly [number, number, number])[];
  readonly faces: readonly PolygonSoupFace[];
}

/** Fonte determinística de identificadores; o kernel nunca gera IDs implicitamente. */
export type CreateIdentifier = () => string;

export interface EditableMesh {
  /** xyz por vértice (3 números por slot). */
  readonly vertexPositions: Float64Array;
  readonly vertexIds: readonly string[];
  /** Um half-edge de saída por vértice; -1 quando o vértice não é usado. */
  readonly vertexHalfEdge: Int32Array;
  readonly halfEdgeIds: readonly string[];
  readonly halfEdgeOrigin: Int32Array;
  readonly halfEdgeTwin: Int32Array;
  readonly halfEdgeNext: Int32Array;
  readonly halfEdgePrevious: Int32Array;
  /** Slot da face, ou -1 para half-edge de borda. */
  readonly halfEdgeFace: Int32Array;
  readonly halfEdgeEdge: Int32Array;
  readonly edgeIds: readonly string[];
  readonly faceIds: readonly string[];
  /** Um half-edge por face, iniciando o laço da face. */
  readonly faceHalfEdge: Int32Array;
  /** Par UV por corner de half-edge; corners de borda guardam [0, 0]. */
  readonly cornerUv: Float64Array;
  /** Slot de material por corner; -1 significa sem material. */
  readonly cornerMaterial: Int32Array;
}

/** Remap do contrato: um identificador antigo mapeia para um ou muitos novos. */
export interface ElementRemapEntry {
  readonly oldIdentifier: string;
  readonly newIdentifiers: readonly string[];
}

export interface MeshEditResult {
  readonly mesh: EditableMesh;
  readonly remap: readonly ElementRemapEntry[];
  readonly createdVertexIdentifiers: readonly string[];
  readonly createdEdgeIdentifiers: readonly string[];
  readonly createdFaceIdentifiers: readonly string[];
  readonly createdHalfEdgeIdentifiers: readonly string[];
  readonly deletedIdentifiers: readonly string[];
}

export type EditableMeshErrorCode = "INVALID_INPUT" | "NON_MANIFOLD_EDGE" | "NON_MANIFOLD_VERTEX";

export type EditableMeshResult<Value> =
  | { readonly success: true; readonly value: Value }
  | {
      readonly success: false;
      readonly code: EditableMeshErrorCode;
      readonly fieldPath: string;
      readonly message: string;
    };

export function editableMeshSuccess<Value>(value: Value): EditableMeshResult<Value> {
  return { success: true, value };
}

export function editableMeshFailure(
  code: EditableMeshErrorCode,
  fieldPath: string,
  message: string,
): EditableMeshResult<never> {
  return { success: false, code, fieldPath, message };
}
