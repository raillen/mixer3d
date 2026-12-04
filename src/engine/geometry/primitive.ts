import type { Bounds3 } from "../mathematics/bounds.ts";
import { invalid, success, type MathematicsResult } from "../mathematics/result.ts";
import { isRecord } from "../mathematics/value-guards.ts";
import { COORDINATE_LIMIT, type Vector3 } from "../mathematics/vector3.ts";
import { evaluateCube, type CubeRecipe } from "./cube.ts";

/**
 * Primitivas paramétricas (v0.2, ADR-008). Saída em laços de faces CCW outward
 * (quads/n-gons), não triângulos: é a entrada da malha editável da v0.4. Eixo
 * de revolução +Y, origem no centro.
 */

export type PrimitiveRecipe =
  | CubeRecipe
  | { readonly kind: "plane"; readonly width: number; readonly depth: number }
  | {
      readonly kind: "sphere";
      readonly radius: number;
      readonly segments: number;
      readonly rings: number;
    }
  | {
      readonly kind: "cylinder";
      readonly radius: number;
      readonly height: number;
      readonly segments: number;
    }
  | {
      readonly kind: "cone";
      readonly radius: number;
      readonly height: number;
      readonly segments: number;
    }
  | {
      readonly kind: "torus";
      readonly radius: number;
      readonly tubeRadius: number;
      readonly segments: number;
      readonly tubeSegments: number;
    }
  | {
      readonly kind: "capsule";
      readonly radius: number;
      readonly height: number;
      readonly segments: number;
      readonly rings: number;
    };

export type PrimitiveKind = PrimitiveRecipe["kind"];

export interface EvaluatedFace {
  readonly vertexIndices: readonly number[];
  readonly normal: Vector3;
}

export interface EvaluatedGeometry {
  readonly vertices: readonly Vector3[];
  readonly faces: readonly EvaluatedFace[];
  readonly edges: readonly (readonly [number, number])[];
  readonly triangleIndices: readonly number[];
  readonly topology: {
    readonly vertexCount: number;
    readonly edgeCount: number;
    readonly faceCount: number;
    readonly triangleCount: number;
  };
  readonly localBounds: Bounds3;
}

/** Campo numérico de receita; inteiros têm mínimo próprio e teto SEGMENT_LIMIT. */
export type PrimitiveField =
  | { readonly name: string; readonly type: "length"; readonly default: number }
  | {
      readonly name: string;
      readonly type: "integer";
      readonly minimum: number;
      readonly default: number;
    };

export const SEGMENT_LIMIT = 64;

const length = (name: string, value: number): PrimitiveField => ({
  name,
  type: "length",
  default: value,
});
const integer = (name: string, minimum: number, value: number): PrimitiveField => ({
  name,
  type: "integer",
  minimum,
  default: value,
});

/** Tabela única de parâmetros (exceto cube, que mantém `dimensions`). */
export const PRIMITIVE_FIELDS: Readonly<
  Record<Exclude<PrimitiveKind, "cube">, readonly PrimitiveField[]>
> = {
  plane: [length("width", 1), length("depth", 1)],
  sphere: [length("radius", 0.5), integer("segments", 3, 16), integer("rings", 2, 8)],
  cylinder: [length("radius", 0.5), length("height", 1), integer("segments", 3, 16)],
  cone: [length("radius", 0.5), length("height", 1), integer("segments", 3, 16)],
  torus: [
    length("radius", 0.5),
    length("tubeRadius", 0.15),
    integer("segments", 3, 24),
    integer("tubeSegments", 3, 12),
  ],
  capsule: [
    length("radius", 0.25),
    length("height", 1),
    integer("segments", 3, 16),
    integer("rings", 1, 4),
  ],
};

export const PRIMITIVE_KINDS: readonly PrimitiveKind[] = [
  "cube",
  "plane",
  "sphere",
  "cylinder",
  "cone",
  "torus",
  "capsule",
];

export function isPrimitiveKind(value: unknown): value is PrimitiveKind {
  return (PRIMITIVE_KINDS as readonly unknown[]).includes(value);
}

/**
 * Valida e copia uma receita não confiável: sem propriedades extras, sem reparo.
 * Reconstrói o record para o resultado ser dono dos dados.
 */
export function readPrimitiveRecipe(value: unknown): MathematicsResult<PrimitiveRecipe> {
  if (!isRecord(value)) {
    return invalid("recipe", "recipe deve ser um objeto.");
  }
  const kind = value.kind;
  if (!isPrimitiveKind(kind)) {
    return invalid("recipe.kind", `recipe.kind deve ser um de: ${PRIMITIVE_KINDS.join(", ")}.`);
  }
  const allowed =
    kind === "cube" ? ["dimensions"] : PRIMITIVE_FIELDS[kind].map((field) => field.name);
  const unexpected = Object.keys(value).find((key) => key !== "kind" && !allowed.includes(key));
  if (unexpected !== undefined) {
    return invalid(`recipe.${unexpected}`, `propriedade desconhecida "${unexpected}".`);
  }
  if (kind === "cube") {
    // evaluateCube é a validação canônica do cubo.
    const cube = evaluateCube(value as unknown as CubeRecipe);
    if (!cube.success) {
      return cube;
    }
    const [width, height, depth] = (value as unknown as CubeRecipe).dimensions;
    return success({ kind, dimensions: [width, height, depth] });
  }
  const recipe: Record<string, unknown> = { kind };
  for (const field of PRIMITIVE_FIELDS[kind]) {
    const candidate = value[field.name];
    if (!isValidField(field, candidate)) {
      return invalid(`recipe.${field.name}`, describeField(field));
    }
    recipe[field.name] = candidate;
  }
  const parsed = recipe as unknown as PrimitiveRecipe;
  if (parsed.kind === "torus" && parsed.tubeRadius >= parsed.radius) {
    return invalid("recipe.tubeRadius", "tubeRadius deve ser menor que radius.");
  }
  if (parsed.kind === "capsule" && parsed.height <= 2 * parsed.radius) {
    return invalid("recipe.height", "height (total) deve ser maior que 2 × radius.");
  }
  return success(parsed);
}

function isValidField(field: PrimitiveField, value: unknown): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return false;
  }
  return field.type === "length"
    ? value > 0 && value <= COORDINATE_LIMIT
    : Number.isInteger(value) && value >= field.minimum && value <= SEGMENT_LIMIT;
}

function describeField(field: PrimitiveField): string {
  return field.type === "length"
    ? `${field.name} deve ser número em (0, ${COORDINATE_LIMIT}].`
    : `${field.name} deve ser inteiro entre ${field.minimum} e ${SEGMENT_LIMIT}.`;
}

export function evaluatePrimitive(input: PrimitiveRecipe): MathematicsResult<EvaluatedGeometry> {
  const parsed = readPrimitiveRecipe(input);
  if (!parsed.success) {
    return parsed;
  }
  const recipe = parsed.value;
  if (recipe.kind === "cube") {
    return evaluateCube(recipe);
  }
  const mesh = buildPrimitiveMesh(recipe);
  return assembleGeometry(mesh.vertices, mesh.loops);
}

interface MeshLoops {
  readonly vertices: readonly Vector3[];
  readonly loops: readonly (readonly number[])[];
}

/** Ponto de perfil [raio, altura]; raio 0 é um polo (um único vértice). */
type ProfilePoint = readonly [number, number];

function buildPrimitiveMesh(recipe: Exclude<PrimitiveRecipe, CubeRecipe>): MeshLoops {
  switch (recipe.kind) {
    case "plane": {
      const x = recipe.width / 2;
      const z = recipe.depth / 2;
      return {
        vertices: [
          [-x, 0, z],
          [x, 0, z],
          [x, 0, -z],
          [-x, 0, -z],
        ],
        loops: [[0, 1, 2, 3]],
      };
    }
    case "sphere": {
      const profile: ProfilePoint[] = [[0, -recipe.radius]];
      for (let ring = 1; ring < recipe.rings; ring += 1) {
        const angle = -Math.PI / 2 + (Math.PI * ring) / recipe.rings;
        profile.push([recipe.radius * Math.cos(angle), recipe.radius * Math.sin(angle)]);
      }
      profile.push([0, recipe.radius]);
      return revolve(profile, recipe.segments, false);
    }
    case "cylinder": {
      const y = recipe.height / 2;
      return revolve(
        [
          [recipe.radius, -y],
          [recipe.radius, y],
        ],
        recipe.segments,
        false,
      );
    }
    case "cone": {
      const y = recipe.height / 2;
      return revolve(
        [
          [recipe.radius, -y],
          [0, y],
        ],
        recipe.segments,
        false,
      );
    }
    case "torus": {
      const profile: ProfilePoint[] = [];
      for (let step = 0; step < recipe.tubeSegments; step += 1) {
        const angle = (2 * Math.PI * step) / recipe.tubeSegments;
        profile.push([
          recipe.radius + recipe.tubeRadius * Math.cos(angle),
          recipe.tubeRadius * Math.sin(angle),
        ]);
      }
      return revolve(profile, recipe.segments, true);
    }
    case "capsule": {
      const center = recipe.height / 2 - recipe.radius;
      const lower: ProfilePoint[] = [[0, -recipe.height / 2]];
      const upper: ProfilePoint[] = [];
      for (let ring = 1; ring <= recipe.rings; ring += 1) {
        const angle = (Math.PI / 2) * (ring / recipe.rings);
        lower.push([recipe.radius * Math.sin(angle), -center - recipe.radius * Math.cos(angle)]);
      }
      for (let ring = 0; ring < recipe.rings; ring += 1) {
        const angle = (Math.PI / 2) * (ring / recipe.rings);
        upper.push([recipe.radius * Math.cos(angle), center + recipe.radius * Math.sin(angle)]);
      }
      return revolve([...lower, ...upper, [0, recipe.height / 2]], recipe.segments, false);
    }
  }
}

/**
 * Revolve um perfil (de baixo para cima no lado externo) em torno de +Y. Perfil
 * aberto cujas pontas não são polos recebe tampa n-gon; fechado (toro) não.
 */
function revolve(
  profile: readonly ProfilePoint[],
  segments: number,
  closedProfile: boolean,
): MeshLoops {
  const vertices: Vector3[] = [];
  const rings = profile.map(([radius, height]) => {
    if (radius === 0) {
      return [vertices.push([0, height, 0]) - 1];
    }
    return Array.from({ length: segments }, (_, step) => {
      const angle = (2 * Math.PI * step) / segments;
      // z negativo: mantém o winding CCW visto de fora.
      return vertices.push([radius * Math.cos(angle), height, -radius * Math.sin(angle)]) - 1;
    });
  });
  const loops: number[][] = [];
  const bands = closedProfile ? rings.length : rings.length - 1;
  for (let band = 0; band < bands; band += 1) {
    const lower = rings[band] ?? [];
    const upper = rings[(band + 1) % rings.length] ?? [];
    for (let step = 0; step < segments; step += 1) {
      const next = (step + 1) % segments;
      const corners = [
        lower[step % lower.length],
        lower[next % lower.length],
        upper[next % upper.length],
        upper[step % upper.length],
      ].filter((index): index is number => index !== undefined);
      // Polo repete o índice: o quad degenera em triângulo.
      loops.push(corners.filter((index, position) => corners.indexOf(index) === position));
    }
  }
  if (!closedProfile) {
    const bottom = rings[0] ?? [];
    const top = rings[rings.length - 1] ?? [];
    if (bottom.length > 1) {
      loops.push([...bottom].reverse());
    }
    if (top.length > 1) {
      loops.push([...top]);
    }
  }
  return { vertices, loops };
}

/** Deriva normais (Newell), arestas únicas, triângulos em leque e bounds. */
function assembleGeometry(
  vertices: readonly Vector3[],
  loops: readonly (readonly number[])[],
): MathematicsResult<EvaluatedGeometry> {
  const faces: EvaluatedFace[] = [];
  const edges = new Map<string, readonly [number, number]>();
  const triangleIndices: number[] = [];
  for (const loop of loops) {
    const normal = newellNormal(vertices, loop);
    if (normal === null) {
      return invalid("recipe", "parâmetros produzem face degenerada (precisão insuficiente).");
    }
    faces.push({ vertexIndices: loop, normal });
    loop.forEach((from, position) => {
      const to = loop[(position + 1) % loop.length] ?? from;
      const edge: readonly [number, number] = from < to ? [from, to] : [to, from];
      edges.set(`${edge[0]}:${edge[1]}`, edge);
    });
    const [first = 0] = loop;
    for (let corner = 2; corner < loop.length; corner += 1) {
      triangleIndices.push(first, loop[corner - 1] ?? first, loop[corner] ?? first);
    }
  }
  return success({
    vertices,
    faces,
    edges: [...edges.values()].sort((left, right) => left[0] - right[0] || left[1] - right[1]),
    triangleIndices,
    localBounds: boundsOf(vertices),
    topology: {
      vertexCount: vertices.length,
      edgeCount: edges.size,
      faceCount: faces.length,
      triangleCount: triangleIndices.length / 3,
    },
  });
}

function newellNormal(vertices: readonly Vector3[], loop: readonly number[]): Vector3 | null {
  let x = 0;
  let y = 0;
  let z = 0;
  loop.forEach((index, position) => {
    const current = vertices[index] ?? [0, 0, 0];
    const next = vertices[loop[(position + 1) % loop.length] ?? index] ?? current;
    x += (current[1] - next[1]) * (current[2] + next[2]);
    y += (current[2] - next[2]) * (current[0] + next[0]);
    z += (current[0] - next[0]) * (current[1] + next[1]);
  });
  const magnitude = Math.hypot(x, y, z);
  return magnitude > 0 && Number.isFinite(magnitude)
    ? [x / magnitude, y / magnitude, z / magnitude]
    : null;
}

function boundsOf(vertices: readonly Vector3[]): Bounds3 {
  const minimum: [number, number, number] = [Infinity, Infinity, Infinity];
  const maximum: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const vertex of vertices) {
    for (const axis of [0, 1, 2] as const) {
      minimum[axis] = Math.min(minimum[axis], vertex[axis]);
      maximum[axis] = Math.max(maximum[axis], vertex[axis]);
    }
  }
  return { minimum, maximum };
}
