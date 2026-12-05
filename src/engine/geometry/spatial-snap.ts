import { invalid, success, type MathematicsResult } from "../mathematics/result.ts";
import type { Vector3 } from "../mathematics/vector3.ts";

export type SnapMode = "vertex" | "midpoint" | "edge" | "faceCenter" | "grid";
export type AnglePresetDegrees = 5 | 15 | 30 | 45 | 90;
export type WorkplanePreset = "worldXZ" | "worldXY" | "worldYZ" | "custom";

export interface SnapConfiguration {
  readonly enabled: boolean;
  readonly modes: readonly SnapMode[];
  readonly gridStep: number;
  readonly angleStepDegrees: AnglePresetDegrees;
  readonly distanceTolerance: number;
}

export interface WorkplaneFrame {
  readonly preset: WorkplanePreset;
  readonly origin: Vector3;
  readonly right: Vector3;
  readonly up: Vector3;
  readonly normal: Vector3;
}

export interface SnapObjectGeometry {
  readonly objectIdentifier: string;
  readonly vertices: readonly Vector3[];
  readonly edges: readonly (readonly [number, number])[];
  readonly faces: readonly (readonly number[])[];
}

export interface SnapCandidateResult {
  readonly snapped: boolean;
  readonly kind: SnapMode | "none";
  readonly sourceObjectIdentifier: string | null;
  readonly sourceElementIndex: number | null;
  readonly position: Vector3;
  readonly distance: number;
}

export const DEFAULT_SNAP_CONFIGURATION: SnapConfiguration = Object.freeze({
  enabled: true,
  modes: Object.freeze(["vertex", "midpoint", "edge", "faceCenter", "grid"] as const),
  gridStep: 0.25,
  angleStepDegrees: 15,
  distanceTolerance: 0.35,
});

export const DEFAULT_WORKPLANE_FRAME: WorkplaneFrame = Object.freeze({
  preset: "worldXZ",
  origin: Object.freeze([0, 0, 0] as const),
  right: Object.freeze([1, 0, 0] as const),
  up: Object.freeze([0, 0, 1] as const),
  normal: Object.freeze([0, 1, 0] as const),
});

export function presetWorkplaneFrame(preset: Exclude<WorkplanePreset, "custom">): WorkplaneFrame {
  if (preset === "worldXY") {
    return Object.freeze({
      preset,
      origin: Object.freeze([0, 0, 0] as const),
      right: Object.freeze([1, 0, 0] as const),
      up: Object.freeze([0, 1, 0] as const),
      normal: Object.freeze([0, 0, 1] as const),
    });
  }
  if (preset === "worldYZ") {
    return Object.freeze({
      preset,
      origin: Object.freeze([0, 0, 0] as const),
      right: Object.freeze([0, 0, -1] as const),
      up: Object.freeze([0, 1, 0] as const),
      normal: Object.freeze([1, 0, 0] as const),
    });
  }
  return DEFAULT_WORKPLANE_FRAME;
}

/**
 * Constrói plano de trabalho ortonormal right-handed a partir de origem e normal
 * não nula. Usado por workplane.set (v0.4).
 */
export function createCustomWorkplaneFrame(
  origin: Vector3,
  normal: Vector3,
): MathematicsResult<WorkplaneFrame> {
  if (!isFiniteVec3(origin) || !isFiniteVec3(normal)) {
    return invalid("workplane", "origem e normal do plano devem ter coordenadas finitas.");
  }
  const nLen = Math.hypot(normal[0], normal[1], normal[2]);
  if (nLen <= 1e-12) {
    return invalid("workplane", "normal do plano de trabalho não pode ser nula.");
  }
  const n: Vector3 = [normal[0] / nLen, normal[1] / nLen, normal[2] / nLen];
  const reference: Vector3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const rx = reference[1] * n[2] - reference[2] * n[1];
  const ry = reference[2] * n[0] - reference[0] * n[2];
  const rz = reference[0] * n[1] - reference[1] * n[0];
  const rLen = Math.hypot(rx, ry, rz);
  if (rLen <= 1e-12) {
    return invalid("workplane", "falha ao construir base ortonormal do plano.");
  }
  const right: Vector3 = [rx / rLen, ry / rLen, rz / rLen];
  const up: Vector3 = [
    n[1] * right[2] - n[2] * right[1],
    n[2] * right[0] - n[0] * right[2],
    n[0] * right[1] - n[1] * right[0],
  ];
  return success(
    Object.freeze({
      preset: "custom",
      origin: Object.freeze([origin[0], origin[1], origin[2]] as const),
      right: Object.freeze(right),
      up: Object.freeze(up),
      normal: Object.freeze(n),
    }),
  );
}

const MODE_PRIORITY: readonly SnapMode[] = ["vertex", "midpoint", "edge", "faceCenter", "grid"];

/**
 * Resolve o melhor candidato de snap espacial em world space, respeitando
 * prioridade vertex > midpoint > edge > faceCenter > grid e tolerância finita.
 */
export function findSnapCandidate(
  queryPoint: Vector3,
  objects: readonly SnapObjectGeometry[],
  workplane: WorkplaneFrame,
  config: SnapConfiguration,
): MathematicsResult<SnapCandidateResult> {
  if (!isFiniteVec3(queryPoint)) {
    return invalid("queryPoint", "ponto de consulta de snap deve ser finito.");
  }
  if (!config.enabled || config.modes.length === 0) {
    return success({
      snapped: false,
      kind: "none",
      sourceObjectIdentifier: null,
      sourceElementIndex: null,
      position: [...queryPoint],
      distance: 0,
    });
  }
  const allowed = new Set(config.modes);
  const bestByMode = new Map<SnapMode, SnapCandidateResult>();

  const recordCandidate = (candidate: SnapCandidateResult): void => {
    if (candidate.kind === "none" || candidate.distance > config.distanceTolerance) {
      return;
    }
    const existing = bestByMode.get(candidate.kind);
    if (existing === undefined || candidate.distance < existing.distance) {
      bestByMode.set(candidate.kind, candidate);
    }
  };

  for (const obj of objects) {
    if (allowed.has("vertex")) {
      for (let i = 0; i < obj.vertices.length; i += 1) {
        const v = obj.vertices[i];
        if (v !== undefined) {
          recordCandidate({
            snapped: true,
            kind: "vertex",
            sourceObjectIdentifier: obj.objectIdentifier,
            sourceElementIndex: i,
            position: [...v],
            distance: dist(queryPoint, v),
          });
        }
      }
    }
    if (allowed.has("midpoint") || allowed.has("edge")) {
      for (let i = 0; i < obj.edges.length; i += 1) {
        const edge = obj.edges[i];
        if (edge === undefined) {
          continue;
        }
        const a = obj.vertices[edge[0]];
        const b = obj.vertices[edge[1]];
        if (a === undefined || b === undefined) {
          continue;
        }
        if (allowed.has("midpoint")) {
          const mid: Vector3 = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
          recordCandidate({
            snapped: true,
            kind: "midpoint",
            sourceObjectIdentifier: obj.objectIdentifier,
            sourceElementIndex: i,
            position: mid,
            distance: dist(queryPoint, mid),
          });
        }
        if (allowed.has("edge")) {
          const projected = closestPointOnSegment(queryPoint, a, b);
          recordCandidate({
            snapped: true,
            kind: "edge",
            sourceObjectIdentifier: obj.objectIdentifier,
            sourceElementIndex: i,
            position: projected,
            distance: dist(queryPoint, projected),
          });
        }
      }
    }
    if (allowed.has("faceCenter")) {
      for (let i = 0; i < obj.faces.length; i += 1) {
        const face = obj.faces[i];
        if (face === undefined || face.length === 0) {
          continue;
        }
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (const vi of face) {
          const v = obj.vertices[vi] ?? [0, 0, 0];
          cx += v[0];
          cy += v[1];
          cz += v[2];
        }
        const center: Vector3 = [cx / face.length, cy / face.length, cz / face.length];
        recordCandidate({
          snapped: true,
          kind: "faceCenter",
          sourceObjectIdentifier: obj.objectIdentifier,
          sourceElementIndex: i,
          position: center,
          distance: dist(queryPoint, center),
        });
      }
    }
  }

  if (allowed.has("grid") && config.gridStep > 0) {
    const dx = queryPoint[0] - workplane.origin[0];
    const dy = queryPoint[1] - workplane.origin[1];
    const dz = queryPoint[2] - workplane.origin[2];
    const u = dx * workplane.right[0] + dy * workplane.right[1] + dz * workplane.right[2];
    const v = dx * workplane.up[0] + dy * workplane.up[1] + dz * workplane.up[2];
    const su = Math.round(u / config.gridStep) * config.gridStep;
    const sv = Math.round(v / config.gridStep) * config.gridStep;
    const gridPoint: Vector3 = [
      workplane.origin[0] + workplane.right[0] * su + workplane.up[0] * sv,
      workplane.origin[1] + workplane.right[1] * su + workplane.up[1] * sv,
      workplane.origin[2] + workplane.right[2] * su + workplane.up[2] * sv,
    ];
    recordCandidate({
      snapped: true,
      kind: "grid",
      sourceObjectIdentifier: null,
      sourceElementIndex: null,
      position: gridPoint,
      distance: dist(queryPoint, gridPoint),
    });
  }

  for (const mode of MODE_PRIORITY) {
    const candidate = bestByMode.get(mode);
    if (candidate !== undefined) {
      return success(candidate);
    }
  }

  return success({
    snapped: false,
    kind: "none",
    sourceObjectIdentifier: null,
    sourceElementIndex: null,
    position: [...queryPoint],
    distance: 0,
  });
}

function closestPointOnSegment(p: Vector3, a: Vector3, b: Vector3): Vector3 {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq <= 1e-18) {
    return [...a];
  }
  const apx = p[0] - a[0];
  const apy = p[1] - a[1];
  const apz = p[2] - a[2];
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / lenSq));
  return [a[0] + abx * t, a[1] + aby * t, a[2] + abz * t];
}

function dist(a: Vector3, b: Vector3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function isFiniteVec3(v: Vector3): boolean {
  return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}
