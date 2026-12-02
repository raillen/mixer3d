# Kernel geométrico

## Dados
Half-edge: vertex (posição, outgoing), face (loop, material), half-edge (origin,twin,next,previous,face), edge (pares/boundary), face corner (UV, normal custom, cor, atributos). IDs duráveis; arrays densos e mapas ID→slot. TypedArrays em volumes maiores, Float64 para operações sensíveis quando necessário e Float32 para GPU. Permitir malhas abertas; validar topologia por operação. Nunca igualar pontos somente por posição ao importar (seams/hard edges podem duplicar vértices GPU). Triangular n-gons com projeção planar validada e Earcut; rejeitar ou diagnosticar contornos autointersectantes, não planares e holes não suportados. Mapear triângulo → face e canto. Normais por face/corner, hard edges e smoothing groups.

## Ferramentas
- Primitivas: plano, cubo, esfera, cilindro, cone, toro, cápsula; dimensões, segmentos, subdivisions.
- Objeto/componente: Move, Rotate, Scale, pivot/origin, duplicate, hierarchy, join/separate, seleção contextual e filtros.
- Topologia: Extrude, Inset, Merge, Dissolve, Delete, Fill, Bridge, Bevel, Loop Cut, Knife, triangulate, recalc normals, weld.
- Shape-first: linha, polilinha, círculo, retângulo, polígono, Bézier, workplane, Shape Builder, Push/Pull, extrude, revolve/lathe, sweep, loft. Detectar contornos abertos e regiões inválidas antes de gerar.
- Modificadores limitados e não destrutivos: Mirror, Array, Solidify, Subdivision, Bend, Twist, Taper. Aplicar explicitamente e remapear dependências. Boolean union/difference/intersection por Manifold; pré-condições de sólidos; preservar provenance/material/UV quando possível; NeedsReview caso contrário.
- Otimização: Limited Dissolve, meshoptimizer decimation, LOD, cleanup; proteger silhueta, seams, normais, material e skin; avisar sobre perdas. Sem sculpt massivo.

## Algoritmos e testes
Extrude região: identificar boundary orientada, duplicar vértices conforme estratégia, gerar laterais/caps, preservar atributos, validar, retornar remap. Inset: offsets no plano, detectar colapso/inversão; não prometer solução robusta em qualquer concavidade. Bevel: limites por adjacência, largura e segmentos; detectar autointerseção. Loop Cut: atravessar quads, parar em poles/bordas com preview. Bridge: parear loops e twist; contagem incompatível deve ser explícita. Boolean: snapshot, converter sólidos, worker, importar resultado, revisar triangulação e remap. Knife: segment/triangle intersections + splits, validação. Recompute normals e tangentes sob demanda.

## Validação
validateInvariants não corrige. RepairExternalMesh com política strict/tolerant/migration e relatório. Cleanup é comando explícito, preview/undo. Verificar valores finitos, índices válidos, loops, twin symmetry, faces degeneradas, orientações, orphan, seam/pin, UV e atributos. Non-manifold e abertas não são sempre erros; compatibilidade depende da ferramenta. Nunca esconder bugs por autocorreção. Testar cubo, plano, n-gon côncavo, buraco, componente desconectado, malha inválida, costuras, escalas extremas e Undo/Redo.

## Transformação
Mundo/local/normal/view/custom; pivot persistente é origem local; centro de transformação é sessão; cursor 3D é referência separada. Freeze frame inicial durante gesto. Pai+filho e componentes compartilhados não recebem dupla transformação. Mudar origem preserva pose corrente quando viável; animações dependentes exigem aviso. Não confundir AABB world com tamanho físico.

## Matemática e primitiva cube — implementado em MIX-002 (2026-12-02)

Kernel puro e independente de Three.js, DOM, Node ou renderer. Não há IDs nesta camada; a receita `{ kind: "cube", dimensions }` descreve geometria e os identificadores autorais pertencem ao Document (MIX-003).

| Módulo | API pública | Contrato |
|---|---|---|
| `engine/mathematics/vector3.ts` | `Vector3`, `COORDINATE_LIMIT`, `validateVector3`, `validatePositiveVector3`, `normalizeNegativeZero` | tupla `[x,y,z]` finita, magnitude ≤ 1e6; dimensão/escala estritamente > 0; `-0` normalizado em saídas |
| `engine/mathematics/quaternion.ts` | `Quaternion`, `QUATERNION_UNIT_TOLERANCE`, `quaternionNorm`, `validateQuaternion`, `rotateVectorByQuaternion` | `[x,y,z,w]`, `\|norma−1\| ≤ 1e-6`; `q` e `−q` são a mesma rotação; normalização local, fonte intacta |
| `engine/mathematics/bounds.ts` | `Bounds`, `boundsCorners` | AABB `minimum`/`maximum` com oito cantos; sem limite de entrada nos valores derivados |
| `engine/mathematics/transform.ts` | `ObjectTransform`, `validateObjectTransform`, `transformPoint`, `transformBounds` | TRS local `T × R × S`; bounds world por transformação dos oito cantos e reencapsulamento |
| `engine/mathematics/validation-result.ts` | `ValidationResult`, `ValidationDiagnostic`, `valid`, `invalid` | erros tipados `INVALID_INPUT` com `path`; validação não repara nem lança em entrada externa |
| `engine/mathematics/value-guards.ts` | `isRecord`, `isNumberTuple` | guardas de forma para dados `unknown` na fronteira |
| `engine/geometry/cube.ts` | `CubeRecipe`, `CubeEvaluation`, `CubeFace`, `CubeTopology`, `validateCubeRecipe`, `evaluateCube` | cubo centrado na origem, extremos `±dimensions/2`, 8 vértices, 12 arestas, 6 quads, 12 triângulos, normais planas outward |

Convenções verificadas por teste: handedness right-handed, rotação em radianos, winding CCW visto de fora, triangulação de cada quad como `(a,b,c)` e `(a,c,d)`, arestas derivadas dos loops (ordem lexicográfica) e quaternion normalizado apenas para avaliação. Precisão é IEEE754 double; `Float32` só na GPU. Não há arredondamento de UI no kernel.

Validação rejeita, com `code: "INVALID_INPUT"`: tuplas de tamanho errado ou com componentes não numéricas, NaN/Infinity, coordenadas e dimensões acima de 1e6, dimensão/escala ≤ 0 (incluindo `-0`), quaternion não unitário e `kind` desconhecido. Bounds derivados podem exceder 1e6 após escala; não são truncados. Entradas são somente leitura e nenhuma função muta o argumento.

Testes executados em `tests/unit/`: `mathematics.test.ts` (validação, rotação, ordem T×R×S, AABB e não mutação), `cube.test.ts` (topologia 8/12/6/12, CCW, malha fechada, índices) e `cube-fixture.test.ts` (golden fixture com tolerância `abs 1e-9 + rel 1e-9`, transformações e casos inválidos). Cobertura de runtime: `npm run check` exit 0 com 54 testes. A topologia half-edge, duplicação de vértices por corner para render e o adaptador Three.js continuam fora desta entrega.
