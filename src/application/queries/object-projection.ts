import type { SceneObject } from "../../engine/document/document-data.ts";
import type { Bounds3 } from "../../engine/mathematics/bounds.ts";
import type { JsonObject } from "../commands/command-descriptor.ts";

/**
 * Projeção read-only do objeto conforme outputSchema de object.list/object.inspect.
 * Tuplas do transform são compartilhadas com o snapshot congelado (imutáveis por
 * freeze, ownership D5); nenhum dado autoral é copiado ou alterado.
 */
export function projectSceneObject(object: SceneObject): JsonObject {
  return {
    identifier: object.identifier,
    name: object.name,
    geometryIdentifier: object.geometryIdentifier,
    parentIdentifier: object.parentIdentifier,
    transform: {
      translation: object.transform.translation,
      rotation: object.transform.rotation,
      scale: object.transform.scale,
    },
    visible: object.visible,
    locked: object.locked,
  };
}

/** Bounds derivados como DTO literal (interfaces do engine não têm índice implícito). */
export function projectBounds(bounds: Bounds3): JsonObject {
  return { minimum: bounds.minimum, maximum: bounds.maximum };
}

/** Ordenação por code unit (comparação padrão de strings), não por locale. */
export function compareByIdentifier(
  left: { readonly identifier: string },
  right: { readonly identifier: string },
): number {
  if (left.identifier < right.identifier) {
    return -1;
  }
  if (left.identifier > right.identifier) {
    return 1;
  }
  return 0;
}
