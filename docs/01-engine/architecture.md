# Arquitetura e stack

Para implementação, consultar [contratos detalhados de fronteiras](../10-contracts/module-boundaries.md) e [documento e matemática](../10-contracts/document-and-mathematics.md). Este capítulo apresenta a visão geral.

Motor híbrido próprio, não engine de jogos. Three.js é renderer e adaptador de animação, não kernel editável. Bibliotecas resolvem algoritmos especializados; contratos canônicos próprios evitam lock-in.

```mermaid
flowchart TD
 UI[Svelte UI] --> D[Dispatcher]
 CLI[CLI] --> D
 MCP[MCP local] --> D
 TEST[Test harness] --> D
 D --> E[Application single writer]
 E --> DOC[Document canonical]
 E --> S[Editor Session]
 E --> G[Geometry / UV / Paint / Rig]
 G --> W[Workers / WASM adapters]
 DOC --> R[Render adapter / Three.js]
 S --> R
 E --> F[Feedback / Diagnostics / Learning]
 F --> UI
 DOC --> P[Storage adapters]
```

## Stack proposta
TypeScript strict, Svelte 5 + Vite (sem SvelteKit obrigatório), Tailwind e Lucide; Three.js com versão fixa, validação em GPU real ainda pendente; WebGL 2 inicial, WebGPU opcional após testes. gl-matrix (matemática independente); Earcut (triangulação); polygon-clipping (perfis 2D); Manifold WASM (booleanas sólidas); three-mesh-bvh (raycasting); xAtlas WASM (UV); meshoptimizer (otimização); Canvas/GLSL; fflate (ZIP); IndexedDB/OPFS/File System Access; Service Worker; Vitest, fast-check, Playwright, axe-core. Bits UI/Floating UI, Fuse.js/MiniSearch, OpenCV.js somente quando necessidade comprovada. Node.js para CLI/MCP local opcional. Não exigir compilar Rust/C++; usar WASM pré-compilado e medir gargalos.

### Bootstrap implementado — MIX-001 (2026-12-02)

O scaffold real está registrado em [ADR-001](../11-orchestration/decisions/adr-001-technical-foundation.md). Versões fixadas: Node.js `>=24` (testado em 24.23.0 e 26.13.0), npm 11.20.0, TypeScript 6.0.3, Svelte 5.59.2, Vite 8.4.1, Three.js 0.187.0, Vitest 5.1.2, ESLint 10.16.0 e Prettier 3.10.1. Somente `svelte` e `three` são dependências de aplicação; o restante é toolchain de build/teste. O `package-lock.json` é a fonte de reprodutibilidade; `npm ci` foi executado com sucesso.

As entradas são separadas: `src/entries/browser.ts` monta a UI Svelte e `src/entries/node.ts` roda headless, sem DOM/WebGL. O smoke Three.js cria um `WebGLRenderer`, desenha um cubo estático e descarta os recursos; não é o viewport do editor. Um plugin de build falha se o grafo do browser importar builtins Node, `@modelcontextprotocol/*` ou `src/entries/node.ts`.

Ainda **não instalados**: SvelteKit, Tailwind, Lucide, gl-matrix, Earcut, polygon-clipping, Manifold, three-mesh-bvh, xAtlas, meshoptimizer, fflate, workers, IndexedDB/OPFS, Playwright, axe-core, fast-check e SDK MCP. O SDK MCP será avaliado em MIX-009; a representação half-edge continua spike em MIX-012/v0.4. Nenhuma meta de performance foi medida. Os gates de browser foram executados em Chrome headless com SwiftShader, não em GPU real, e o CI ainda não rodou em runner.

MIX-002 acrescentou `src/engine/mathematics` (tipos, guards, TRS e `MathematicsResult`) e `src/engine/geometry` (`evaluateCube` e `calculateWorldBounds`) sem novas dependências, ainda sem renderer, IDs ou Document. O engine é compilado por `tsconfig.engine.json` sem DOM/Node e tem teste de fronteira de imports e smoke headless. Detalhes, tolerâncias e evidências estão em [geometry.md](geometry.md).

## Módulos
src/engine/{mathematics,geometry,topology,operations,procedural,materials,textures,uv,skeleton,animation,document,validation}; src/application/{commands,queries,transactions,history,events,jobs}; src/editor/{tools,selection,sessions}; src/experience/{references,feedback,spatial,diagnostics,learning,accessibility}; src/rendering/{three,viewport,overlays,shaders}; src/infrastructure/{storage,workers,interchange}; src/interface/{components,workspaces,panels,stores}; src/automation/{protocol,cli,mcp,bridge}; tests/{unit,contracts,fixtures,e2e,visual,accessibility,performance}. Proposta de organização, não criar diretórios vazios por obrigação. Começar único pacote TS com fronteiras testáveis, extrair bibliotecas quando usadas.

## Ownership
Document: SceneObject, GeometrySource, EditableMesh, Material, TextureResource, PaintDocument, ReferenceSet/View, Skeleton, Clip, annotations, modifiers, IDs estáveis. EditorSession: seleção ordenada, ativo, câmera, workplane, pivot temporário, ferramenta, preview e timeline playhead. Preferences: temas, keymap, ajuda, layout e qualidade. Infra: jobs, handles, cache, permissões. Renderer: recursos GPU descartáveis.

Objeto procedural guarda receita/seed e parâmetros; EditableGeometry guarda polígonos e atributos; RenderGeometry é triangulada derivada com mapa face/corner/vertex. Converter procedural para editável explicitamente; não regenerar por cima de edições. Instâncias e recursos compartilhados distintos; edição de recurso compartilhado exige escopo claro.

## Invariantes
Single writer na Application; queries sem mutação; commands validados; worker retorna snapshot versionado; renderer nunca escreve Document. DTOs tipados para interface, não observabilidade reativa de todos os vértices. ID estável distinto de índice de armazenamento; revisões por posição/topologia/UV/material/texture/rig/transform. Separar geometry kernel, command dispatcher, texture, animation, document e tool controller. Experience consome consultas e eventos; pode emitir comandos, não alterar diretamente dados.

## Estratégia de escolha topológica
Prototype comparar half-edge própria e three-mesh-halfedge (MIT declarada, conferir): n-gons, borders, vertex/edge IDs, atributos por corner, edição, remap, custo, cancelamento, serialização e independência Three. mda.js, Geometry Processing JS, OpenMesh, Geometry Central e BMesh como estudo; MeshLib (licenciamento/tamanho), OpenCascade.js (CAD) e Polygonjs (node-oriented) não são base inicial. Manifold não é estrutura principal: sólidos triangulados fechados não substituem malha de autoria aberta/poligonal. Decisão registrada em [ADR-002](../11-orchestration/decisions/adr-002-half-edge-representation.md) (accepted, MIX-012): direção própria data-oriented como base do futuro kernel EditableMesh; `three-mesh-halfedge` rejeitada como dependência de produção (defeitos de correção, identidade e poluição global reproduzidos em runtime); compromisso formal do kernel e suíte de operadores diferidos para v0.4. Spike em `experiments/half-edge/`, sem código de produção.

## Integração futura
Adaptadores para PolyCraft, PropCraft, Flora Gen, CharsCraft. Extrair geometry/materials/shaders/animation/viewport/interchange/schema/design-system compartilhados só após duplicação real. Exportar para Godot, Unity, Unreal, Petunia Engine; testar cada destino.
