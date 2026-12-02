# v0.1 — matriz de aceitação

Status: F-01 a F-15 (MIX-001–007), F-18/F-19 (MIX-010), F-22 (MIX-012) e F-17 **parcial** (MIX-008, paridade CLI) **aceitos** em 2026-12-02 com evidência executada e reprodução/verificação independente (reviews MIX-002–008/MIX-010/MIX-012; `npm ci` exit 0 reproduzido nas worktrees e na main; `npm run check` exit 0 reexecutado por reviewers independentes e na main integrada `332402a`, 47 arquivos/593 testes; full 23-step replay sem overrides via dispatcher E CLI subprocess; browser e2e 6 + axe 0 violations + screenshots reais). F-16/F-17 completo (MCP real client) pendente de MIX-009; F-20/F-21/F-23/F-24 pendentes de MIX-011/013/014. Os demais gates continuam não executados. A documentação não equivale a aprovação.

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
| F-13 | Save/open | canonical digest igual; revision salva; nova session e history reset | codec + storage fixture — aceito em nível COMANDO (MIX-007 fase 2): full replay save/open, digest igual, revision salva, nova session/history reset; dirty content-digest |
| F-14 | IO failure/dirty | arquivo anterior e documento intactos, não limpar dirty | negative fixture — aceito em nível COMANDO (MIX-007 fase 2): IO failure preserva arquivo+documento+dirty (memory e Node real-fs), dirty confirmation cancel/accept, stale during IO, downloadInitiated≠confirmed |
| F-15 | Hostile archive | oversized, traversal, duplicate, corrupt, version future rejeitados | security tests — aceito (MIX-007 fase 1 codec + fase 2 comando): zip bomb, lying header, traversal/symlink, checksum, future schema, truncation rejeitados com estado anterior intacto |
| F-16 | MCP auth | read-only write/save denied, scope inválido e grant ausente rejected | real MCP client |
| F-17 | CLI/MCP parity | mesmos steps geram estado autoral equivalente | replay evidence — **parcial aceito** (MIX-008): CLI in-process E subprocess vs dispatcher direto, deep-equal + canonicalJson por step + estado final, sem normalização, tamper-sensitive; paridade MCP real client pendente MIX-009 |
| F-18 | Browser | cube render real, transform numérico, undo, open/save via dispatcher | Playwright e screenshot — aceito (MIX-010): cube render real verificado 3 formas (pixels PNG decodificados, screenshots inspecionados, readback GPU independente); bounds/transform correspondem ao core; undo/save/open via dispatcher; download≠confirmed; screenshots reais committed |
| F-19 | Keyboard/a11y | focus, labels, cancel, dialog restoration, zoom/reduced motion básicos | axe + manual — aceito no escopo básico (MIX-010): axe 0 violations (todas severidades) em 4 estados + assertions manuais Playwright (labels/focus/Tab/aria-live/dialog Esc+restore/reflow 480-320px/reduced-motion); NVDA/Orca screen-reader real NOT RUN (MIX-011+) |
| F-20 | Perf | idle sem RAF contínuo, render/input latency medida em hardware disponível | benchmark report, não promessa de metas |
| F-21 | Bridge spike | pairing, origin/revoke testados ou bloqueio/fallback documentados; sem exposição insegura | ADR + logs |
| F-22 | Topology spike | comparação representações, license, n-gon/boundary/remap, medição | ADR-002 accepted + fixture — executado em MIX-012 (26 testes, medições reproduzidas por reviewer independente); aceito |
| F-23 | Docs | contratos/catalog/roadmap/changelog sincronizados com real behavior | review |
| F-24 | Release | riscos e gates not run explícitos; sem alegação indevida | orchestrator review |

## Cenário de paridade
Fixture com seed e resource handle autorizado: criar projeto, criar cube [1,1,1], inspect local bounds [-0.5,-0.5,-0.5]..[0.5,0.5,0.5], transform translation [2,0,0], world bounds [1.5,-0.5,-0.5]..[2.5,0.5,0.5], undo/redo, validar, save, open. Repetir em dispatcher direto, CLI replay e MCP SDK. Não comparar ZIP bytes (timestamps podem variar). Assert IDs estáveis durante undo/redo, revision e digest. Testes de autorização host read-only e arquivo concedido; não permitir grant vindo do payload. Browser smoke separado: ações UI e numeric fields, inspect pelo registry, foco e screenshot real. Não confundir headless pass com render/a11y.

## CI proposta
Lint/format check, tsc noEmit, unit/contracts, integration Node/MCP, browser build, Playwright Chromium em job separado, link/schema checks. Lockfile commit e install frozen; secrets não em logs. Teste visual/GPU/Orca manual em hardware real quando aplicável; reportar blocked se ausente. GitHub Pages deploy só quando autorizado e smoke passou; não configurar release automático que pula gates.
