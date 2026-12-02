# Auditoria documental e lacunas

Atualização 2026-12-02. Estado documental não é estado do runtime. A pesquisa original foi consolidada e complementada por contratos lógicos e schemas da fundação. Status: definido = especificação utilizável para próxima tarefa (não verificada); parcial = fronteira definida, detalhe/fixtures pendentes; pendente = requer pesquisa/spike ou decisão. Prioridade P0 crítico, P1 central, P2 expansão.

| Área | Situação após revisão | Pendência concreta | Prioridade / marco |
|---|---|---|---|
| Filosofia/escopo e clean code | definido | fiscalização automatizada real | P0 MIX-001 |
| Arquitetura geral | definido | guard de bundle em MIX-001; typecheck do engine sem DOM/Node e teste de imports em MIX-002; grafo completo entre domínios pendente | P0 MIX-001 |
| Stack/versões/licenças | parcial | stack e lockfile aceitos com ressalvas; licença do projeto, validação em GPU real e TS 7+ pendentes | P0 MIX-001 |
| Matemática/identidade/Document | parcial | matemática/cube (MIX-002) e document/sessão/canonicalização (MIX-003) implementados e aceitos com revisão independente; digest SHA-256 e duplicate-key parsing pendentes em MIX-007 | P0 MIX-003/007 |
| Representação half-edge | definido (decisão) | ADR-002 accepted (MIX-012): direção própria data-oriented, kernel diferido para v0.4; invariantes/fixtures físicas e suíte de operadores pendentes | P1 v0.4 |
| Dispatcher/erros/revisões | parcial | registry + validação runtime (MIX-004), pipeline/writer/dedup/commit (MIX-005) e preview/session (MIX-006) aceitos; save/open lifecycle em MIX-007 fase 2 | P0 MIX-007 fase 2 |
| Undo/Redo/eventos | parcial | writer/history/eventos/dedup (MIX-005) e preview/selection (MIX-006) aceitos; replay subset 21 steps executado; save/open + full replay em MIX-007 fase 2; topology/paint futuro | P0 MIX-007 fase 2 |
| Catálogo v0.1 | parcial | registry + 5 queries (MIX-004) + 5 mutações (MIX-005) + selection/tool/history.get (MIX-006) aceitos (16 handlers); save/open em MIX-007 fase 2 | P0 MIX-007 fase 2 |
| Preview e seleção | definido v0.1 | selection.set + tool.* preview entregues (MIX-006, aceito); gesture/picking e filtros avançados v0.2 | P1 v0.2 |
| Formato .mixer3d | parcial | codec ZIP + manifest + fixtures hostis entregues e aceitos (MIX-007 fase 1, PR #8, ADR-005 fflate); save/open comando + F-13/14 completos na fase 2; OPFS/migrations/browser adapter futuras | P0 MIX-007 fase 2 |
| MCP/CLI/permissions | definido foundation | SDK pin, real client, replay, authorization; bridge spike | P0 MIX-008/009/013 |
| Segurança | definido threat model inicial | fixtures hostis, revisão de bridge, auditoria | P0 MIX-007/009/013 |
| Viewport e rendering | parcial | pipeline GPU, geometry adapter tests, overlays/gizmo contracts | P1 MIX-010/v0.2 |
| Smart Snap/workplane/medidas | parcial | ranking thresholds, hysteresis, exact fixtures | P1 v0.2/v0.4 |
| Ferramentas por operação | parcial | schema inputs/outputs, algoritmos completos, remap e casos negativos | P1 v0.4/0.5 |
| Geometry Doctor | parcial | enum diagnóstico e regras por target, repair previews | P1 v0.4 |
| Reference Studio | parcial | schemas, calibration fixtures, image resource policy | P1 v0.3 |
| Shape-first | parcial | planar profile representation, algorithms, tests | P1 v0.5 |
| Materiais e shaders | parcial | param ranges, colorspace tests, export compatibility | P1 v0.6 |
| UV | parcial | corner mapping, xAtlas spike, island identity, UV metrics | P1 v0.6 |
| Paint | parcial | tile layout/compositing/undo, brush kernel, seam projection | P1 v0.7 |
| Import/export GLB/OBJ | parcial | target compatibility table, fixtures, validator | P1 v0.6–1.0 |
| Animação | parcial | exact clip/track schema, interpolation/bake tests | P1 v0.8 |
| Smart Rig | parcial | bind/influence remap, landmark/pose fixtures, solver spike | P1 v0.9 |
| UI/Design System | parcial | component specs, token values, wireframes, reference images | P1 v0.2–v0.7 |
| Acessibilidade | parcial | per-component gates, real screen-reader tests | P1 MIX-011+ |
| Learning Engine | parcial | lesson schemas, starter fixtures and predicate registry | P2 v1.0 |
| Performance | parcial | baseline benchmarks on real hardware, measured thresholds | P1 MIX-011+ |
| PWA/offline | parcial | service worker version/update/recovery, browser matrix | P1 v1.0 |
| Perspective match/multiview | parcial | calibration solver, residual/visibility and blending tests | P2 v1.1 |
| Procedural motions/IK | parcial | solver/motion-specific schemas and validation | P2 v1.2 |
| Spatial analytical | parcial | geometric query precision/section and thickness fixtures | P2 v1.3 |
| CraftSuite interoperability | parcial | shared schema/version matrix, licensing, roundtrip corpus | P2 v1.4 |
| Orquestração | definido | 15 task packets (MIX-001/002/003/015 accepted; MIX-004 ready/ADR-003; MIX-012 em revisão; 9 drafts); fechar/liberar após dependências e revisar evidências | P0 contínuo |
| CI/CD e aceite | definido gates | workflow mínimo escrito em MIX-001, mas não publicado (token sem escopo `workflow`) nem executado; definição no ADR-001 | P0 MIX-001/011 |
| Workforce Prumo | parcial | 54 skills docs/manifest; auxiliares upstream e auditoria scripts quando necessários | P2 sob demanda |

## Regra de prontidão documental
Antes de delegar uma funcionalidade, fechar: purpose/out-of-scope; dependencies; owner data/IDs; input/output schema; pre/post/invariants/errors; algorithms/precision; permissions; transaction/undo/preview; events/cache; UX/accessibility; test fixtures and evidence; write scope. Não especificar tudo para v1.4 antes de medir a fundação. Schema de versão posterior só vira normativo após decisão registrada. Reauditar após cada milestone; status do runtime somente em roadmap.md.

Golden fixtures e semântica de fundação agora em [10-contracts/fixtures](../10-contracts/fixtures/README.md) e [foundation-semantics](../10-contracts/foundation-semantics.md). Os resultados esperados não são evidências de runtime.
