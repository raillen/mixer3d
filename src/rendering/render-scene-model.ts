import type { PrimitiveRecipe } from "../engine/geometry/primitive.ts";
import type { ObjectTransform } from "../engine/mathematics/transform.ts";

/**
 * DTO de leitura consumido pelo renderer (module-boundaries: rendering lê DTOs,
 * nunca escreve Document). A fonte autoral é o Document do dispatcher; este
 * modelo é uma projeção derivada montada pela interface a partir das queries.
 */
export interface RenderObjectModel {
  readonly identifier: string;
  readonly name: string;
  readonly recipe: PrimitiveRecipe;
  readonly transform: ObjectTransform;
  readonly visible: boolean;
}

export interface RenderSceneModel {
  /** Chave de conteúdo do cache: documentIdentifier + revision (open pode carregar revision igual com conteúdo diferente). */
  readonly documentIdentifier: string | null;
  readonly revision: number;
  readonly objects: readonly RenderObjectModel[];
  readonly selectedIdentifiers: readonly string[];
  readonly activeIdentifier?: string | null;
  readonly shading?: "solid" | "clay" | "wireframe";
}
