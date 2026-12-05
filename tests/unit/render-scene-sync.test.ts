import { describe, expect, it } from "vitest";
import { Mesh, Vector3 } from "three";
import type { BufferGeometry, Material, MeshLambertMaterial } from "three";
import { evaluateCube } from "../../src/engine/geometry/cube.ts";
import type { CubeRecipe } from "../../src/engine/geometry/cube.ts";
import { transformPoint } from "../../src/engine/mathematics/transform.ts";
import type { ObjectTransform } from "../../src/engine/mathematics/transform.ts";
import { createSceneSync } from "../../src/rendering/scene-sync.ts";
import type {
  RenderObjectModel,
  RenderSceneModel,
} from "../../src/rendering/render-scene-model.ts";

/**
 * Renderer DERIVADO: a geometria Three corresponde byte a byte à geometria
 * avaliada do núcleo (evaluateCube), o transform corresponde ao TRS canônico,
 * o cache evita recriação por mudança irrelevante e o disposal é real.
 */
const IDENTITY: ObjectTransform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

function makeObject(
  identifier: string,
  recipe: CubeRecipe = { kind: "cube", dimensions: [1, 1, 1] },
  transform: ObjectTransform = IDENTITY,
): RenderObjectModel {
  const evaluated = evaluateCube(recipe);
  if (!evaluated.success) {
    throw new Error(`geometria de teste inválida: ${evaluated.message}`);
  }
  return {
    identifier,
    name: identifier,
    geometry: { vertices: evaluated.value.vertices, faces: evaluated.value.faces },
    transform,
    visible: true,
  };
}

function makeModel(
  objects: readonly RenderObjectModel[],
  revision: number,
  selectedIdentifiers: readonly string[] = [],
  documentIdentifier: string | null = "document-001",
): RenderSceneModel {
  return { documentIdentifier, revision, objects, selectedIdentifiers };
}

function findMesh(
  scene: ReturnType<typeof createSceneSync>["scene"],
  identifier: string,
): Mesh<BufferGeometry, MeshLambertMaterial> {
  const mesh = scene.children.find((child) => child instanceof Mesh && child.name === identifier);
  if (!(mesh instanceof Mesh)) {
    throw new Error(`mesh "${identifier}" ausente na cena.`);
  }
  // scene-sync cria exclusivamente Mesh<BufferGeometry, MeshLambertMaterial>.
  return mesh as Mesh<BufferGeometry, MeshLambertMaterial>;
}

function trackDisposal(resource: BufferGeometry | Material): () => number {
  let disposals = 0;
  resource.addEventListener("dispose", () => {
    disposals += 1;
  });
  return () => disposals;
}

describe("scene sync (renderer derivado do núcleo)", () => {
  it("posições/normais/triângulos correspondem à geometria avaliada (evaluateCube)", () => {
    const recipe: CubeRecipe = { kind: "cube", dimensions: [2, 1, 3] };
    const evaluated = evaluateCube(recipe);
    expect(evaluated.success).toBe(true);
    if (!evaluated.success) {
      return;
    }
    const cube = evaluated.value;
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001", recipe)], 1));
    const geometry = findMesh(sync.scene, "object-001").geometry;
    expect(geometry.index).toBeNull();
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    expect(positions.count).toBe(cube.triangleIndices.length);
    expect(normals.count).toBe(cube.triangleIndices.length);
    for (let corner = 0; corner < cube.triangleIndices.length; corner += 1) {
      const vertexIndex = cube.triangleIndices[corner];
      const vertex = vertexIndex === undefined ? undefined : cube.vertices[vertexIndex];
      const face = cube.faces[Math.floor(corner / 6)];
      expect(vertex).toBeDefined();
      expect(face).toBeDefined();
      if (vertex === undefined || face === undefined) {
        continue;
      }
      expect(positions.getX(corner)).toBe(vertex[0]);
      expect(positions.getY(corner)).toBe(vertex[1]);
      expect(positions.getZ(corner)).toBe(vertex[2]);
      expect(normals.getX(corner)).toBe(face.normal[0]);
      expect(normals.getY(corner)).toBe(face.normal[1]);
      expect(normals.getZ(corner)).toBe(face.normal[2]);
    }
    sync.dispose();
  });

  it("transform do mesh corresponde ao TRS do núcleo (vértices world)", () => {
    const transform: ObjectTransform = {
      translation: [2, 3, 4],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      scale: [2, 2, 2],
    };
    const recipe: CubeRecipe = { kind: "cube", dimensions: [1, 1, 1] };
    const evaluated = evaluateCube(recipe);
    expect(evaluated.success).toBe(true);
    if (!evaluated.success) {
      return;
    }
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001", recipe, transform)], 1));
    const mesh = findMesh(sync.scene, "object-001");
    expect(mesh.position.toArray()).toEqual([2, 3, 4]);
    expect(mesh.quaternion.toArray()).toEqual([0, 0, Math.SQRT1_2, Math.SQRT1_2]);
    expect(mesh.scale.toArray()).toEqual([2, 2, 2]);
    mesh.updateMatrixWorld(true);
    for (const vertex of evaluated.value.vertices) {
      const expected = transformPoint(vertex, transform);
      expect(expected.success).toBe(true);
      if (!expected.success) {
        continue;
      }
      const world = new Vector3(...vertex).applyMatrix4(mesh.matrixWorld);
      expect(world.x).toBeCloseTo(expected.value[0], 10);
      expect(world.y).toBeCloseTo(expected.value[1], 10);
      expect(world.z).toBeCloseTo(expected.value[2], 10);
    }
    sync.dispose();
  });

  it("mesmo conteúdo (documentIdentifier+revision) não recria mesh nem geometria", () => {
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001")], 1));
    const mesh = findMesh(sync.scene, "object-001");
    const geometry = mesh.geometry;
    sync.sync(makeModel([makeObject("object-001")], 1));
    expect(findMesh(sync.scene, "object-001")).toBe(mesh);
    expect(findMesh(sync.scene, "object-001").geometry).toBe(geometry);
    sync.dispose();
  });

  it("mudança de seleção troca material sem recriar geometria", () => {
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001")], 1));
    const mesh = findMesh(sync.scene, "object-001");
    const geometry = mesh.geometry;
    const defaultMaterial = mesh.material;
    sync.sync(makeModel([makeObject("object-001")], 1, ["object-001"]));
    expect(findMesh(sync.scene, "object-001").geometry).toBe(geometry);
    expect(findMesh(sync.scene, "object-001").material).not.toBe(defaultMaterial);
    sync.sync(makeModel([makeObject("object-001")], 1, []));
    expect(findMesh(sync.scene, "object-001").material).toBe(defaultMaterial);
    sync.dispose();
  });

  it("mudança de transform (nova revision) atualiza in place, sem recriar geometria", () => {
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001")], 1));
    const geometry = findMesh(sync.scene, "object-001").geometry;
    const moved = makeObject(
      "object-001",
      { kind: "cube", dimensions: [1, 1, 1] },
      {
        translation: [5, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [1, 1, 1],
      },
    );
    sync.sync(makeModel([moved], 2));
    const mesh = findMesh(sync.scene, "object-001");
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.position.toArray()).toEqual([5, 0, 0]);
    sync.dispose();
  });

  it("mudança de receita descarta a geometria antiga e cria nova", () => {
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001")], 1));
    const oldGeometry = findMesh(sync.scene, "object-001").geometry;
    const disposals = trackDisposal(oldGeometry);
    sync.sync(makeModel([makeObject("object-001", { kind: "cube", dimensions: [2, 1, 1] })], 2));
    const newGeometry = findMesh(sync.scene, "object-001").geometry;
    expect(newGeometry).not.toBe(oldGeometry);
    expect(disposals()).toBe(1);
    sync.dispose();
  });

  it("remoção de objeto (undo create) remove mesh e descarta geometria", () => {
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001")], 1));
    const geometry = findMesh(sync.scene, "object-001").geometry;
    const disposals = trackDisposal(geometry);
    sync.sync(makeModel([], 2));
    expect(sync.scene.children.some((child) => child instanceof Mesh)).toBe(false);
    expect(disposals()).toBe(1);
    sync.dispose();
  });

  it("geometria compartilhada por receita: dispose só quando o último usuário sai", () => {
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001"), makeObject("object-002")], 1));
    const first = findMesh(sync.scene, "object-001");
    const second = findMesh(sync.scene, "object-002");
    expect(first.geometry).toBe(second.geometry);
    const disposals = trackDisposal(first.geometry);
    sync.sync(makeModel([makeObject("object-002")], 2));
    expect(disposals()).toBe(0);
    sync.sync(makeModel([], 3));
    expect(disposals()).toBe(1);
    sync.dispose();
  });

  it("open com mesma revision mas documento diferente reconstrói (chave documentIdentifier+revision)", () => {
    const sync = createSceneSync();
    sync.sync(makeModel([makeObject("object-001")], 2, [], "document-A"));
    sync.sync(
      makeModel(
        [makeObject("object-001", { kind: "cube", dimensions: [3, 3, 3] })],
        2,
        [],
        "document-B",
      ),
    );
    const geometry = findMesh(sync.scene, "object-001").geometry;
    const positions = geometry.getAttribute("position");
    expect(positions.getX(0)).toBe(-1.5);
    sync.dispose();
  });

  it("visible=false oculta o mesh sem descartar recursos", () => {
    const sync = createSceneSync();
    const hidden = { ...makeObject("object-001"), visible: false };
    sync.sync(makeModel([hidden], 1));
    expect(findMesh(sync.scene, "object-001").visible).toBe(false);
    sync.dispose();
  });

  it("geometria inválida não cria geometria fake", () => {
    const sync = createSceneSync();
    const invalid: RenderObjectModel = {
      identifier: "object-001",
      name: "invalid",
      geometry: {
        vertices: [
          [0, 0, 0],
          [1, 0, 0],
          [0, 1, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 9], normal: [0, 0, 1] }],
      },
      transform: IDENTITY,
      visible: true,
    };
    sync.sync(makeModel([invalid], 1));
    expect(sync.scene.children.some((child) => child instanceof Mesh)).toBe(false);
    sync.dispose();
  });

  it("dispose libera todas as geometrias e materiais e esvazia a cena", () => {
    const sync = createSceneSync();
    sync.sync(
      makeModel(
        [
          makeObject("object-001"),
          makeObject("object-002", { kind: "cube", dimensions: [2, 2, 2] }),
        ],
        1,
        ["object-001"],
      ),
    );
    const resources: (BufferGeometry | Material)[] = [];
    const disposals = new Map<object, number>();
    for (const child of sync.scene.children) {
      if (child instanceof Mesh) {
        for (const resource of [child.geometry, child.material] as (BufferGeometry | Material)[]) {
          if (!disposals.has(resource)) {
            disposals.set(resource, 0);
            resources.push(resource);
            resource.addEventListener("dispose", () => {
              disposals.set(resource, (disposals.get(resource) ?? 0) + 1);
            });
          }
        }
      }
    }
    sync.dispose();
    expect(sync.scene.children.length).toBe(0);
    for (const [resource, count] of disposals) {
      expect(count).toBeGreaterThanOrEqual(1);
      expect(resource).toBeDefined();
    }
  });

  it("triangula n-gon côncavo no Three.js sem inverter triângulos (ear-clipping)", () => {
    const concaveObject: RenderObjectModel = {
      identifier: "concave-001",
      name: "Concave",
      geometry: {
        vertices: [
          [0, 0, 0],
          [2, 0, 0],
          [2, 1, 0],
          [1, 1, 0],
          [1, 2, 0],
          [0, 2, 0],
        ],
        faces: [{ vertexIndices: [0, 1, 2, 3, 4, 5], normal: [0, 0, 1] }],
      },
      transform: IDENTITY,
      visible: true,
    };
    const sync = createSceneSync();
    sync.sync(makeModel([concaveObject], 1));
    const geometry = findMesh(sync.scene, "concave-001").geometry;
    const positions = geometry.getAttribute("position");
    expect(positions.count).toBe(12); // 4 triângulos * 3 vértices
    for (let i = 0; i < positions.count; i += 3) {
      const a = new Vector3(positions.getX(i), positions.getY(i), positions.getZ(i));
      const b = new Vector3(positions.getX(i + 1), positions.getY(i + 1), positions.getZ(i + 1));
      const c = new Vector3(positions.getX(i + 2), positions.getY(i + 2), positions.getZ(i + 2));
      const cross = b.clone().sub(a).cross(c.clone().sub(a));
      expect(cross.z).toBeGreaterThan(0);
    }
    sync.dispose();
  });

  it("renderiza subObjectOverlay e orienta reference-grid pelo workplane com disposal real", () => {
    const obj = makeObject("object-001");
    const sync = createSceneSync();
    sync.sync({
      documentIdentifier: "document-001",
      revision: 1,
      objects: [obj],
      selectedIdentifiers: ["object-001"],
      activeIdentifier: "object-001",
      workplane: {
        origin: [0, 2, 0],
        right: [1, 0, 0],
        normal: [0, 0, 1],
      },
      subObjectOverlay: {
        objectIdentifier: "object-001",
        selectedFacePolygons: [
          [
            [-0.5, -0.5, 0.5],
            [0.5, -0.5, 0.5],
            [0.5, 0.5, 0.5],
            [-0.5, 0.5, 0.5],
          ],
        ],
        selectedEdgeSegments: [
          [
            [-0.5, -0.5, 0.5],
            [0.5, -0.5, 0.5],
          ],
        ],
        selectedVertexPoints: [[-0.5, -0.5, 0.5]],
      },
    });
    const grid = sync.scene.getObjectByName("reference-grid");
    expect(grid?.position.toArray()).toEqual([0, 2, 0]);
    const overlay = sync.scene.getObjectByName("sub-object-overlay");
    expect(overlay?.visible).toBe(true);
    expect(overlay?.children).toHaveLength(3);
    sync.dispose();
    expect(sync.scene.children).toHaveLength(0);
  });
});
