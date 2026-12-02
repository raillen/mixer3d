/**
 * MIX-012 spike: data-oriented half-edge mesh record.
 * Dense parallel arrays indexed by element slot; slot order is NOT identity.
 * Stable opaque identifiers live in the *Ids arrays and are never reused.
 * Boundary half-edges carry face slot -1 and form closed border loops.
 * Owner convention: arrays are readonly at the API boundary; edit functions
 * in this spike produce new meshes (copy-on-edit), never mutate the input.
 */

export interface PolygonSoupFace {
  readonly vertexIndices: readonly number[];
  /** Optional UV per face corner, aligned with vertexIndices. */
  readonly cornerUv?: readonly (readonly [number, number])[];
  /** Optional material slot per face corner, aligned with vertexIndices. */
  readonly cornerMaterial?: readonly number[];
}

export interface PolygonSoup {
  readonly positions: readonly (readonly [number, number, number])[];
  readonly faces: readonly PolygonSoupFace[];
}

/** Injected deterministic identifier source; the spike never generates IDs implicitly. */
export type CreateIdentifier = () => string;

export interface HalfEdgeMesh {
  /** xyz triples, 3 numbers per vertex slot. */
  readonly vertexPositions: Float64Array;
  readonly vertexIds: readonly string[];
  /** One outgoing half-edge slot per vertex; -1 when the vertex is unused. */
  readonly vertexHalfEdge: Int32Array;
  readonly halfEdgeIds: readonly string[];
  readonly halfEdgeOrigin: Int32Array;
  readonly halfEdgeTwin: Int32Array;
  readonly halfEdgeNext: Int32Array;
  readonly halfEdgePrevious: Int32Array;
  /** Face slot, or -1 for a boundary half-edge. */
  readonly halfEdgeFace: Int32Array;
  readonly halfEdgeEdge: Int32Array;
  readonly edgeIds: readonly string[];
  readonly faceIds: readonly string[];
  /** One half-edge slot per face, starting the face loop. */
  readonly faceHalfEdge: Int32Array;
  /** UV pair per half-edge corner; boundary corners keep [0, 0]. */
  readonly cornerUv: Float64Array;
  /** Material slot per half-edge corner; -1 means no material. */
  readonly cornerMaterial: Int32Array;
}

export type HalfEdgeResult<Value> =
  | { readonly success: true; readonly value: Value }
  | {
      readonly success: false;
      readonly code: "INVALID_INPUT" | "NON_MANIFOLD_EDGE" | "NON_MANIFOLD_VERTEX";
      readonly fieldPath: string;
      readonly message: string;
    };

export function halfEdgeSuccess<Value>(value: Value): HalfEdgeResult<Value> {
  return { success: true, value };
}

export function halfEdgeFailure(
  code: "INVALID_INPUT" | "NON_MANIFOLD_EDGE" | "NON_MANIFOLD_VERTEX",
  fieldPath: string,
  message: string,
): HalfEdgeResult<never> {
  return { success: false, code, fieldPath, message };
}
