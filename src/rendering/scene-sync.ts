import {
  AmbientLight,
  AxesHelper,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  GridHelper,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshMatcapMaterial,
  Scene,
} from "three";
import type { Material } from "three";
import type {
  RenderGeometryModel,
  RenderObjectModel,
  RenderSceneModel,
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
  const activeAxes = new AxesHelper(1);
  const geometryCache = new Map<string, GeometryCacheEntry>();
  const meshCache = new Map<string, MeshCacheEntry>();
  let lastModel: RenderSceneModel | null = null;
  let lastContentKey = "";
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

  function sync(model: RenderSceneModel): void {
    lastModel = model;
    const contentKey = `${model.documentIdentifier ?? "null"}:${model.revision}`;
    if (contentKey !== lastContentKey) {
      syncObjects(model);
      lastContentKey = contentKey;
    }
    applyHighlights();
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
      for (const [identifier, entry] of meshCache) {
        removeMesh(identifier, entry);
      }
      for (const material of materials.values()) {
        material.dispose();
      }
      materials.clear();
      activeOutlineMaterial.dispose();
      selectedOutlineMaterial.dispose();
      activeAxes.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      scene.remove(ambientLight, directionalLight, grid);
      scene.clear();
      lastModel = null;
      lastContentKey = "";
    },
  };
}

/**
 * BufferGeometry derivada da geometria AVALIADA do núcleo: cada face em leque,
 * non-indexed, com a normal plana da face. Arestas de contorno vêm do
 * EdgesGeometry sobre esta malha.
 */
function buildGeometry(model: RenderGeometryModel): BufferGeometry | null {
  let triangleCount = 0;
  for (const face of model.faces) {
    if (face.vertexIndices.length < 3) {
      return null;
    }
    triangleCount += face.vertexIndices.length - 2;
  }
  if (triangleCount === 0) {
    return null;
  }
  const positions = new Float32Array(triangleCount * 9);
  const normals = new Float32Array(triangleCount * 9);
  let vertexCursor = 0;
  for (const face of model.faces) {
    for (let corner = 2; corner < face.vertexIndices.length; corner += 1) {
      for (const index of [
        face.vertexIndices[0],
        face.vertexIndices[corner - 1],
        face.vertexIndices[corner],
      ]) {
        const vertex = index === undefined ? undefined : model.vertices[index];
        if (vertex === undefined) {
          return null;
        }
        positions.set(vertex, vertexCursor * 3);
        normals.set(face.normal, vertexCursor * 3);
        vertexCursor += 1;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
