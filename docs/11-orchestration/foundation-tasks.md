# DAG de implementação v0.1

Estado: MIX-001 aceito com ressalvas; MIX-002 **accepted** (PR #2); MIX-003 **accepted** (PR #3); MIX-015 **accepted** (PR #4); MIX-012 **accepted** (PR #5, ADR-002); MIX-004 **accepted** (PR #6, ADR-003); MIX-005 **accepted** (PR #7, ADR-004); MIX-006 **accepted** (PR #9); MIX-007 **accepted** (fases 1+2, PRs #8/#10, ADR-005); MIX-008 **accepted** (PR #11); MIX-010 **accepted** (PR #12, [revisão](reviews/MIX-010.md)); MIX-009 **accepted** (PR #14, ADR-006, [revisão](reviews/MIX-009.md)); MIX-016 **accepted** (PR #13). **Funcionalidade core v0.1 completa (F-01..F-19 + F-22 aceitos).** Restam MIX-011 (integração/a11y/security/perf), MIX-013 (bridge spike), MIX-014 (gate de aceite v0.1 com Release Verifier). A tabela define dependências e resultados; roadmap.md é autoridade de status de milestone. Tasks restantes possuem draft antecipado, fechado/liberado somente após evidências das dependências; não enviar esta tabela inteira como pedido para um modelo pequeno implementar tudo.

| ID | Dependências | Entrega | Write scope proposto | Gate essencial |
|---|---|---|---|---|
| MIX-001 | nenhuma | Spike stack + scaffold mínimo, lockfile, ADR e gates | package/config, entries mínimos, tests, docs | clean install, typecheck, lint, test, build; browser sem Node |
| MIX-002 | 001 | Matemática, IDs, transforms, convenções e cube fixture | engine/mathematics, geometry, tests | finite, unit quaternion, bounds, topology 8/12/6/12 |
| MIX-003 | 002 | Document/Session, resource invariants e read models | engine/document, validation, tests | valid/invalid reference, immutable ownership, digest canonical |
| MIX-004 | 003 | Registry + envelope + runtime schemas + queries | application/commands, queries, tests | discovery, duplicate ID, structural/semantic validation |
| MIX-005 | 004 | Writer, patches, history, revisions e ChangeSet | application/transactions, history, events | create/transform/undo/redo, no-op, rollback, stale |
| MIX-006 | 005 | Primitive commands, selection, transform preview sessions | application handlers, editor session, fixtures | preview/cancel, token, locks, parity headless |
| MIX-007 | 005 | Native format codec, limits, storage ports | infrastructure/storage, format tests | ZIP roundtrip, digest, reject hostile, save/open staged |
| MIX-008 | 006,007 | CLI replay + fixture runner | automation/cli, tests/integration | deterministic fixture, stdout/stderr, exit codes |
| MIX-009 | 008 | MCP stdio + grants + discovery | automation/mcp, protocol tests | real SDK client, schema discovery, denied, stale, parity |
| MIX-010 | 006,007 | Minimal browser shell and renderer adapter | entries/browser, interface, rendering, browser storage | cube visible, numerical transform, undo/save/open via dispatcher |
| MIX-011 | 009,010 | E2E/a11y/security/perf smoke, integration | tests, CI, docs | keyboard, fallback, no browser Node, real MCP, fixture evidence |
| MIX-012 | 002 | Half-edge comparison spike only | isolated experiments/tests/docs ADR | compare n-gon/border/remap/license/perf, no kernel commitment |
| MIX-013 | 009,010 | Live bridge compatibility/security spike only | experiment/ADR/tests | loopback pairing, origin, revoke; no unsafe workaround |
| MIX-014 | 011,012,013 | Orchestrator acceptance + release readiness | docs, roadmap, changelog | all required gates reviewed, unresolved risks explicit |

Dependencies permit parallel MIX-007 and MIX-006 after MIX-005 if disjoint, MIX-012 after 002 (no write to production kernel), MIX-009 and MIX-010 after shared prerequisites with isolated write scopes. MIX-013 is a research gate, not requirement to ship live bridge; negative result can be accepted with fallback plan. MIX-012 records choice or reasons to defer until v0.4. CI and dependency installation are in 001; full release gate in 011/014. No advanced tool, UV, Paint, rig, perspective match, cloud, plugin runtime or native backend in v0.1.

```mermaid
flowchart TD
 A[MIX-001 bootstrap] --> B[002 math/cube]
 B --> C[003 document]
 C --> D[004 registry]
 D --> E[005 writer/history]
 E --> F[006 commands/preview]
 E --> G[007 storage]
 F --> H[008 CLI replay]
 G --> H
 H --> I[009 MCP]
 F --> J[010 browser]
 G --> J
 I --> K[011 integration]
 J --> K
 B --> L[012 topology spike]
 I --> M[013 bridge spike]
 J --> M
 K --> N[014 acceptance]
 L --> N
 M --> N
```

## Task packet policy
MIX-002 is the current ready packet ([tasks/MIX-002.md](tasks/MIX-002.md)); MIX-001 accepted with review caveats. Remaining packets are [drafts](tasks/README.md), reviewed and released by orchestrator after inspecting real code, dependency commits and decisions. Do not treat future paths as existing files. Each task delivers contract tests, implementation, docs, actual commands executed and handoff; changes to public schema require ADR.
