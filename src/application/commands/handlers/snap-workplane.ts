import {
  DEFAULT_SPATIAL_SESSION,
  updateSnapConfiguration,
  updateWorkplaneFrame,
  type SpatialSessionState,
} from "../../../editor/sessions/spatial-session.ts";
import {
  createCustomWorkplaneFrame,
  presetWorkplaneFrame,
  type AnglePresetDegrees,
  type SnapConfiguration,
  type SnapMode,
  type WorkplanePreset,
} from "../../../engine/geometry/spatial-snap.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import type { Vector3 } from "../../../engine/mathematics/vector3.ts";
import type { JsonObject } from "../command-descriptor.ts";
import { mutationFailure, type MutationHandler, type MutationOutcome } from "./mutation-handler.ts";

/** snap.configure (v0.4): configura modos de snap, gridStep, angleStep e tolerância na sessão. */
export const configureSnap: MutationHandler = (context, input) => {
  if (!isRecord(input)) {
    return mutationFailure("INVALID_INPUT", "arguments deve ser um objeto.", "/arguments");
  }
  const currentSpatial = context.spatial ?? DEFAULT_SPATIAL_SESSION;
  const current = currentSpatial.snap;

  const enabled = input.enabled === undefined ? current.enabled : input.enabled;
  const modes = input.modes === undefined ? current.modes : readSnapModes(input.modes);
  const gridStep = input.gridStep === undefined ? current.gridStep : input.gridStep;
  const angleStepDegrees =
    input.angleStepDegrees === undefined ? current.angleStepDegrees : input.angleStepDegrees;
  const distanceTolerance =
    input.distanceTolerance === undefined ? current.distanceTolerance : input.distanceTolerance;

  if (
    typeof enabled !== "boolean" ||
    modes === null ||
    typeof gridStep !== "number" ||
    !Number.isFinite(gridStep) ||
    gridStep <= 0 ||
    !isAnglePreset(angleStepDegrees) ||
    typeof distanceTolerance !== "number" ||
    !Number.isFinite(distanceTolerance) ||
    distanceTolerance <= 0
  ) {
    return mutationFailure(
      "INVALID_INPUT",
      "Parâmetros inválidos para snap.configure.",
      "/arguments",
    );
  }

  const nextConfig: SnapConfiguration = {
    enabled,
    modes,
    gridStep,
    angleStepDegrees,
    distanceTolerance,
  };
  const nextSpatial = updateSnapConfiguration(currentSpatial, nextConfig);
  return spatialOutcome(nextSpatial);
};

/** workplane.set (v0.4): altera plano de trabalho para preset ou base customizada ortonormal. */
export const setWorkplane: MutationHandler = (context, input) => {
  if (!isRecord(input)) {
    return mutationFailure("INVALID_INPUT", "arguments deve ser um objeto.", "/arguments");
  }
  const preset = input.preset;
  if (!isWorkplanePreset(preset)) {
    return mutationFailure(
      "INVALID_INPUT",
      "preset de plano de trabalho inválido.",
      "/arguments/preset",
    );
  }
  const currentSpatial = context.spatial ?? DEFAULT_SPATIAL_SESSION;

  if (preset !== "custom") {
    const nextSpatial = updateWorkplaneFrame(currentSpatial, presetWorkplaneFrame(preset));
    return spatialOutcome(nextSpatial);
  }

  const origin = readVector3(input.origin);
  const normal = readVector3(input.normal);
  if (origin === null || normal === null) {
    return mutationFailure(
      "INVALID_INPUT",
      "workplane customizado exige origin e normal finitos.",
      "/arguments",
    );
  }
  const custom = createCustomWorkplaneFrame(origin, normal);
  if (!custom.success) {
    return mutationFailure("INVALID_INPUT", custom.message, "/arguments/normal");
  }
  const nextSpatial = updateWorkplaneFrame(currentSpatial, custom.value);
  return spatialOutcome(nextSpatial);
};

export function projectSpatialState(spatial: SpatialSessionState): JsonObject {
  return {
    snap: {
      enabled: spatial.snap.enabled,
      modes: [...spatial.snap.modes],
      gridStep: spatial.snap.gridStep,
      angleStepDegrees: spatial.snap.angleStepDegrees,
      distanceTolerance: spatial.snap.distanceTolerance,
    },
    workplane: {
      preset: spatial.workplane.preset,
      origin: [...spatial.workplane.origin],
      right: [...spatial.workplane.right],
      up: [...spatial.workplane.up],
      normal: [...spatial.workplane.normal],
    },
  };
}

function spatialOutcome(spatial: SpatialSessionState): MutationOutcome {
  return {
    success: true,
    kind: "spatial",
    spatial,
    output: projectSpatialState(spatial),
    diagnostics: [],
  };
}

function readSnapModes(value: unknown): readonly SnapMode[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const allowed: readonly string[] = ["vertex", "midpoint", "edge", "faceCenter", "grid"];
  const result: SnapMode[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !allowed.includes(item) || result.includes(item as SnapMode)) {
      return null;
    }
    result.push(item as SnapMode);
  }
  return result;
}

function isAnglePreset(value: unknown): value is AnglePresetDegrees {
  return value === 5 || value === 15 || value === 30 || value === 45 || value === 90;
}

function isWorkplanePreset(value: unknown): value is WorkplanePreset {
  return value === "worldXZ" || value === "worldXY" || value === "worldYZ" || value === "custom";
}

function readVector3(value: unknown): Vector3 | null {
  if (!Array.isArray(value) || value.length !== 3) {
    return null;
  }
  const items: readonly unknown[] = value;
  const x = items[0];
  const y = items[1];
  const z = items[2];
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof z !== "number" ||
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    !Number.isFinite(z)
  ) {
    return null;
  }
  return [x, y, z];
}
