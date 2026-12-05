import type { EditableMesh } from "./editable-mesh.ts";
import { floatAt, identifierAt } from "./dense-array-access.ts";
import { boundaryLoops, faceVertexSlots } from "./navigate-editable-mesh.ts";
import { maxLoopPlanarityDeviation, triangulatePolygonFace } from "../triangulate-polygon.ts";
import type { Vector3 } from "../../mathematics/vector3.ts";

/**
 * Geometry Doctor (MIX-020): diagnóstico puro e não destrutivo de malha editável.
 * Reporta achados localizáveis (IDs de objeto, faces e vértices) e sugestão de
 * comando remediador, sem jamais reparar ou mutar a geometria silenciosamente.
 */

export type MeshDoctorCode = "INVALID_INPUT" | "UNSUPPORTED_TOPOLOGY";
export type MeshDoctorSeverity = "info" | "warning";

export interface MeshDoctorFinding {
  readonly code: MeshDoctorCode;
  readonly severity: MeshDoctorSeverity;
  readonly message: string;
  readonly relatedIdentifiers: readonly string[];
  readonly remediationCommandIdentifier?: string;
}

export interface MeshDoctorReport {
  readonly valid: boolean;
  readonly boundaryLoopCount: number;
  readonly findings: readonly MeshDoctorFinding[];
}

const DUPLICATE_VERTEX_EPSILON = 1e-6;
const PLANARITY_TOLERANCE = 1e-3;
const AREA_EPSILON = 1e-12;

export function diagnoseEditableMesh(
  mesh: EditableMesh,
  objectIdentifier: string,
): MeshDoctorReport {
  const vertices: Vector3[] = [];
  for (let slot = 0; slot < mesh.vertexIds.length; slot += 1) {
    vertices.push([
      floatAt(mesh.vertexPositions, slot * 3),
      floatAt(mesh.vertexPositions, slot * 3 + 1),
      floatAt(mesh.vertexPositions, slot * 3 + 2),
    ]);
  }

  const findings: MeshDoctorFinding[] = [];
  let valid = true;

  for (let faceSlot = 0; faceSlot < mesh.faceIds.length; faceSlot += 1) {
    const faceId = identifierAt(mesh.faceIds, faceSlot);
    const loop = faceVertexSlots(mesh, faceSlot);
    const areaNormal = newellNormalAndArea(vertices, loop);
    if (areaNormal === null) {
      valid = false;
      findings.push({
        code: "INVALID_INPUT",
        severity: "warning",
        message: `Face "${faceId}" do objeto "${objectIdentifier}" é degenerada (área nula).`,
        relatedIdentifiers: [objectIdentifier, faceId],
        remediationCommandIdentifier: "mesh.deleteElements",
      });
      continue;
    }

    const triangulated = triangulatePolygonFace(vertices, loop, areaNormal.normal);
    if (!triangulated.success) {
      valid = false;
      findings.push({
        code: "UNSUPPORTED_TOPOLOGY",
        severity: "warning",
        message: `Face "${faceId}" possui contorno inválido ou autointersectante: ${triangulated.message}`,
        relatedIdentifiers: [objectIdentifier, faceId],
        remediationCommandIdentifier: "mesh.deleteElements",
      });
      continue;
    }

    if (loop.length >= 4) {
      const deviation = maxLoopPlanarityDeviation(vertices, loop, areaNormal.normal);
      if (deviation > PLANARITY_TOLERANCE) {
        valid = false;
        findings.push({
          code: "UNSUPPORTED_TOPOLOGY",
          severity: "warning",
          message: `Face "${faceId}" está não planar (desvio ${deviation.toExponential(2)}).`,
          relatedIdentifiers: [objectIdentifier, faceId],
          remediationCommandIdentifier: "mesh.splitFace",
        });
      }
    }
  }

  const epsSquared = DUPLICATE_VERTEX_EPSILON * DUPLICATE_VERTEX_EPSILON;
  for (let i = 0; i < vertices.length; i += 1) {
    const a = vertices[i];
    if (a === undefined) {
      continue;
    }
    for (let j = i + 1; j < vertices.length; j += 1) {
      const b = vertices[j];
      if (b === undefined) {
        continue;
      }
      const dx = a[0] - b[0];
      const dy = a[1] - b[1];
      const dz = a[2] - b[2];
      if (dx * dx + dy * dy + dz * dz <= epsSquared) {
        const idA = identifierAt(mesh.vertexIds, i);
        const idB = identifierAt(mesh.vertexIds, j);
        valid = false;
        findings.push({
          code: "INVALID_INPUT",
          severity: "warning",
          message: `Vértices "${idA}" e "${idB}" estão sobrepostos (distância <= ${DUPLICATE_VERTEX_EPSILON}).`,
          relatedIdentifiers: [objectIdentifier, idA, idB],
          remediationCommandIdentifier: "mesh.mergeVertices",
        });
      }
    }
  }

  const openLoops = boundaryLoops(mesh);
  if (openLoops.length > 0) {
    findings.push({
      code: "UNSUPPORTED_TOPOLOGY",
      severity: "info",
      message: `Malha aberta com ${openLoops.length} laço(s) de borda.`,
      relatedIdentifiers: [objectIdentifier],
    });
  }

  return { valid, boundaryLoopCount: openLoops.length, findings };
}

function newellNormalAndArea(
  vertices: readonly Vector3[],
  loop: readonly number[],
): { readonly normal: Vector3 } | null {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < loop.length; i += 1) {
    const current = vertices[loop[i] ?? 0] ?? [0, 0, 0];
    const next = vertices[loop[(i + 1) % loop.length] ?? 0] ?? current;
    x += (current[1] - next[1]) * (current[2] + next[2]);
    y += (current[2] - next[2]) * (current[0] + next[0]);
    z += (current[0] - next[0]) * (current[1] + next[1]);
  }
  const magnitude = Math.hypot(x, y, z);
  if (!Number.isFinite(magnitude) || magnitude * 0.5 <= AREA_EPSILON) {
    return null;
  }
  return { normal: [x / magnitude, y / magnitude, z / magnitude] };
}
