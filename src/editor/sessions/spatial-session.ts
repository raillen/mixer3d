import {
  DEFAULT_SNAP_CONFIGURATION,
  DEFAULT_WORKPLANE_FRAME,
  type SnapConfiguration,
  type WorkplaneFrame,
} from "../../engine/geometry/spatial-snap.ts";

export type SubObjectDomain = "object" | "face" | "edge" | "vertex";

export interface SubObjectSelection {
  readonly domain: SubObjectDomain;
  readonly elementIdentifiers: readonly string[];
}

/**
 * Estado espacial de sessão (v0.4, MIX-021): snap, workplane e sub-seleção de UI/viewport.
 * Separado de EditorSessionData para preservar contratos anteriores e nunca gerar Undo.
 */
export interface SpatialSessionState {
  readonly snap: SnapConfiguration;
  readonly workplane: WorkplaneFrame;
  readonly subObjectSelection: SubObjectSelection;
}

export const DEFAULT_SUB_OBJECT_SELECTION: SubObjectSelection = Object.freeze({
  domain: "object",
  elementIdentifiers: Object.freeze([]),
});

export const DEFAULT_SPATIAL_SESSION: SpatialSessionState = Object.freeze({
  snap: DEFAULT_SNAP_CONFIGURATION,
  workplane: DEFAULT_WORKPLANE_FRAME,
  subObjectSelection: DEFAULT_SUB_OBJECT_SELECTION,
});

export function updateSnapConfiguration(
  spatial: SpatialSessionState,
  snap: SnapConfiguration,
): SpatialSessionState {
  return Object.freeze({
    ...spatial,
    snap: Object.freeze({
      ...snap,
      modes: Object.freeze([...snap.modes]),
    }),
  });
}

export function updateWorkplaneFrame(
  spatial: SpatialSessionState,
  workplane: WorkplaneFrame,
): SpatialSessionState {
  return Object.freeze({
    ...spatial,
    workplane: Object.freeze({
      preset: workplane.preset,
      origin: Object.freeze([...workplane.origin] as const),
      right: Object.freeze([...workplane.right] as const),
      up: Object.freeze([...workplane.up] as const),
      normal: Object.freeze([...workplane.normal] as const),
    }),
  });
}

export function updateSubObjectSelection(
  spatial: SpatialSessionState,
  selection: SubObjectSelection,
): SpatialSessionState {
  return Object.freeze({
    ...spatial,
    subObjectSelection: Object.freeze({
      domain: selection.domain,
      elementIdentifiers: Object.freeze([...selection.elementIdentifiers]),
    }),
  });
}
