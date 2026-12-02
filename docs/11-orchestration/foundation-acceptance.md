# v0.1 — matriz de aceitação

Status: F-01/F-02 (MIX-001), F-03 (MIX-002), F-04 (MIX-003), F-05 (MIX-004), F-06/F-07/F-08/F-09/F-12 (MIX-005), F-10/F-11 (MIX-006) e F-22 (MIX-012) **aceitos** em 2026-12-02 com evidência executada e reprodução/verificação independente (reviews MIX-002/MIX-003/MIX-004/MIX-005/MIX-006/MIX-007/MIX-012; `npm ci` exit 0 reproduzido nas worktrees e na main; `npm run check` exit 0 reexecutado por reviewers independentes e na main integrada `bebaccd`, 33 arquivos/448 testes). F-13/F-14/F-15 exercitados em nível codec/port (MIX-007 fase 1), aceitação como COMANDO pendente da fase 2. Os demais gates continuam não executados. A documentação não equivale a aprovação.

| ID | Cenário | Resultado esperado | Evidência |
|---|---|---|---|
| F-01 | Instalação limpa lockfile | dependências resolvem, versões registradas | comando + exit — `npm ci` exit 0 reproduzido independentemente nas worktrees MIX-003/015/012; aceito |
| F-02 | Typecheck/lint/build | sem novos erros; bundle browser sem Node/MCP | logs + bundle report — `npm run check` exit 0 reexecutado por reviewer independente (review MIX-002) e na main integrada; aceito |
| F-03 | Cube default | 8 vértices, 12 edges, 6 faces, 12 tris; outward normals | unit fixture — executado em MIX-002 (`tests/unit/cube-fixture.test.ts`, `tests/unit/cube.test.ts`, `tests/unit/engine-node.test.ts`); aceito com verificação independente APPROVED |
| F-04 | Document invariants | ID duplicado, missing geometry, não finito, ciclos rejeitados | negative unit — executado em MIX-003 (`document-fixture.test.ts`, `document-ownership.test.ts`); ciclos impossibilitados por `parentIdentifier: null` no subset; aceito com revisão independente APPROVED |
| F-05 | Discovery | todos os descriptors v0.1 implementados retornam schema/descrição; ausentes não anunciados | registry test — executado em MIX-004 (`tests/contracts/command-registry.test.ts`, `command-examples.test.ts`); discovery available-only verificado por reviewer independente; aceito |
| F-06 | Create/transform/undo/redo | revisions 0→1→2→3→4; rev1 e rev3 conteúdo igual, redo igual rev2 | replay digest — executado em MIX-005 (foundation-replay subset + probe independente); aceito |
| F-07 | No-op | revision/history/redo inalterados | contract test — executado em MIX-005 (no-op preserva redo); aceito |
| F-08 | Stale/wrong target | rejeição sem alteração em digest/history/events | negative replay — executado em MIX-005 (stale/CONFLICT/denied sem efeito); aceito |
| F-09 | Retry | request idêntico replay sem novo commit; ID/payload divergente rejeitado | contract test — executado em MIX-005 (dedup antes de stale; divergente INVALID_INPUT, inclusive `__proto__` após correção); aceito |
| F-10 | Preview/cancel | fonte intacta, token scoped, stale commit rejeitado, commit único | integration — executado em MIX-006 (21-step replay + probes independentes de ciclo de token); aceito |
| F-11 | Selection | ordered deduplicated; active válido; sem revision autoral; invalid selection removida após undo | unit/integration — executado em MIX-006 (selection.set + sanitize após undo-create); aceito |
| F-12 | Event order | emit após commit, um evento, subscriber error não desfaz | contract test — executado em MIX-005 (ChangeSet pós-commit, subscriber falho não desfaz); aceito |
| F-13 | Save/open | canonical digest igual; revision salva; nova session e history reset | codec + storage fixture — digest/revision roundtrip executado em MIX-007 fase 1 (nível codec); nova session/history reset como COMANDO pendente fase 2 |
| F-14 | IO failure/dirty | arquivo anterior e documento intactos, não limpar dirty | negative fixture — IO failure preserva arquivo anterior executado em MIX-007 fase 1 (nível port); dirty confirmation como COMANDO pendente fase 2 |
| F-15 | Hostile archive | oversized, traversal, duplicate, corrupt, version future rejeitados | security tests — executado em MIX-007 fase 1 (31 testes de formato + probes independentes do reviewer: zip bomb, lying header, traversal/symlink, checksum, future schema); aceito em nível codec |
| F-16 | MCP auth | read-only write/save denied, scope inválido e grant ausente rejected | real MCP client |
| F-17 | CLI/MCP parity | mesmos steps geram estado autoral equivalente | replay evidence |
| F-18 | Browser | cube render real, transform numérico, undo, open/save via dispatcher | Playwright e screenshot |
| F-19 | Keyboard/a11y | focus, labels, cancel, dialog restoration, zoom/reduced motion básicos | axe + manual |
| F-20 | Perf | idle sem RAF contínuo, render/input latency medida em hardware disponível | benchmark report, não promessa de metas |
| F-21 | Bridge spike | pairing, origin/revoke testados ou bloqueio/fallback documentados; sem exposição insegura | ADR + logs |
| F-22 | Topology spike | comparação representações, license, n-gon/boundary/remap, medição | ADR-002 accepted + fixture — executado em MIX-012 (26 testes, medições reproduzidas por reviewer independente); aceito |
| F-23 | Docs | contratos/catalog/roadmap/changelog sincronizados com real behavior | review |
| F-24 | Release | riscos e gates not run explícitos; sem alegação indevida | orchestrator review |

## Cenário de paridade
Fixture com seed e resource handle autorizado: criar projeto, criar cube [1,1,1], inspect local bounds [-0.5,-0.5,-0.5]..[0.5,0.5,0.5], transform translation [2,0,0], world bounds [1.5,-0.5,-0.5]..[2.5,0.5,0.5], undo/redo, validar, save, open. Repetir em dispatcher direto, CLI replay e MCP SDK. Não comparar ZIP bytes (timestamps podem variar). Assert IDs estáveis durante undo/redo, revision e digest. Testes de autorização host read-only e arquivo concedido; não permitir grant vindo do payload. Browser smoke separado: ações UI e numeric fields, inspect pelo registry, foco e screenshot real. Não confundir headless pass com render/a11y.

## CI proposta
Lint/format check, tsc noEmit, unit/contracts, integration Node/MCP, browser build, Playwright Chromium em job separado, link/schema checks. Lockfile commit e install frozen; secrets não em logs. Teste visual/GPU/Orca manual em hardware real quando aplicável; reportar blocked se ausente. GitHub Pages deploy só quando autorizado e smoke passou; não configurar release automático que pula gates.
