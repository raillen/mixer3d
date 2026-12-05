import type { ObjectTransform } from "../engine/mathematics/transform.ts";

/**
 * DTO de leitura consumido pelo renderer (module-boundaries: rendering lê DTOs,
 * nunca escreve Document). A geometria já vem avaliada pelo núcleo: o renderer
 * não conhece receitas nem o tipo de origem (primitiva ou malha editável).
 */
export interface RenderGeometryModel {
  readonly vertices: readonly (readonly [number, number, number])[];
  readonly faces: readonly {
    readonly vertexIndices: readonly number[];
    readonly normal: readonly [number, number, number];
  }[];
}

export interface RenderObjectModel {
  readonly identifier: string;
  readonly name: string;
  readonly geometry: RenderGeometryModel;
  readonly transform: ObjectTransform;
  readonly visible: boolean;
}

export interface SubObjectOverlayModel {
  readonly objectIdentifier: string;
  readonly selectedFacePolygons?: readonly (readonly (readonly [number, number, number])[])[];
  readonly selectedEdgeSegments?: readonly (readonly [
    readonly [number, number, number],
    readonly [number, number, number],
  ])[];
  readonly selectedVertexPoints?: readonly (readonly [number, number, number])[];
}

export interface WorkplaneRenderModel {
  readonly origin: readonly [number, number, number];
  readonly right: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
}

export interface RenderSceneModel {
  /** Chave de conteúdo do cache: documentIdentifier + revision (open pode carregar revision igual com conteúdo diferente). */
  readonly documentIdentifier: string | null;
  readonly revision: number;
  readonly objects: readonly RenderObjectModel[];
  readonly selectedIdentifiers: readonly string[];
  readonly activeIdentifier?: string | null;
  readonly shading?: "solid" | "clay" | "wireframe";
  readonly subObjectOverlay?: SubObjectOverlayModel | null;
  readonly workplane?: WorkplaneRenderModel | null;
}
