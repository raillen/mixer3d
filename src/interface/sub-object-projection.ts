import type { SubObjectDomain } from "../editor/sessions/spatial-session.ts";
import { triangulatePolygonFace } from "../engine/geometry/triangulate-polygon.ts";
import { transformPoint } from "../engine/mathematics/transform.ts";
import type { Vector3 } from "../engine/mathematics/vector3.ts";
import type { SubObjectOverlayModel } from "../rendering/render-scene-model.ts";
import type { InspectedObject, MeshTopologyView } from "./editor-read-model.ts";

export interface PickHitInput {
  readonly identifier: string;
  readonly distance?: number;
  readonly faceIndex?: number;
  readonly point?: readonly [number, number, number];
}

/**
 * Resolve um hit de raycast em viewport para o identificador estável de face,
 * aresta ou vértice mais próximo no objeto ativo (v0.4).
 */
export function resolvePickedSubElement(
  activeObject: InspectedObject,
  topology: MeshTopologyView,
  domain: Exclude<SubObjectDomain, "object">,
  hit: PickHitInput,
): string | null {
  if (topology.sourceKind !== "editableMesh") {
    return null;
  }
  const worldVertices = toWorldVertices(activeObject, topology);
  const hitFace =
    hit.faceIndex !== undefined ? findFaceByTriangleIndex(topology, hit.faceIndex) : null;

  if (domain === "face") {
    if (hitFace?.identifier !== null && hitFace?.identifier !== undefined) {
      return hitFace.identifier;
    }
    if (hit.point !== undefined) {
      return findClosestFaceByCentroid(topology, worldVertices, hit.point);
    }
    return null;
  }

  if (hit.point === undefined) {
    return null;
  }

  if (domain === "vertex") {
    const candidateIndices =
      hitFace !== null ? hitFace.vertexIndices : topology.vertices.map((vertex) => vertex.index);
    let bestId: string | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;
    for (const vertexIndex of candidateIndices) {
      const vertex = topology.vertices[vertexIndex];
      const position = worldVertices[vertexIndex];
      if (vertex === undefined || vertex.identifier === null || position === undefined) {
        continue;
      }
      const distSq = distanceSquared(position, hit.point);
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestId = vertex.identifier;
      }
    }
    return bestId;
  }

  const candidateEdges = filterEdgesForFace(topology, hitFace);
  const edgesToScan = candidateEdges.length > 0 ? candidateEdges : topology.edges;
  let bestEdgeId: string | null = null;
  let bestEdgeDistSq = Number.POSITIVE_INFINITY;
  for (const edge of edgesToScan) {
    if (edge.identifier === null) {
      continue;
    }
    const pointA = worldVertices[edge.vertexIndices[0]];
    const pointB = worldVertices[edge.vertexIndices[1]];
    if (pointA === undefined || pointB === undefined) {
      continue;
    }
    const distSq = pointToSegmentDistanceSquared(hit.point, pointA, pointB);
    if (distSq < bestEdgeDistSq) {
      bestEdgeDistSq = distSq;
      bestEdgeId = edge.identifier;
    }
  }
  return bestEdgeId;
}

/**
 * Projeta a sub-seleção corrente do objeto ativo para geometria de overlay em
 * world space, consumida pelo renderer derivado (scene-sync).
 */
export function buildSubObjectOverlay(
  activeObject: InspectedObject | null,
  topology: MeshTopologyView | null,
  domain: SubObjectDomain,
  selectedIdentifiers: readonly string[],
): SubObjectOverlayModel | null {
  if (
    activeObject === null ||
    topology?.sourceKind !== "editableMesh" ||
    domain === "object" ||
    selectedIdentifiers.length === 0
  ) {
    return null;
  }
  const selectedSet = new Set(selectedIdentifiers);
  const worldVertices = toWorldVertices(activeObject, topology);

  if (domain === "face") {
    const selectedFacePolygons: (readonly (readonly [number, number, number])[])[] = [];
    for (const face of topology.faces) {
      if (face.identifier === null || !selectedSet.has(face.identifier)) {
        continue;
      }
      const polygon: (readonly [number, number, number])[] = [];
      for (const vertexIndex of face.vertexIndices) {
        const position = worldVertices[vertexIndex];
        if (position !== undefined) {
          polygon.push(position);
        }
      }
      if (polygon.length >= 3) {
        selectedFacePolygons.push(polygon);
      }
    }
    return selectedFacePolygons.length > 0
      ? { objectIdentifier: activeObject.identifier, selectedFacePolygons }
      : null;
  }

  if (domain === "edge") {
    const selectedEdgeSegments: (readonly [
      readonly [number, number, number],
      readonly [number, number, number],
    ])[] = [];
    for (const edge of topology.edges) {
      if (edge.identifier === null || !selectedSet.has(edge.identifier)) {
        continue;
      }
      const pointA = worldVertices[edge.vertexIndices[0]];
      const pointB = worldVertices[edge.vertexIndices[1]];
      if (pointA !== undefined && pointB !== undefined) {
        selectedEdgeSegments.push([pointA, pointB]);
      }
    }
    return selectedEdgeSegments.length > 0
      ? { objectIdentifier: activeObject.identifier, selectedEdgeSegments }
      : null;
  }

  const selectedVertexPoints: (readonly [number, number, number])[] = [];
  for (const vertex of topology.vertices) {
    if (vertex.identifier === null || !selectedSet.has(vertex.identifier)) {
      continue;
    }
    const point = worldVertices[vertex.index];
    if (point !== undefined) {
      selectedVertexPoints.push(point);
    }
  }
  return selectedVertexPoints.length > 0
    ? { objectIdentifier: activeObject.identifier, selectedVertexPoints }
    : null;
}

export function sanitizeSubElementSelection(
  topology: MeshTopologyView | null,
  domain: SubObjectDomain,
  selectedIdentifiers: readonly string[],
): readonly string[] {
  if (topology?.sourceKind !== "editableMesh" || domain === "object") {
    return [];
  }
  const valid = new Set<string>();
  const source =
    domain === "face" ? topology.faces : domain === "edge" ? topology.edges : topology.vertices;
  for (const element of source) {
    if (element.identifier !== null) {
      valid.add(element.identifier);
    }
  }
  return selectedIdentifiers.filter((identifier) => valid.has(identifier));
}

export function findOpenBoundaryEdgeLoops(
  edges: MeshTopologyView["edges"],
): readonly (readonly string[])[] {
  const boundaryEdges = edges.filter((edge) => edge.isBoundary && edge.identifier !== null);
  const components: string[][] = [];
  const remaining = new Set(boundaryEdges.map((edge) => edge.index));
  const edgesByVertex = new Map<number, number[]>();
  for (const edge of boundaryEdges) {
    for (const vertexIndex of edge.vertexIndices) {
      const list = edgesByVertex.get(vertexIndex) ?? [];
      list.push(edge.index);
      edgesByVertex.set(vertexIndex, list);
    }
  }
  for (const startEdge of boundaryEdges) {
    if (!remaining.has(startEdge.index)) {
      continue;
    }
    const component: string[] = [];
    const queue = [startEdge.index];
    remaining.delete(startEdge.index);
    while (queue.length > 0) {
      const currentIndex = queue.shift();
      const edge = boundaryEdges.find((candidate) => candidate.index === currentIndex);
      if (edge === undefined || edge.identifier === null) {
        continue;
      }
      component.push(edge.identifier);
      for (const vertexIndex of edge.vertexIndices) {
        for (const neighbor of edgesByVertex.get(vertexIndex) ?? []) {
          if (remaining.has(neighbor)) {
            remaining.delete(neighbor);
            queue.push(neighbor);
          }
        }
      }
    }
    components.push(component);
  }
  return components;
}

function toWorldVertices(
  activeObject: InspectedObject,
  topology: MeshTopologyView,
): readonly Vector3[] {
  return topology.vertices.map((vertex) => {
    const transformed = transformPoint(vertex.position, activeObject.transform);
    return transformed.success ? transformed.value : vertex.position;
  });
}

function findFaceByTriangleIndex(
  topology: MeshTopologyView,
  triangleIndex: number,
): MeshTopologyView["faces"][number] | null {
  if (!Number.isInteger(triangleIndex) || triangleIndex < 0) {
    return null;
  }
  const vertices = topology.vertices.map((vertex) => vertex.position);
  let cursor = 0;
  for (const face of topology.faces) {
    const triangulated = triangulatePolygonFace(vertices, face.vertexIndices, face.normal);
    const triCount = triangulated.success
      ? triangulated.value.length / 3
      : Math.max(0, face.vertexIndices.length - 2);
    if (triangleIndex >= cursor && triangleIndex < cursor + triCount) {
      return face;
    }
    cursor += triCount;
  }
  return null;
}

function findClosestFaceByCentroid(
  topology: MeshTopologyView,
  worldVertices: readonly Vector3[],
  point: readonly [number, number, number],
): string | null {
  let bestId: string | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (const face of topology.faces) {
    if (face.identifier === null || face.vertexIndices.length === 0) {
      continue;
    }
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let count = 0;
    for (const index of face.vertexIndices) {
      const pos = worldVertices[index];
      if (pos !== undefined) {
        sx += pos[0];
        sy += pos[1];
        sz += pos[2];
        count += 1;
      }
    }
    if (count === 0) {
      continue;
    }
    const distSq = distanceSquared([sx / count, sy / count, sz / count], point);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestId = face.identifier;
    }
  }
  return bestId;
}

function filterEdgesForFace(
  topology: MeshTopologyView,
  face: MeshTopologyView["faces"][number] | null,
): readonly MeshTopologyView["edges"][number][] {
  if (face === null) {
    return [];
  }
  const pairs = new Set<string>();
  const ring = face.vertexIndices;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (a !== undefined && b !== undefined) {
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      pairs.add(`${low}:${high}`);
    }
  }
  return topology.edges.filter((edge) => {
    const low = Math.min(edge.vertexIndices[0], edge.vertexIndices[1]);
    const high = Math.max(edge.vertexIndices[0], edge.vertexIndices[1]);
    return pairs.has(`${low}:${high}`);
  });
}

function distanceSquared(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  return dx * dx + dy * dy + dz * dz;
}

function pointToSegmentDistanceSquared(
  p: readonly [number, number, number],
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq <= 1e-12) {
    return distanceSquared(p, a);
  }
  const tRaw = ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / lenSq;
  const t = Math.max(0, Math.min(1, tRaw));
  return distanceSquared(p, [a[0] + abx * t, a[1] + aby * t, a[2] + abz * t]);
}
