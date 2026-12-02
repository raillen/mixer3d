import type { Vector3 } from "./vector3";

/** AABB expressa no mesmo frame dos pontos que a originaram. */
export interface Bounds {
  readonly minimum: Vector3;
  readonly maximum: Vector3;
}

/** Os oito cantos de um AABB, na ordem dos eixos x, y e z. */
export function boundsCorners(bounds: Bounds): readonly Vector3[] {
  const { minimum, maximum } = bounds;
  const corners: Vector3[] = [];

  for (const x of [minimum[0], maximum[0]]) {
    for (const y of [minimum[1], maximum[1]]) {
      for (const z of [minimum[2], maximum[2]]) {
        corners.push([x, y, z]);
      }
    }
  }

  return corners;
}
