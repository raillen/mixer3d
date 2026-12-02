# Auditoria documental e lacunas

Atualização 2026-12-02. Estado documental não é estado do runtime. A pesquisa original foi consolidada e complementada por contratos lógicos e schemas da fundação. Status: definido = especificação utilizável para próxima tarefa (não verificada); parcial = fronteira definida, detalhe/fixtures pendentes; pendente = requer pesquisa/spike ou decisão. Prioridade P0 crítico, P1 central, P2 expansão.

| Área | Situação após revisão | Pendência concreta | Prioridade / marco |
|---|---|---|---|
| Filosofia/escopo e clean code | definido | fiscalização automatizada real | P0 MIX-001 |
| Arquitetura geral | definido | guard de bundle em MIX-001; typecheck do engine sem DOM/Node e teste de imports em MIX-002; grafo completo entre domínios pendente | P0 MIX-001 |
| Stack/versões/licenças | parcial | stack e lockfile aceitos com ressalvas; licença do projeto, validação em GPU real e TS 7+ pendentes | P0 MIX-001 |
| Matemática/identidade/Document | parcial | matemática/cube (MIX-002) e document/sessão/canonicalização (MIX-003) implementados e aceitos com revisão independente; digest SHA-256 e duplicate-key parsing pendentes em MIX-007 | P0 MIX-003/007 |
| Representação half-edge | definido (decisão) | ADR-002 accepted (MIX-012): direção própria data-oriented, kernel diferido para v0.4; invariantes/fixtures físicas e suíte de operadores pendentes | P1 v0.4 |
| Dispatcher/erros/revisões | definido v0.1 | registry + validação runtime + pipeline/writer/dedup/commit + preview/session + save/open lifecycle aceitos (MIX-004–007); full 23-step replay sem overrides | P0 contínuo |
| Undo/Redo/eventos | definido v0.1 | writer/history/eventos/dedup + preview/selection + save/open aceitos; full 23-step replay executado; topology/paint futuro | P1 v0.4+ |
| Catálogo v0.1 | definido (18 descriptors) | 18 handlers reais (6 queries + 12 commands) aceitos via MIX-004–007; discovery available-only | P0 contínuo |
| Preview e seleção | definido v0.1 | selection.set + tool.* preview entregues (MIX-006, aceito); gesture/picking e filtros avançados v0.2 | P1 v0.2 |
| Formato .mixer3d | definido subset v1 | codec ZIP + manifest + fixtures hostis + save/open comandos aceitos (MIX-007 fases 1+2, ADR-005 fflate); OPFS recovery/migrations/browser file adapter em MIX-010+ | P1 MIX-010+ |
| MCP/CLI/permissions | completo (v0.1) | CLI + replay (MIX-008) + MCP stdio server + real client parity F-16/F-17 completo (MIX-009, ADR-006) aceitos; bridge live spike MIX-013 (F-21); host config produção follow-up | P1 MIX-013 |
| Segurança | definido threat model inicial | fixtures hostis, revisão de bridge, auditoria | P0 MIX-007/009/013 |
| Viewport e rendering | parcial | renderer adapter Three derivado do core + scene cache + render-on-demand + disposal entregues (MIX-010, aceito); overlays/gizmos/navegação interativa/picking v0.2 | P1 v0.2 |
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
| UI/Design System | parcial | shell mínimo real (outliner/transform/diagnostics/dialog) entregue (MIX-010); design system completo, tokens, wireframes, reference images v0.2–v0.7 | P1 v0.2–v0.7 |
| Acessibilidade | parcial | axe 0 violations + manual Playwright (MIX-010 F-19) + manual-focus/keyboard authoring (MIX-011) aceitos; screen-reader real (NVDA/Orca), WCAG conformance, headed-browser modal wrap human-needed | P1 v0.2+ |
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
