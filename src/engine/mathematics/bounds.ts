import type { Vector3 } from "./vector3.ts";

/** AABB expressa no mesmo frame dos pontos que a originaram. */
export interface Bounds3 {
  readonly minimum: Vector3;
  readonly maximum: Vector3;
}
