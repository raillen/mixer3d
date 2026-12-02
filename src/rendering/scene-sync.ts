import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  GridHelper,
  Mesh,
  MeshLambertMaterial,
  Scene,
} from "three";
import { evaluateCube } from "../engine/geometry/cube.ts";
import type { CubeRecipe } from "../engine/geometry/cube.ts";
import type { RenderObjectModel, RenderSceneModel } from "./render-scene-model.ts";

/**
 * Sincronização derivada Document→cena Three (MIX-010). O renderer NUNCA é fonte
 * autoral: posições/normais/triângulos vêm de evaluateCube (núcleo), não de
 * BoxGeometry. Cache por conteúdo (documentIdentifier+revision) e por receita:
 * mudança irrelevante (seleção) troca apenas material; geometria só é recriada
 * quando a receita muda, e descartada quando o último usuário sai.
 */
export interface SceneSync {
  readonly scene: Scene;
  sync(model: RenderSceneModel): void;
  dispose(): void;
}

interface GeometryCacheEntry {
  readonly geometry: BufferGeometry;
  references: number;
}

interface MeshCacheEntry {
  readonly mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  geometryKey: string;
  transformKey: string;
  selected: boolean;
}

const DEFAULT_COLOR = 0x9aa7b8;
const SELECTED_COLOR = 0x4d7fb5;
const SELECTED_EMISSIVE = 0x1a3a5c;

export function createSceneSync(): SceneSync {
  const scene = new Scene();
  const ambientLight = new AmbientLight(0xffffff, 0.7);
  const directionalLight = new DirectionalLight(0xffffff, 1.0);
  directionalLight.position.set(5, 10, 7);
  const grid = new GridHelper(10, 10, 0x8a8a8a, 0x4a4a4a);
  grid.name = "reference-grid";
  scene.add(ambientLight, directionalLight, grid);

  const defaultMaterial = new MeshLambertMaterial({ color: DEFAULT_COLOR });
  const selectedMaterial = new MeshLambertMaterial({
    color: SELECTED_COLOR,
    emissive: SELECTED_EMISSIVE,
  });
  const geometryCache = new Map<string, GeometryCacheEntry>();
  const meshCache = new Map<string, MeshCacheEntry>();
  let lastContentKey = "";
  let lastSelectionKey = "";

  function acquireGeometry(key: string, recipe: CubeRecipe): BufferGeometry | null {
    const existing = geometryCache.get(key);
    if (existing !== undefined) {
      existing.references += 1;
      return existing.geometry;
    }
    const geometry = buildCubeGeometry(recipe);
    if (geometry === null) {
      return null;
    }
    geometryCache.set(key, { geometry, references: 1 });
    return geometry;
  }

  function releaseGeometry(key: string): void {
    const entry = geometryCache.get(key);
    if (entry === undefined) {
      return;
    }
    entry.references -= 1;
    if (entry.references <= 0) {
      entry.geometry.dispose();
      geometryCache.delete(key);
    }
  }

  function syncObjects(model: RenderSceneModel): void {
    const present = new Set<string>();
    for (const object of model.objects) {
      present.add(object.identifier);
      syncObject(object);
    }
    for (const [identifier, entry] of meshCache) {
      if (!present.has(identifier)) {
        scene.remove(entry.mesh);
        releaseGeometry(entry.geometryKey);
        meshCache.delete(identifier);
      }
    }
  }

  function syncObject(object: RenderObjectModel): void {
    const geometryKey = recipeKey(object.recipe);
    const transformKey = transformKeyOf(object);
    let entry = meshCache.get(object.identifier);
    if (entry?.geometryKey !== geometryKey) {
      const geometry = acquireGeometry(geometryKey, object.recipe);
      if (geometry === null) {
        // Receita inválida não gera geometria fake; remove mesh obsoleto se houver.
        if (entry !== undefined) {
          scene.remove(entry.mesh);
          releaseGeometry(entry.geometryKey);
          meshCache.delete(object.identifier);
        }
        return;
      }
      if (entry === undefined) {
        const mesh = new Mesh(geometry, defaultMaterial);
        mesh.name = object.identifier;
        scene.add(mesh);
        entry = { mesh, geometryKey, transformKey: "", selected: false };
        meshCache.set(object.identifier, entry);
      } else {
        releaseGeometry(entry.geometryKey);
        entry.mesh.geometry = geometry;
        entry.geometryKey = geometryKey;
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

  function syncSelection(selectedIdentifiers: readonly string[]): void {
    for (const [identifier, entry] of meshCache) {
      const selected = selectedIdentifiers.includes(identifier);
      if (entry.selected !== selected) {
        entry.mesh.material = selected ? selectedMaterial : defaultMaterial;
        entry.selected = selected;
      }
    }
  }

  return {
    scene,
    sync(model: RenderSceneModel): void {
      const contentKey = `${model.documentIdentifier ?? "null"}:${model.revision}`;
      if (contentKey !== lastContentKey) {
        syncObjects(model);
        lastContentKey = contentKey;
      }
      const selectionKey = model.selectedIdentifiers.join("|");
      if (selectionKey !== lastSelectionKey) {
        syncSelection(model.selectedIdentifiers);
        lastSelectionKey = selectionKey;
      }
    },
    dispose(): void {
      for (const entry of meshCache.values()) {
        scene.remove(entry.mesh);
      }
      meshCache.clear();
      for (const entry of geometryCache.values()) {
        entry.geometry.dispose();
      }
      geometryCache.clear();
      defaultMaterial.dispose();
      selectedMaterial.dispose();
      grid.geometry.dispose();
      grid.material.dispose();
      scene.remove(ambientLight, directionalLight, grid);
      scene.clear();
      lastContentKey = "";
      lastSelectionKey = "";
    },
  };
}

function recipeKey(recipe: CubeRecipe): string {
  return `${recipe.kind}:${recipe.dimensions.join(",")}`;
}

function transformKeyOf(object: RenderObjectModel): string {
  return JSON.stringify([
    object.transform.translation,
    object.transform.rotation,
    object.transform.scale,
  ]);
}

/**
 * BufferGeometry derivada da geometria AVALIADA do núcleo: triângulos de
 * cube.triangleIndices expandidos (non-indexed) com normais planas de
 * cube.faces. Invariante de cube.ts: 2 triângulos por face, na ordem das faces.
 */
function buildCubeGeometry(recipe: CubeRecipe): BufferGeometry | null {
  const evaluated = evaluateCube(recipe);
  if (!evaluated.success) {
    return null;
  }
  const cube = evaluated.value;
  if (cube.triangleIndices.length !== cube.faces.length * 6) {
    return null;
  }
  const positions = new Float32Array(cube.triangleIndices.length * 3);
  const normals = new Float32Array(cube.triangleIndices.length * 3);
  for (let corner = 0; corner < cube.triangleIndices.length; corner += 1) {
    const vertexIndex = cube.triangleIndices[corner];
    const vertex = vertexIndex === undefined ? undefined : cube.vertices[vertexIndex];
    const face = cube.faces[Math.floor(corner / 6)];
    if (vertex === undefined || face === undefined) {
      return null;
    }
    positions[corner * 3] = vertex[0];
    positions[corner * 3 + 1] = vertex[1];
    positions[corner * 3 + 2] = vertex[2];
    normals[corner * 3] = face.normal[0];
    normals[corner * 3 + 1] = face.normal[1];
    normals[corner * 3 + 2] = face.normal[2];
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
