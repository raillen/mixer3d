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

Contrato público: [foundation-mathematics-api.md](../10-contracts/foundation-mathematics-api.md). Kernel puro, sem Three.js, DOM, Node, Svelte ou IDs autorais; erros são dados (`MathematicsResult`), não exceções.

| Módulo | API pública | Contrato |
|---|---|---|
| `engine/mathematics/vector3.ts` | `Vector3`, `COORDINATE_LIMIT`, `validateVector3` | shape `[x,y,z]` e finitude; limite 1e6 aplicado pelo campo (`translation`, `dimensions`, `scale`), não ao vetor livre |
| `engine/mathematics/quaternion.ts` | `Quaternion`, `QUATERNION_UNIT_TOLERANCE`, `validateQuaternion`, `tryRotateVector` | `[x,y,z,w]`, componentes em `[-1,1]` e `\|norma−1\| ≤ 1e-6`; rotação normaliza cópia local, valida overflow intermediário/final; `q` e `−q` equivalentes |
| `engine/mathematics/bounds.ts` | `Bounds3` | AABB `minimum`/`maximum` no frame dos pontos que o originaram |
| `engine/mathematics/transform.ts` | `ObjectTransform`, `validateObjectTransform`, `transformPoint` | TRS `T × R × S`; escala > 0 e ≤ 1e6, translação ≤ 1e6, quaternion unitário |
| `engine/mathematics/result.ts` | `MathematicsResult`, `success`, `invalid` | `INVALID_INPUT` com `fieldPath` e `message`; sem classe Result |
| `engine/geometry/cube.ts` | `CubeRecipe`, `CubeFace`, `EvaluatedCube`, `evaluateCube` | cubo centrado, `±dimensions/2`, 8 vértices, 12 arestas, 6 quads (clonados por avaliação), 12 triângulos, normais planas outward, CCW |
| `engine/geometry/world-bounds.ts` | `calculateWorldBounds` | transforma todos os vértices avaliados, valida finitude final e reencapsula; rejeita geometria vazia, malformada (cube null ou sem array de vértices), não finita ou com overflow |

Convenções verificadas por teste: right-handed, radianos, winding CCW visto de fora, triangulação `(a,b,c)` e `(a,c,d)`, arestas únicas derivadas dos loops em ordem lexicográfica e quaternion normalizado apenas para avaliação. Precisão IEEE754 double, sem arredondamento de UI; `Float32` fica para GPU. Bounds derivados finitos podem exceder 1e6 (até `Number.MAX_VALUE`) e não são truncados; resultados intermediários ou finais que sofram overflow para `±Infinity` ou `NaN` são rejeitados com `INVALID_INPUT`. `dimensions` válidas no schema ainda podem não ser representáveis: `halfDimensions` zerado por underflow é rejeitado. Resolução da divergência documental: a canonicalização de `-0` pertence a MIX-003 (serialização autoral) e não integra o núcleo matemático; `cube-mathematics.json` permanece preservado.

Gate de fronteira: `tsconfig.engine.json` compila `src/engine/**/*.ts` com `lib` ES2022 e `types: []`, provando ausência de DOM/Node. `tests/unit/engine-imports.test.ts` percorre o grafo e exige import relativo `.ts` dentro de `src/engine`, rejeitando Three, Svelte, Node, MCP, application, rendering e automation. `tests/headless/engine-smoke.ts` roda o engine real no Node >= 24 (type stripping) e `tests/unit/engine-node.test.ts` confirma `hasDocument: false`, `hasWebGl2Context: false`, topologia e bounds transformados.

Testes: 53 arquivos e 640 casos em `npm run check` na main integrada (49 MIX-002 + 3 preservados do bootstrap + 5 regressão MIX-015 + 37 MIX-003 document/sessão + 26 spike MIX-012 + 165 MIX-004 registry/validação + 60 MIX-005 writer/history + 52 MIX-007 storage fase 1 + 51 MIX-006 selection/preview + 43 MIX-007 save/open fase 2 + 52 MIX-008 CLI/replay + 50 MIX-010 browser unit + 22 MIX-009 MCP + 20 MIX-013 bridge spike + 5 MIX-011 security-regression). E2E/visual/a11y Playwright (10 specs: 6 MIX-010 + 4 manual-focus MIX-011) via `npm run test:e2e`; perf benchmark via config própria `tests/perf/`, separados do vitest. `tests/unit/mathematics.test.ts` cobre guards, ordem T×R×S, `q/-q`, tolerância de norma, não mutação, `Number.MAX_VALUE`, overflow em escala/rotação/bounds e rejeições; `cube.test.ts` cobre 8/12/6/12, CCW/outward, malha fechada, índices, isolamento de `faces`/`vertexIndices`/`normal` entre avaliações, underflow e receita externa; `cube-fixture.test.ts` consome o golden fixture com tolerância `1e-9 + 1e-9·max(|a|,|b|)` nas 4 transformações e 4 casos inválidos; `world-bounds-regression.test.ts` cobre a fronteira estrutural de `calculateWorldBounds` (cube null, sem `vertices`, `vertices` não array, arrays esparsos) e o caso positivo preservado. Half-edge, duplicação por corner, renderer e IDs continuam fora desta entrega.

## Primitivas paramétricas — v0.2 (MIX-017)

`src/engine/geometry/primitive.ts`: `PrimitiveRecipe`, `readPrimitiveRecipe` (valida sem reparar), `evaluatePrimitive` → vértices, faces em laço CCW com normal plana, arestas únicas, triângulos em leque e bounds.

| kind | Parâmetros | Restrição |
|---|---|---|
| cube | dimensions [x,y,z] | como na v0.1 |
| plane | width, depth | face única voltada para +Y |
| sphere | radius, segments 3–64, rings 2–64 | polos em ±Y |
| cylinder | radius, height, segments | tampas n-gon |
| cone | radius, height, segments | base n-gon |
| torus | radius, tubeRadius, segments, tubeSegments | tubeRadius < radius |
| capsule | radius, height, segments, rings 1–64 | height é total e > 2 × radius |

Comprimentos em (0, 1e6]. Eixo de revolução +Y, origem no centro. Testes: malha fechada e orientada, volume positivo, característica de Euler (`tests/unit/primitive.test.ts`).

## Malha editável — kernel half-edge (v0.4, MIX-018)

`src/engine/geometry/editable-mesh/`: representação de produção decidida em
[ADR-002](../11-orchestration/decisions/adr-002-half-edge-representation.md),
movida do spike MIX-012 sem depender de Three.js/DOM/Node.

| Módulo | Responsabilidade |
|---|---|
| `editable-mesh.ts` | tipos do registro (`EditableMesh`), `PolygonSoup`, `ElementRemapEntry`, resultado como dado |
| `build-editable-mesh.ts` | soup → malha: um half-edge por corner, twin/borda, laços de borda; rejeita non-manifold |
| `navigate-editable-mesh.ts` | loops de face/borda, destino de half-edge, busca por ID, `validateEditableMesh` |
| `split-face.ts` | split de face entre corners não adjacentes + remap old→many |
| `serialize-editable-mesh.ts` | wire JSON (`schemaVersion: 1`) e desserialização que valida sem reparar |
| `dense-array-access.ts` | leituras guardadas; slot ausente lança em vez de virar default |

Invariantes verificadas por `validateEditableMesh`: comprimentos de arrays
coerentes, twin simétrico e não degenerado, `next`/`previous` recíprocos, origem
do twin igual ao destino, índices dentro da faixa, faces com ≥ 3 corners, todo
half-edge pertence a uma face ou a um laço de borda fechado, IDs únicos e não
vazios, posições e UV finitos. Validação nunca repara; corrupção é erro.

Convenções: slot de array **não** é identidade (IDs opacos e estáveis vivem nos
arrays `*Ids`); borda usa `halfEdgeFace = -1`; atributos são por corner
(`cornerUv`, `cornerMaterial`), não por face/vértice; toda edição devolve um novo
registro e nunca muta o input.

Limites conhecidos e dívidas, registrados em [MIX-018](../11-orchestration/tasks/MIX-018.md):
bowtie interior (dois leques fechados compartilhando um vértice) é aceito e a
navegação por vértice não cruza leques; contenção da diagonal côncava não é
verificada no split; copy-on-edit integral no split (`shortcut:` no módulo,
trocar por patch in-place quando um operador editar malha grande repetidamente).

Testes: `tests/unit/editable-mesh.test.ts` (kernel, 15 casos) e o benchmark
`tests/unit/half-edge-spike-benchmark.test.ts`, que agora mede o kernel de
produção. `tests/unit/half-edge-spike.test.ts` cobre apenas a biblioteca
descartada e os defeitos que motivaram a implementação própria.

## Malha no documento e renderer — v0.4 (MIX-019)

`src/engine/geometry/mesh-evaluation.ts` centraliza a saída comum
`EvaluatedGeometry`: vértices, faces com normal Newell, arestas únicas,
triângulos em leque, bounds e contagens. `evaluatePrimitive` (primitivas) e
`evaluateEditableMesh` (malha half-edge) convergem nessa forma;
`evaluateDocumentGeometry` é o único ponto que escolhe pelo `kind` da geometria
autoral.

| Módulo | Responsabilidade |
|---|---|
| `editable-mesh/evaluate-editable-mesh.ts` | laços de face → `assembleGeometry`; rejeita face com < 3 corners |
| `editable-mesh/serialize-editable-mesh.ts` | `EditableMeshWire` (arrays simples), `toEditableMeshWire`, `readEditableMeshWire` |
| `document/evaluate-document-geometry.ts` | primitiva ou malha → `EvaluatedGeometry`; revalida o wire na leitura |

O Document guarda o wire (JSON-safe e congelável), não TypedArrays; a avaliação
reconstrói `Float64Array`/`Int32Array` e roda `validateEditableMesh` antes de
usar. O renderer (`RenderGeometryModel` + `scene-sync`) consome o DTO avaliado e
não conhece receitas nem a origem da geometria. `object.convertToEditableMesh`
converte a primitiva no mesmo `geometryIdentifier` com um Undo.

Limites até MIX-019 resolvidos em MIX-020: a triangulação em leque foi
substituída por ear-clipping planar em `triangulate-polygon.ts`. Patch
incremental in-place para grandes volumes continua como evolução futura. Evidência
base em `tests/unit/editable-mesh-document.test.ts` e no bloco v0.4 de
`tests/integration/viewport-commands.test.ts`; decisão em
[ADR-009](../11-orchestration/decisions/adr-009-editable-mesh-document.md).

## Triangulação planar e operadores topológicos — v0.4 (MIX-020)

| Módulo | Responsabilidade |
|---|---|
| `triangulate-polygon.ts` | `triangulatePolygonFace`, `projectLoopTo2d`, `has2dSelfIntersection`, `maxLoopPlanarityDeviation`: projeção ortonormal à normal Newell, ear-clipping determinístico (mantendo `[0,1,2, 0,2,3]` em quad convexo) e rejeição explícita de área nula ou contorno autointersectante |
| `editable-mesh/assemble-editable-mesh.ts` | `extractPreservedSoup` + `assembleEditableMeshWithIdentifiers`: preserva `vertexIds`, `faceIds`, `cornerUv` e `cornerMaterial` existentes, calcula `created*`/`deleted*` e valida invariantes via `validateEditableMesh` |
| `editable-mesh/extrude-faces.ts` | `extrudeEditableMeshFaces`: extrusão de regiões contíguas com normal média ponderada ou vetor explícito, cap + paredes laterais, bloqueio de seleção bowtie (`NON_MANIFOLD_VERTEX`) e `ElementRemap` |
| `editable-mesh/inset-faces.ts` | `insetEditableMeshFaces`: modos `individual` e `region` em offset planar, detecção de inversão/colapso (rejeição sem mutação) e `ElementRemap` |
| `editable-mesh/merge-vertices.ts` | `mergeEditableMeshVertices`: modos `center`, `first`, `last` e `byDistance` com tolerância finita > 0; remoção de faces `< 3` cantos bloqueada sem `removeDegenerateFaces: true` |
| `editable-mesh/delete-elements.ts` | `deleteEditableMeshElements`: exclusão em domínio `face`, `edge` ou `vertex` com cascata para elementos órfãos/incidentes sem reutilizar IDs deletados |
| `editable-mesh/diagnose-editable-mesh.ts` | `diagnoseEditableMesh` (Geometry Doctor): invariantes estruturais, faces não planares, contornos autointersectantes, vértices sobrepostos e loops de borda aberta (`info`), com `remediationCommandIdentifier` quando aplicável |

`mesh-evaluation.ts` (`assembleGeometry`), `editable-mesh/evaluate-editable-mesh.ts` e `rendering/scene-sync.ts` compartilham `triangulatePolygonFace`, eliminando inversão de triângulos em n-gons côncavos no kernel e na GPU.

Testes MIX-020: `tests/unit/triangulate-polygon.test.ts` (7 casos), `tests/unit/editable-mesh-operators.test.ts` (10 casos), `tests/unit/render-scene-sync.test.ts` (13 casos incl. n-gon côncavo L), `tests/integration/mesh-operators.test.ts` (2 cenários full dispatcher/controller/v2/undo) e `tests/integration/mesh-parity.test.ts` (paridade 3 drivers).

## Bevel, Loop Cut, Bridge e Snap espacial — v0.4 (MIX-021)

| Módulo | Responsabilidade |
|---|---|
| `editable-mesh/bevel-edges.ts` | `bevelEditableMeshEdges`: chanfro em arestas manifold com `width > 0` finito e `segments` em `1..4`, rejeitando largura excessiva sem clamping silencioso, mantendo faces estritamente planares e atualizando cantos de valência ≥ 3 + `ElementRemap` |
| `editable-mesh/loop-cut.ts` | `loopCutEditableMesh`: corte em anel de quads contínuos a partir de `edgeIdentifier` e `ratio ∈ (0, 1)`, com parada explícita e `stopReason` (`closedLoop`, `boundary`, `nonQuadOrPole`) sem gerar T-junctions |
| `editable-mesh/bridge-loops.ts` | `bridgeEditableMeshLoops`: conecta dois laços fechados de borda aberta disjuntos de mesmo comprimento com alinhamento por menor distância + `twist` inteiro e winding consistente para zerar `boundaryLoopCount` |
| `spatial-snap.ts` | `findSnapCandidate`, `presetWorkplaneFrame`, `createCustomWorkplaneFrame`: resolução determinística de snap (`vertex`, `midpoint`, `edge`, `faceCenter`, `grid`) e frames ortonormais right-handed de plano de trabalho (`worldXZ`, `worldXY`, `worldYZ`, `custom`) |

Testes MIX-021: `tests/unit/editable-mesh-advanced-operators.test.ts` (8 casos), `tests/unit/spatial-snap.test.ts` (2 casos), `tests/unit/editor-controller.test.ts` (+4 casos), `tests/integration/mesh-operators.test.ts` (gate v0.4 completo incl. arco Bridge e `.mixer3d` v2) e `tests/integration/mesh-parity.test.ts` (paridade 3 drivers para todos os comandos/queries MIX-021).

