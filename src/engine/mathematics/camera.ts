import type { Bounds3 } from "./bounds.ts";
import { isRecord } from "./value-guards.ts";
import { validateVector3, type Vector3 } from "./vector3.ts";

/**
 * Câmera de viewport como dado puro (v0.2). position/target bastam para
 * perspectiva e ortográfica: a altura do frustum ortográfico deriva da
 * distância e do mesmo FOV, então há uma única representação de zoom.
 */
export interface CameraState {
  readonly position: Vector3;
  readonly target: Vector3;
  readonly projection: "perspective" | "orthographic";
}

export const CAMERA_FIELD_OF_VIEW_DEGREES = 50;
/** Enquadrar objetos nos limites autorais (1e6) exige distâncias maiores que eles. */
export const CAMERA_COORDINATE_LIMIT = 1e9;
export const CAMERA_MINIMUM_DISTANCE = 1e-6;
const FRAME_MARGIN = 1.2;

export const DEFAULT_CAMERA: CameraState = {
  position: [3, 2.4, 3.6],
  target: [0, 0, 0],
  projection: "perspective",
};

export function isCameraState(value: unknown): value is CameraState {
  if (!isRecord(value) || !validateVector3(value.position) || !validateVector3(value.target)) {
    return false;
  }
  const withinLimit = [...value.position, ...value.target].every(
    (component) => Math.abs(component) <= CAMERA_COORDINATE_LIMIT,
  );
  return (
    withinLimit &&
    cameraDistance(value as unknown as CameraState) >= CAMERA_MINIMUM_DISTANCE &&
    (value.projection === "perspective" || value.projection === "orthographic")
  );
}

export function cameraDistance(camera: Pick<CameraState, "position" | "target">): number {
  return Math.hypot(
    camera.position[0] - camera.target[0],
    camera.position[1] - camera.target[1],
    camera.position[2] - camera.target[2],
  );
}

/** Enquadra bounds mantendo a direção de observação e a projeção atuais. */
export function frameBounds(camera: CameraState, bounds: Bounds3): CameraState {
  const center: Vector3 = [
    (bounds.minimum[0] + bounds.maximum[0]) / 2,
    (bounds.minimum[1] + bounds.maximum[1]) / 2,
    (bounds.minimum[2] + bounds.maximum[2]) / 2,
  ];
  const radius = Math.max(
    Math.hypot(
      bounds.maximum[0] - center[0],
      bounds.maximum[1] - center[1],
      bounds.maximum[2] - center[2],
    ),
    0.5,
  );
  const halfFieldOfView = (CAMERA_FIELD_OF_VIEW_DEGREES * Math.PI) / 360;
  const distance = Math.min(
    (radius / Math.sin(halfFieldOfView)) * FRAME_MARGIN,
    CAMERA_COORDINATE_LIMIT / 2,
  );
  const scale = distance / cameraDistance(camera);
  return {
    projection: camera.projection,
    target: center,
    position: [
      center[0] + (camera.position[0] - camera.target[0]) * scale,
      center[1] + (camera.position[1] - camera.target[1]) * scale,
      center[2] + (camera.position[2] - camera.target[2]) * scale,
    ],
  };
}

export type ViewDirection = "front" | "right" | "top";

/** Frente olha -Z a partir de +Z (document-and-mathematics.md). */
const VIEW_OFFSETS: Readonly<Record<ViewDirection, Vector3>> = {
  front: [0, 0, 1],
  right: [1, 0, 0],
  top: [0, 1, 0],
};

export function lookFrom(camera: CameraState, direction: ViewDirection): CameraState {
  const distance = cameraDistance(camera);
  const offset = VIEW_OFFSETS[direction];
  return {
    projection: camera.projection,
    target: camera.target,
    position: [
      camera.target[0] + offset[0] * distance,
      camera.target[1] + offset[1] * distance,
      camera.target[2] + offset[2] * distance,
    ],
  };
}
