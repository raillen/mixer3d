import {
  AmbientLight,
  AxesHelper,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  GridHelper,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshMatcapMaterial,
  Points,
  PointsMaterial,
  Scene,
  Vector3,
} from "three";
import type { Material } from "three";
import { triangulatePolygonFace } from "../engine/geometry/triangulate-polygon.ts";
import type {
  RenderGeometryModel,
  RenderObjectModel,
  RenderSceneModel,
  SubObjectOverlayModel,
  WorkplaneRenderModel,
} from "./render-scene-model.ts";

/**
 * Sincronização derivada Document→cena Three (MIX-010, v0.2). O renderer NUNCA é
 * fonte autoral: a geometria chega avaliada pelo núcleo (object.inspect), já
 * agnóstica à origem. Cache por conteúdo (documentIdentifier+revision) e por
 * geometria: mudança irrelevante (seleção, shading, hover) troca apenas
 * material/contorno. Selecionado e ativo têm contorno (forma, não só cor); o
 * ativo ganha eixos. Shading é inspeção: nunca altera material autoral.
 */
export interface SceneSync {
  readonly scene: Scene;
  sync(model: RenderSceneModel): void;
  /** Devolve true quando o destaque mudou (o host pede um frame). */
  setHovered(identifier: string | null): boolean;
  getMesh(identifier: string): Mesh | null;
  /** Visíveis e passíveis de picking. */
  listMeshes(): readonly Mesh[];
  /** Descarta manipulação de preview (gizmo) reaplicando os dados do último modelo. */
  reset(): void;
  dispose(): void;
}

type Shading = NonNullable<RenderSceneModel["shading"]>;
type MaterialState = "default" | "hover" | "selected";

interface GeometryCacheEntry {
  readonly geometry: BufferGeometry;
  readonly outline: EdgesGeometry;
  references: number;
}

interface MeshCacheEntry {
  readonly mesh: Mesh<BufferGeometry, Material>;
  geometryKey: string;
  transformKey: string;
  outline: LineSegments | null;
}

const COLORS: Readonly<Record<Shading, Readonly<Record<MaterialState, number>>>> = {
  solid: { default: 0x9aa7b8, hover: 0xb9c4d3, selected: 0x4d7fb5 },
  clay: { default: 0xc4a08a, hover: 0xdab7a1, selected: 0x7f9fc4 },
  wireframe: { default: 0xb7c2d0, hover: 0xffffff, selected: 0x6fb1ff },
};
const SELECTED_EMISSIVE = 0x1a3a5c;
const ACTIVE_OUTLINE = 0xffffff;
const SELECTED_OUTLINE = 0xffa23a;

export function createSceneSync(): SceneSync {
  const scene = new Scene();
  const ambientLight = new AmbientLight(0xffffff, 0.7);
  const directionalLight = new DirectionalLight(0xffffff, 1.0);
  directionalLight.position.set(5, 10, 7);
  const grid = new GridHelper(10, 10, 0x8a8a8a, 0x4a4a4a);
  grid.name = "reference-grid";
  scene.add(ambientLight, directionalLight, grid);

  const materials = new Map<string, Material>();
  const activeOutlineMaterial = new LineBasicMaterial({ color: ACTIVE_OUTLINE });
  const selectedOutlineMaterial = new LineBasicMaterial({ color: SELECTED_OUTLINE });
  const subObjectFaceMaterial = new MeshBasicMaterial({
    color: 0xffc857,
    side: DoubleSide,
    transparent: true,
    opacity: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const subObjectEdgeMaterial = new LineBasicMaterial({ color: 0x38bdf8, depthTest: false });
  const subObjectVertexMaterial = new PointsMaterial({
    color: 0xf43f5e,
    size: 8,
    sizeAttenuation: false,
    depthTest: false,
  });
  const subObjectOverlayGroup = new Group();
  subObjectOverlayGroup.name = "sub-object-overlay";
  scene.add(subObjectOverlayGroup);
  const activeAxes = new AxesHelper(1);
  const geometryCache = new Map<string, GeometryCacheEntry>();
  const meshCache = new Map<string, MeshCacheEntry>();
  let lastModel: RenderSceneModel | null = null;
  let lastContentKey = "";
  let lastOverlayKey = "";
  let hovered: string | null = null;

  function materialFor(shading: Shading, state: MaterialState): Material {
    const key = `${shading}:${state}`;
    const existing = materials.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const color = COLORS[shading][state];
    // DoubleSide: o plano precisa ser visível e clicável por baixo.
    const material =
      shading === "wireframe"
        ? new MeshBasicMaterial({ color, wireframe: true })
        : shading === "clay"
          ? new MeshMatcapMaterial({ color, side: DoubleSide })
          : new MeshLambertMaterial({
              color,
              side: DoubleSide,
              emissive: state === "selected" ? SELECTED_EMISSIVE : 0x000000,
            });
    materials.set(key, material);
    return material;
  }

  function acquireGeometry(
    key: string,
    geometryModel: RenderGeometryModel,
  ): GeometryCacheEntry | null {
    const existing = geometryCache.get(key);
    if (existing !== undefined) {
      existing.references += 1;
      return existing;
    }
    const geometry = buildGeometry(geometryModel);
    if (geometry === null) {
      return null;
    }
    const entry = { geometry, outline: new EdgesGeometry(geometry), references: 1 };
    geometryCache.set(key, entry);
    return entry;
  }

  function releaseGeometry(key: string): void {
    const entry = geometryCache.get(key);
    if (entry === undefined) {
      return;
    }
    entry.references -= 1;
    if (entry.references <= 0) {
      entry.geometry.dispose();
      entry.outline.dispose();
      geometryCache.delete(key);
    }
  }

  function removeMesh(identifier: string, entry: MeshCacheEntry): void {
    entry.mesh.clear();
    scene.remove(entry.mesh);
    releaseGeometry(entry.geometryKey);
    meshCache.delete(identifier);
  }

  function syncObjects(model: RenderSceneModel): void {
    const present = new Set<string>();
    for (const object of model.objects) {
      present.add(object.identifier);
      syncObject(object);
    }
    for (const [identifier, entry] of meshCache) {
      if (!present.has(identifier)) {
        removeMesh(identifier, entry);
      }
    }
  }

  function syncObject(object: RenderObjectModel): void {
    const geometryKey = JSON.stringify(object.geometry);
    const transformKey = JSON.stringify(object.transform);
    let entry = meshCache.get(object.identifier);
    if (entry?.geometryKey !== geometryKey) {
      const cached = acquireGeometry(geometryKey, object.geometry);
      if (cached === null) {
        // Geometria inválida não gera mesh fake; remove mesh obsoleto se houver.
        if (entry !== undefined) {
          removeMesh(object.identifier, entry);
        }
        return;
      }
      if (entry === undefined) {
        const mesh = new Mesh<BufferGeometry, Material>(
          cached.geometry,
          materialFor("solid", "default"),
        );
        mesh.name = object.identifier;
        scene.add(mesh);
        entry = { mesh, geometryKey, transformKey: "", outline: null };
        meshCache.set(object.identifier, entry);
      } else {
        releaseGeometry(entry.geometryKey);
        entry.mesh.geometry = cached.geometry;
        entry.geometryKey = geometryKey;
        entry.mesh.clear();
        entry.outline = null;
      }
    }
    if (entry.transformKey !== transformKey) {
      entry.mesh.position.set(...object.transform.translation);
      entry.mesh.quaternion.set(...object.transform.rotation);
      entry.mesh.scale.set(...object.transform.scale);
      entry.transformKey = transformKey;
    }
    entry.mesh.visible = object.visible;
  }

  function applyHighlights(): void {
    const shading = lastModel?.shading ?? "solid";
    const selected = new Set(lastModel?.selectedIdentifiers ?? []);
    for (const [identifier, entry] of meshCache) {
      const isSelected = selected.has(identifier);
      const state = isSelected ? "selected" : identifier === hovered ? "hover" : "default";
      entry.mesh.material = materialFor(shading, state);
      const outline = geometryCache.get(entry.geometryKey)?.outline;
      if (!isSelected || outline === undefined) {
        if (entry.outline !== null) {
          entry.mesh.remove(entry.outline);
          entry.outline = null;
        }
        continue;
      }
      if (entry.outline === null) {
        entry.outline = new LineSegments(outline, selectedOutlineMaterial);
        entry.mesh.add(entry.outline);
      }
      const isActive = identifier === lastModel?.activeIdentifier;
      entry.outline.material = isActive ? activeOutlineMaterial : selectedOutlineMaterial;
      if (isActive) {
        entry.mesh.add(activeAxes);
      } else if (activeAxes.parent === entry.mesh) {
        entry.mesh.remove(activeAxes);
      }
    }
  }

  function disposeOverlayChildren(): void {
    for (const child of subObjectOverlayGroup.children) {
      if (
        (child instanceof Mesh || child instanceof LineSegments || child instanceof Points) &&
        child.geometry instanceof BufferGeometry
      ) {
        child.geometry.dispose();
      }
    }
    subObjectOverlayGroup.clear();
  }

  function applyWorkplane(workplane: WorkplaneRenderModel | null | undefined): void {
    if (workplane === null || workplane === undefined) {
      grid.position.set(0, 0, 0);
      grid.quaternion.identity();
      return;
    }
    const xAxis = new Vector3(...workplane.right).normalize();
    const yAxis = new Vector3(...workplane.normal).normalize();
    const zAxis = new Vector3().crossVectors(xAxis, yAxis).normalize();
    const basis = new Matrix4().makeBasis(xAxis, yAxis, zAxis);
    grid.position.set(...workplane.origin);
    grid.quaternion.setFromRotationMatrix(basis);
  }

  function applySubObjectOverlay(overlay: SubObjectOverlayModel | null | undefined): void {
    const nextKey = overlay === null || overlay === undefined ? "" : JSON.stringify(overlay);
    if (nextKey !== lastOverlayKey) {
      disposeOverlayChildren();
      lastOverlayKey = nextKey;
      if (overlay !== null && overlay !== undefined) {
        const faceGeom = buildOverlayFacesGeometry(overlay.selectedFacePolygons ?? []);
        if (faceGeom !== null) {
          const faceMesh = new Mesh(faceGeom, subObjectFaceMaterial);
          faceMesh.name = "sub-object-faces";
          faceMesh.renderOrder = 1;
          subObjectOverlayGroup.add(faceMesh);
        }
        const edgeGeom = buildOverlayEdgesGeometry(overlay.selectedEdgeSegments ?? []);
        if (edgeGeom !== null) {
          const edgeLines = new LineSegments(edgeGeom, subObjectEdgeMaterial);
          edgeLines.name = "sub-object-edges";
          edgeLines.renderOrder = 2;
          subObjectOverlayGroup.add(edgeLines);
        }
        const vertexGeom = buildOverlayPointsGeometry(overlay.selectedVertexPoints ?? []);
        if (vertexGeom !== null) {
          const vertexPoints = new Points(vertexGeom, subObjectVertexMaterial);
          vertexPoints.name = "sub-object-vertices";
          vertexPoints.renderOrder = 3;
          subObjectOverlayGroup.add(vertexPoints);
        }
      }
    }
    const hostMesh =
      overlay === null || overlay === undefined
        ? null
        : (meshCache.get(overlay.objectIdentifier)?.mesh ?? null);
    if (hostMesh === null) {
      subObjectOverlayGroup.visible = false;
      return;
    }
    subObjectOverlayGroup.visible = hostMesh.visible;
    subObjectOverlayGroup.position.copy(hostMesh.position);
    subObjectOverlayGroup.quaternion.copy(hostMesh.quaternion);
    subObjectOverlayGroup.scale.copy(hostMesh.scale);
  }

  function sync(model: RenderSceneModel): void {
    lastModel = model;
    const contentKey = `${model.documentIdentifier ?? "null"}:${model.revision}`;
    if (contentKey !== lastContentKey) {
      syncObjects(model);
      lastContentKey = contentKey;
    }
    applyWorkplane(model.workplane);
    applyHighlights();
    applySubObjectOverlay(model.subObjectOverlay);
  }

  return {
    scene,
    sync,
    setHovered(identifier): boolean {
      if (identifier === hovered) {
        return false;
      }
      hovered = identifier;
      applyHighlights();
      return true;
    },
    getMesh: (identifier) => meshCache.get(identifier)?.mesh ?? null,
    listMeshes: () =>
      [...meshCache.values()].map((entry) => entry.mesh).filter((mesh) => mesh.visible),
    reset(): void {
      lastContentKey = "";
      for (const entry of meshCache.values()) {
        entry.transformKey = "";
      }
      if (lastModel !== null) {
        sync(lastModel);
      }
    },
    dispose(): void {
      disposeOverlayChildren();
      lastOverlayKey = "";
      for (const [identifier, entry] of meshCache) {
        removeMesh(identifier, entry);
      }
      for (const material of materials.values()) {
        material.dispose();
      }
      materials.clear();
      activeOutlineMaterial.dispose();
      selectedOutlineMaterial.dispose();
      subObjectFaceMaterial.dispose();
      subObjectEdgeMaterial.dispose();
      subObjectVertexMaterial.dispose();
      activeAxes.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      scene.remove(ambientLight, directionalLight, grid, subObjectOverlayGroup);
      scene.clear();
      lastModel = null;
      lastContentKey = "";
    },
  };
}

/**
 * BufferGeometry derivada da geometria AVALIADA do núcleo: cada face triangulada
 * por ear-clipping planar, non-indexed, com a normal plana da face. Arestas de
 * contorno vêm do EdgesGeometry sobre esta malha.
 */
function buildGeometry(model: RenderGeometryModel): BufferGeometry | null {
  const faceTriangles: {
    readonly indices: readonly number[];
    readonly normal: readonly [number, number, number];
  }[] = [];
  let triangleCount = 0;
  for (const face of model.faces) {
    const triangulated = triangulatePolygonFace(model.vertices, face.vertexIndices, face.normal);
    if (!triangulated.success) {
      return null;
    }
    faceTriangles.push({ indices: triangulated.value, normal: face.normal });
    triangleCount += triangulated.value.length / 3;
  }
  if (triangleCount === 0) {
    return null;
  }
  const positions = new Float32Array(triangleCount * 9);
  const normals = new Float32Array(triangleCount * 9);
  let vertexCursor = 0;
  for (const face of faceTriangles) {
    for (const index of face.indices) {
      const vertex = model.vertices[index];
      if (vertex === undefined) {
        return null;
      }
      positions.set(vertex, vertexCursor * 3);
      normals.set(face.normal, vertexCursor * 3);
      vertexCursor += 1;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

function buildOverlayFacesGeometry(
  polygons: readonly (readonly (readonly [number, number, number])[])[],
): BufferGeometry | null {
  const triangles: number[] = [];
  for (const polygon of polygons) {
    if (polygon.length < 3) {
      continue;
    }
    const normal = polygonNewellNormal(polygon);
    if (normal === null) {
      continue;
    }
    const indices = polygon.map((_, index) => index);
    const triangulated = triangulatePolygonFace(polygon, indices, normal);
    if (!triangulated.success) {
      continue;
    }
    for (const index of triangulated.value) {
      const point = polygon[index];
      if (point !== undefined) {
        triangles.push(point[0], point[1], point[2]);
      }
    }
  }
  if (triangles.length === 0) {
    return null;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(triangles), 3));
  return geometry;
}

function buildOverlayEdgesGeometry(
  segments: readonly (readonly [
    readonly [number, number, number],
    readonly [number, number, number],
  ])[],
): BufferGeometry | null {
  if (segments.length === 0) {
    return null;
  }
  const coords = new Float32Array(segments.length * 6);
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    if (seg === undefined) {
      continue;
    }
    coords.set(seg[0], i * 6);
    coords.set(seg[1], i * 6 + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(coords, 3));
  return geometry;
}

function buildOverlayPointsGeometry(
  points: readonly (readonly [number, number, number])[],
): BufferGeometry | null {
  if (points.length === 0) {
    return null;
  }
  const coords = new Float32Array(points.length * 3);
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (pt !== undefined) {
      coords.set(pt, i * 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(coords, 3));
  return geometry;
}

function polygonNewellNormal(
  points: readonly (readonly [number, number, number])[],
): readonly [number, number, number] | null {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i] ?? [0, 0, 0];
    const b = points[(i + 1) % points.length] ?? a;
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const length = Math.hypot(nx, ny, nz);
  if (!Number.isFinite(length) || length <= 1e-12) {
    return null;
  }
  return [nx / length, ny / length, nz / length];
}
