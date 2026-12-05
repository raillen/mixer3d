# Roadmap — autoridade de planejamento e status

Baseline de 2026-12-02. v0.1 está verified-with-caveats. **Ordem de execução a partir de 2026-12-04, por decisão do proprietário: v0.2 → v0.4 → v0.3**, depois v0.5 em diante; os números identificam o escopo, não a sequência. Atualizar após cada grande implementação, com evidência e dependências. Entregas verticais, cada feature incluindo comandos, MCP/CLI, preview, testes e docs. P0 fundação, P1 central, P2 expansão, P3 avançado.

| Versão | Entrega | Gate demonstrável | Status |
|---|---|---|---|
| v0.1 P0 | Stack, document, dispatcher, schema, history, CLI/MCP stdio, fixture, storage inicial, UI semântica | criar cubo por comando/UI, salvar/reabrir, undo/redo, validar e inspecionar via MCP; segurança local | **verified-with-caveats** |
| v0.2 P0 | Viewport, primitives, selection, transform, clay, medidas | mesma alteração via UI/CLI/MCP, preview/cancel, keyboard | **implemented** |
| v0.3 P1 | Reference Studio ortho, calibration, cards, ajuda contextual | importar blueprint, calibrar, reabrir local, comandos e labels | planned |
| v0.4 P1 | Half-edge ops, feedback, smart snap, Geometry Doctor | caixa/espada editável, extrude/inset/merge, erros localizáveis, undo | **implemented** (MIX-018–021 entregues; revisão independente NOT RUN) |
| v0.5 P1 | Shape-first, trace, revolve/sweep, profiles | traçar espada/copo; perfil inválido reportado | planned |
| v0.6 P1 | UV + material PBR, xAtlas, UV Health | checker e unwrap, selection sync, GLB | planned |
| v0.7 P1 | Paint 2D/3D, layers, projection ortho | caixa de madeira texturizada, stroke undo, export | planned |
| v0.8 P1 | Timeline, object clips, pivots, rigid animation | porta animada, GLB clip validado | planned |
| v0.9 P2 | Rig inicial, manual/assisted, weights, pose test | personagem CharsCraft importado, rig preservado, pose e clip | planned |
| v1.0 | Consolidar PWA/offline, tutorials, acessibilidade, performance e segurança | quatro assets (espada, caixa, prop animado, personagem), testes reais e documentação | planned |
| v1.1 P2 | Perspective Match, vectorização, multi-view projection | fachada calibrada/projetada | planned |
| v1.2 P2 | IK, procedural motion, onion skin/trails, reference timeline | walk cycle validado | planned |
| v1.3 P3 | sections, thickness, companion avançado, clearance | inspeção não destrutiva | planned |
| v1.4 P3 | CraftSuite contracts, incremental rig e bibliotecas partilhadas | importar/reexportar assets com atributos | planned |

Bridge live é spike desde v0.1, liberar somente com segurança e compatibilidade comprovadas. Primeiro protótipo de half-edge compara alternativas. Gate de versão: catálogo atual, testes de paridade, security, migrations, visual/a11y quando aplicável, performance medida e backlog explícito. Complexidade maior: topologia, paint projection, UV, rigging; moderada: persistência, comandos, interface; menor: clay, tool cards, viewport básica. Ordem pode mudar por evidência, mas command-first nunca é adiado.

## Próxima fatia v0.1
- [x] Spike stack/licenças e topologia; regras de lint/format/typecheck; estrutura mínima. (MIX-001 stack/ferramentas; MIX-012 topologia ADR-002; licenças verificadas nos spikes; aceite final via MIX-014)
- [x] Modelo Document e Session, identificadores e revisões; funções de domínio orientadas a dados. (MIX-003)
- [x] Registry, dispatcher, schema, histórico e erros; comandos/queries primitivos. (MIX-004/005/006)
- [x] CLI e MCP stdio; fixtures headless, paridade, autorização e replay. (MIX-008/009; paridade três drivers)
- [x] Persistência mínima e reabertura; preview/cancel, primeiro cubo testável. (MIX-007/006/002)
- [x] UI mínima acessível e smoke; benchmark inicial e evidência. (MIX-010/011; perf SwiftShader honesto, GPU real human-needed)
- [x] Atualizar docs, catálogo, roadmap e changelog antes do aceite. (F-23 auditoria MIX-011; labels D1–D8 corrigidos pelo lead)
- [ ] Gate de aceite v0.1 (MIX-014, F-24 release readiness, Release Verifier Qwen4-Max XHigh).

## Estados e atualização
planned = especificado; in-progress = trabalho iniciado; blocked = impedimento explícito; implemented = código entregue, gates pendentes; verified = critérios executados e aceitos. Cada mudança grande registra data, versão/feature, estado, evidência (commit/teste), pendências e próximo passo. Não criar roadmap paralelo. Sem release tag antes de aceite.

## Marco documental concluído — 2026-12-02
- Governança de engenharia e DOD: AGENTS.md, agent.md, padrões de código e política documental publicados.
- Workforce: 20 agentes, 60 skills (6 completos), proveniência MIT, catálogo e guia de uso. Importação documental; execução e adaptação de scripts ainda not run.
- Próxima etapa permanece v0.1; nenhuma feature de runtime marcada como implementada ou verificada.

## Contratos e orquestração — 2026-12-02
- Contratos de fronteiras, dados, dispatcher, persistência, automação, experiência e domínios futuros em [docs/10-contracts](docs/10-contracts/README.md).
- Schema v0.1 com 18 ações propostas e envelopes JSON; ainda sem runtime.
- DAG de 14 tarefas, 24 gates e primeiro pacote MIX-001 em [docs/11-orchestration](docs/11-orchestration/README.md). Próxima tarefa: MIX-001, spike e scaffold. Sem aceite de execução.
- [Lacunas documentais](docs/11-orchestration/documentation-backlog.md) a resolver antes de delegar cada etapa. Stack/versões e half-edge dependem de spike; licença própria pendente.

## Prontidão documental da fundação — 2026-12-02
- Publicados schema de DocumentData v1, semântica de lifecycle e 3 golden fixtures (cubo, 11 casos de documento, replay de 23 passos).
- 14 pacotes de implementação publicados em [tasks](docs/11-orchestration/tasks/README.md). Naquela revisão, apenas MIX-001 estava ready; os outros 13 eram drafts bloqueados até revisão e aceite. O bootstrap posterior está registrado abaixo.
- Ação seguinte: MIX-001 foi delegado e implementado; o orquestrador revisa commit/PR e evidências antes de liberar MIX-002. Licença própria e validação em GPU real permanecem pendentes.

## Bootstrap técnico — 2026-12-02 (MIX-001)
- Status: implemented (código e evidências entregues; aceite do orquestrador pendente). v0.1 continua in-progress e nenhuma feature de edição foi implementada.
- Entregue: scaffold TypeScript strict + Vite/Svelte + Three.js/WebGL 2, entradas browser e Node separadas, lockfile npm, shell mínimo acessível sem botões falsos, smoke test do entry Node, guard de bundle contra Node/MCP, ESLint/Prettier/Vitest e [ADR-001](docs/11-orchestration/decisions/adr-001-technical-foundation.md) com versões, licenças e a definição pendente de CI.
- Evidência local: `npm ci` exit 0 (178 pacotes); `npm run check` exit 0 (`svelte-check` 0/0, 3 testes, build 116 módulos); `node src/entries/node.ts` exit 0 sem DOM/WebGL; Chrome 156 headless (SwiftShader) renderizou o cubo WebGL 2; `npm audit` 0 vulnerabilidades. Screenshot em [evidence](docs/11-orchestration/evidence/mix-001-browser-smoke.png).
- Pendências: aceite do orquestrador; licença do código próprio; validação em GPU/hardware real; SDK MCP em MIX-009; CI não publicado (token sem escopo `workflow`) nem executado em runner; aviso de chunk Three.js (568,46 kB) sem meta de performance.
- Próximo: revisão do orquestrador. MIX-002 não foi iniciado.

## Revisão do orquestrador — 2026-12-02
- MIX-001 aceito para avanço com ressalvas: revisão estática do PR #1 e lockfile, evidência local relatada no ADR-001, sem reexecução independente. CI zero check runs; resolver antes de aceite v0.1. [Revisão](docs/11-orchestration/reviews/MIX-001.md).
- MIX-002 ready: [pacote](docs/11-orchestration/tasks/MIX-002.md) e [API matemática](docs/10-contracts/foundation-mathematics-api.md). Nenhuma implementação do core nesta revisão; v0.1 in-progress. MIX-003 e MIX-012 aguardam aceite de MIX-002.

## Matemática e primitiva cube — 2026-12-02 (MIX-002)
- Status: implemented (código e evidências entregues; revisão do orquestrador pendente). v0.1 continua in-progress.
- Entregue conforme [contrato da API](docs/10-contracts/foundation-mathematics-api.md): `Vector3`/`Quaternion` com guards, `ObjectTransform` e `T × R × S`, `MathematicsResult` com `INVALID_INPUT`/`fieldPath`, `evaluateCube` (8/12/6/12, CCW, outward, bounds local) e `calculateWorldBounds`; imports relativos `.ts`, sem Three.js/DOM/Node/IDs.
- Gates novos: `tsconfig.engine.json` (ES2022, `types: []`), teste de fronteira de imports do engine, smoke headless real em Node >= 24 e preservação dos 3 testes do bootstrap.
- Revisão corretiva (`MIX-002-F01` e `MIX-002-F02`): `evaluateCube` clona `faces` (`vertexIndices` e `normal`) por avaliação; `transformPoint`, `tryRotateVector` e `calculateWorldBounds` validam intermediários e saída final contra overflow/`NaN`/`Infinity` sem limites arbitrários em derivados finitos. Divergência do `-0` resolvida: responsabilidade de MIX-003, não do núcleo matemático.
- Evidência local: `npm run check` exit 0 com 7 arquivos/52 testes (49 novos), `svelte-check` 0/0, ESLint sem warnings e build inalterado (116 módulos); regressões para isolamento de faces, `Number.MAX_VALUE`, overflow de escala/rotação/bounds e golden fixture preservado.
- Pendências: revisão/aceite de MIX-002 via PR; identidade/sessão/canonicalização em MIX-003; CI e GPU real continuam pendentes.
- Próximo: revisão do orquestrador no PR de `task/mix-002-mathematics`. MIX-003 e MIX-012 não iniciados.

## Reconciliação pós-merge e liberação MIX-003/MIX-012 — 2026-12-02
- PR #2 merged em main (`ad6d0dc`); main local sincronizada. MIX-002 **accepted**: verificação independente pós-merge por Qwen4-Max XHigh concluída com decisão **APPROVED** ([revisão](docs/11-orchestration/reviews/MIX-002.md)); `npm run check` reexecutado independentemente (exit 0, 52 testes) e 42 probes hostis independentes sem falhas. Findings LOW não bloqueantes registrados para cleanup (MIX-015 draft). v0.1 continua in-progress.
- MIX-003 (Document/Session/canonicalização) e MIX-012 (spike half-edge) liberados: pacotes ready, baseline `ad6d0dc`, branches `task/mix-003-document` e `task/mix-012-half-edge-spike` em worktrees isoladas. Implementação delegada a `qwen-gmail/qwen4-max` effort high; DeepSeek V4.1 Flash 1017 indisponível como provider de subagentes nesta instalação (desvio registrado, não bloqueante).
- Checkpoint operacional de retomada: [execution-state.md](docs/11-orchestration/execution-state.md).
- Pendências herdadas: CI não publicado (token sem escopo `workflow`), validação em GPU real, licença do código próprio (decisão humana).

## MIX-003 e MIX-015 aceitos e integrados — 2026-12-02
- MIX-003 (Document/Session/canonicalização) **accepted**: revisão independente Qwen4-Max XHigh **APPROVED** no commit `97eebe2` (35 probes hostis, 0 falhas de implementação; [revisão](docs/11-orchestration/reviews/MIX-003.md)); merged via PR #3 (`69b7d9f`). F-04 aceito. Débitos não bloqueantes: F01 (snapshot-once para getters/Proxy; gatilho: antes de validação consumir objetos vivos, reavaliar em MIX-007) e F04 (guard de `sessionIdentifier`; tarefa de sessão futura).
- MIX-015 (cleanup LOW da revisão MIX-002) **accepted**: revisão independente XHigh **APPROVED** em `b0bd7c3`, zero findings (53 probes + mutation check; [revisão](docs/11-orchestration/reviews/MIX-015.md)); merged via PR #4 (`f1ea1ea`). R2-F01/R2-F02 resolvidos.
- Pós-integração: `npm run check` exit 0 na main — **11 arquivos/94 testes**; F-01/F-02 aceitos por reprodução independente; contagens reconciliadas em geometry.md/document.md.
- MIX-004 (registry + validação runtime) **liberado** conforme [ADR-003](docs/11-orchestration/decisions/adr-003-runtime-json-schema-validation.md) (`@cfworker/json-schema@4.1.7` aprovado); baseline `f1ea1ea`, branch `task/mix-004-command-registry`. MIX-012 em revisão independente.
- v0.1 continua in-progress; dispatcher/writer, CLI, MCP e persistência pendentes.

## MIX-012 spike half-edge aceito e integrado — 2026-12-02
- MIX-012 **accepted**: revisão independente XHigh APPROVED em `7469cb0` + rodada corretiva (F01 integer coercion, F02 dead exports, F03/F06 wording) re-verificada APPROVED em `905f6a3` (48 probes, mutation checks); merged via PR #5 (`8422f91`). F-22 aceito.
- [ADR-002](docs/11-orchestration/decisions/adr-002-half-edge-representation.md) **accepted**: direção própria data-oriented como base do futuro kernel EditableMesh; `three-mesh-halfedge` rejeitada como dependência de produção (8 defeitos reproduzidos em runtime); compromisso formal do kernel e operadores diferidos para v0.4. devDependency retida para reprodutibilidade da evidência.
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **13 arquivos/120 testes**. Nenhum código de produção alterado pelo spike (`src/` intocado).
- Débitos documentados no ADR: copy-on-edit → patch in-place antes da promoção a kernel; limites de bowtie interior/containment côncavo/delete op.
- v0.1 continua in-progress; MIX-004 (registry + validação runtime) em implementação.

## MIX-004 registry aceito e integrado — 2026-12-02
- MIX-004 **accepted**: revisão independente Qwen4-Max XHigh **APPROVED** no commit `c4069e7` (proveniência do meta-schema re-fetch + reconstrução mecânica, 24/24 probes de vacuidade, 40 testes de probe, envelopes hostis, pureza com inputs congelados; [revisão](docs/11-orchestration/reviews/MIX-004.md)); merged via PR #6 (`62fcadb`). F-05 aceito.
- Entregue: registry tipado com composição explícita, validação runtime Draft 2020-12 (`@cfworker/json-schema@4.1.7`, ADR-003 + D-M4-1a), envelope/input/output com uniões discriminadas, discovery ordenado available-only, 5 queries reais read-only, 165 testes novos. Bundle delta 0; npm audit 0; +1 pacote MIT sem transitivos.
- F01 (LOW, contagens pré-rebase no doc do domínio) reconciliado pelo lead na integração. Débito registrado: census guard anti-`$dynamicRef` atribuído a MIX-005.
- MIX-005 (writer serializado, patches, histórico, eventos, dedup) **liberado** com [ADR-004](docs/11-orchestration/decisions/adr-004-history-dedup-transport-limits.md) aceito (limites de history/dedup/request); baseline `62fcadb`, branch `task/mix-005-writer-history`. Coordenação de handlers com MIX-006 registrada.
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **20 arquivos/285 testes**. v0.1 continua in-progress.

## MIX-005 writer/histórico aceito e integrado — 2026-12-02
- MIX-005 **accepted**: revisão independente Qwen4-Max XHigh APPROVED em `9560453` (41 probes hostis; overrides do subset verificados como delta exato dos steps excluídos; keep-and-reject por geração aceito; dispatcher coeso) + rodada corretiva F01/F02 re-verificada APPROVED em `29c996d` (extensão engine autorizada, confinada e behavior-preserving); merged via PR #7 (`4120e9f`). F-06/F-07/F-08/F-09/F-12 aceitos.
- Entregue: pipeline serializado single-writer, patches discriminados, undo/redo, ChangeSets pós-commit, dedup LRU por geração com auth antes do cache, 5 handlers reais de mutação, replay subset de 13 steps, limites ADR-004 testados nas fronteiras, byte cost medido (352/204 B).
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **27 arquivos/345 testes**.
- MIX-006 (selection/preview) e MIX-007 fase 1 (codec ZIP nativo, [ADR-005](docs/11-orchestration/decisions/adr-005-zip-dependency.md) fflate) **liberados em paralelo** com ownership disjunto; MIX-007 fase 2 (save/open comandos) após MIX-006. Baseline `4120e9f`.
- v0.1 continua in-progress; CLI/MCP/browser/storage-comando pendentes.

## MIX-007 fase 1 (codec nativo) aceita e integrada — 2026-12-02
- MIX-007 **fase 1 accepted**: revisão independente Qwen4-Max XHigh **APPROVED** no commit `fc62838` (185+ probes adversariais com builder ZIP próprio, strace de syscalls, medição de pico de memória VmHWM; julgamentos de cap overshoot/symlink defense/atomicidade sound); merged via PR #8 (`10d0b31`).
- Entregue: codec ZIP `.mixer3d` v1 isomórfico (fflate 0.8.3 MIT), manifest + SHA-256 dos bytes reais por porta injetada, parser strict + staging puro, limites antes/durante descompressão (16/32/64 MiB, 128 entradas, nomes exatos), ports memory/Node (rename atômico POSIX same-fs, IO failure preserva anterior). 52 testes novos; 345 preservados. Bundle delta 0; audit 0; sem GPL.
- F-15 aceito em nível codec; F-13/F-14 exercitados em nível codec/port (comando pendente fase 2). 1 LOW (F01 completude de container EOCD — sem escape de segurança; doc+test dobrado na fase 2, D-M7-3); F02 INFO engine-level (lone surrogate) escalado como débito.
- **Fase 2** (save/open comandos + lifecycle extension + registry wiring + replay save/open + F-13/14/15 completos + F01 doc/test) liberada após aceite de MIX-006.
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **30 arquivos/397 testes**. v0.1 continua in-progress.

## MIX-006 selection/preview aceito e integrado — 2026-12-02
- MIX-006 **accepted**: revisão independente Qwen4-Max XHigh inicial CHANGES_REQUIRED (F01 MEDIUM ownership aliasing em tool.update) + rodada corretiva D-M6-1/D-M6-2 re-verificada **APPROVED** no commit `2e0075b` (reviewer fresco após falhas de runtime; 5/5 probes adversariais de ownership, expectativas de caracterização corrigidas); merged via PR #9 (`bebaccd`). F-10/F-11 aceitos.
- Entregue: selection.set (session command, ordered/unique/existing, active∈selection, zero revision autoral, ChangeSet separado), tool.begin/update/cancel/commit (preview de transform com token opaco scoped client+generation+sourceRevision sobre snapshot congelado), history.get read-only, registry aditivo (16 handlers reais). Classe de ownership fechada uniformemente (preview update, transform before/after/output, create recipe/transform).
- Replay subset 21 steps ALL PASS (único override summary.dirty=true = delta do save excluído). 51 testes novos; 397 preservados byte-idênticos.
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **33 arquivos/448 testes**.
- MIX-007 **fase 2** (save/open comandos + lifecycle extension + registry wiring + full 23-step replay + F-13/14/15 completos + F01 doc/test D-M7-3) **liberada**; baseline `bebaccd`, branch `task/mix-007-save-open`.
- v0.1 continua in-progress; CLI/MCP/browser pendentes.

## MIX-007 completo (save/open) aceito e integrado — 2026-12-02
- MIX-007 **accepted** (fases 1+2): fase 2 revisão independente XHigh inicial CHANGES_REQUIRED (P2-F01 MEDIUM dirty por revision) + correção content-digest re-verificada **APPROVED** no commit `9ffca5c` (35/35 dirty probes; demais probes re-executados como regressão); merged via PR #10 (`4f32dcb`). **F-13/F-14/F-15 aceitos em nível de COMANDO.**
- Entregue: project.save/open handlers, extensão lifecycle (revision salva/dirty/checkpoint digest), dispatch assíncrono com revalidação de target capturado (sem lock através de IO), registry aditivo (18 handlers), **full 23-step replay determinístico ALL PASS sem overrides**, dirty por digest de conteúdo (contrato), F01 streaming limitation documentada + teste.
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **37 arquivos/491 testes**. F-01 a F-15 + F-22 aceitos.
- MIX-008 (CLI replay) e MIX-010 (browser editor mínimo) **liberados em paralelo** (ownership disjunto); baseline `4f32dcb`. MIX-009 (MCP) após 008; MIX-011/013 após 009+010; MIX-014 gate v0.1.
- v0.1 continua in-progress; CLI/MCP/browser/integração pendentes.

## MIX-008 CLI e replay aceitos e integrados — 2026-12-02
- MIX-008 **accepted**: revisão independente Qwen4-Max XHigh APPROVED em `411b8e9` (51 probes subprocess + paridade independente; crash do hook LOW/latente) + correção F01/F02/F03 re-verificada APPROVED em `5e23507` (guard+whitelist+null-prototype, probes reais); merged via PR #11 (`64d8b4f`). **F-17 parcial aceito** (paridade CLI).
- Entregue: CLI list/describe/execute/query/replay (9 módulos isomórficos, ports injetados), runner determinístico de 23 steps via subprocesso Node real (exit 0, stderr vazio, 23/23 expects), stdout JSON/stderr logs/exit codes, grants opacos, stdin cap 256 KiB, paridade CLI vs dispatcher sem normalização (tamper-sensitive). Item JSON-import-attributes de MIX-004 resolvido (D-M8-1: hook whitelist 3 URLs de contrato + nextLoad fallthrough).
- Lead adicionou script `npm run mixer` (package.json). 52 testes novos; 491 preservados. Bundle delta 0.
- Pós-integração: `npm run check` exit 0 na main — **41 arquivos/543 testes**; `npm run mixer commands list` exit 0.
- MIX-010 (browser) em revisão independente; MIX-009 (MCP) com dependência satisfeita, a liberar.
- v0.1 continua in-progress; MCP/browser/integração pendentes.

## MIX-010 editor web mínimo aceito e integrado — 2026-12-02
- MIX-010 **accepted**: revisão independente Qwen4-Max XHigh APPROVED em `5326797` (F-18/F-19 MET; evidência visual real verificada 3 formas: pixels PNG decodificados, screenshots inspecionados, readback GPU independente; renderer derivado/dispatcher/durability/hash/axe MET) + correção F01/F02/F03 re-verificada APPROVED em `d2fde68`; merged via PR #12 (`332402a`). **F-18/F-19 aceitos.**
- Entregue: shell browser real (create/open/save, cube, outliner, selection, transform numérico, Undo/Redo, status/diagnostics — toda ação via dispatcher), renderer Three derivado do evaluateCube (scene cache por revision, render-on-demand sem idle RAF, disposal real, context-loss preserva Document), browser storage FSA picker + download fallback (downloadInitiated≠confirmed), js-sha256 sync adapter (D-M10-1), axe 0 violations + a11y manual (D-M10-2), gate robusto (D-M10-3).
- 50 testes novos + Playwright e2e 6 + screenshots reais; 543 preservados. Bundle delta +188.73 kB min/+53.63 kB gzip (storage+UI no grafo browser, medido). NOT RUN honestos: FSA picker UI real, NVDA/Orca, Lighthouse, F-20 latency, WCAG certification.
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **47 arquivos/593 testes**; e2e 6 passed.
- MIX-009 (MCP, ADR-006) e MIX-016 (cleanup teste flaky ZIP) em implementação/revisão.
- v0.1 continua in-progress; MCP/integração/aceite pendentes.

## MIX-009 MCP stdio aceito e integrado — funcionalidade core v0.1 completa — 2026-12-02
- MIX-009 **accepted**: revisão independente Qwen4-Max XHigh APPROVED em `71d5add` (sem findings bloqueantes; F-16/F-17 full MET, paridade três drivers reproduzida independentemente com real SDK client); merged via PR #14 (`39eb050`). **F-16 + F-17 completo aceitos.**
- Entregue: servidor MCP stdio local (ADR-006: SDK 1.32.2 low-level Server + CfWorkerJsonSchemaValidator, sem zod/ajv diretos, autoridade única de schema), 8 tools sobre o mesmo dispatcher/registry, entry `mcp.ts` + `npm run agent:mcp`, identidade/grants do host (read-only default, revoke via auth-before-cache), stdout protocol-only, extração compartilhada host/kind-gate (CLI byte-idêntico).
- F-17 full: três drivers (dispatcher direto / CLI subprocess / MCP real client linked-pair + smoke stdio) sobre os 23 steps — full-response deep-equal + canonicalJson por step + finalState, tamper-sensitive, sem normalização.
- 22 testes MCP novos; 593 preservados. Install gates: dedupe sdk/cfworker/zod, license sweep 97 pkgs sem GPL, audit 0, guarda browser dist grep 0. D-M9-1 (tsconfig exclude Node-only) + D-M9-2 (6 disables justificados) aplicados.
- Pós-integração: `npm ci` + `npm run check` exit 0 na main — **50 arquivos/615 testes**; e2e 6 passed.
- **Funcionalidade core v0.1 completa: F-01 a F-19 + F-22 aceitos.** Restam MIX-011 (integração/a11y/security/perf), MIX-013 (bridge spike, F-21), MIX-014 (gate de aceite v0.1 com Release Verifier). F-20/F-21/F-23/F-24 pendentes.
- v0.1 continua in-progress até o gate de aceite (MIX-014); não marcar verified sem gates.

## MIX-011 evidência de integração + MIX-013 spike bridge aceitos — 2026-12-02
- MIX-011 **accepted** (PR #16, `ca35948`): evidência integração/security/a11y/perf; revisão XHigh APPROVED. **F-20 aceito** (perf real honesto SwiftShader, idle 0 RAF, latência input medida, sem metas inventadas; GPU real NOT RUN). **F-23 aceito** (auditoria docs D1–D7 + suplementos, sem drift de comportamento). Security regression: gap grants-never-payload coberto (5 testes de injeção). A11y manual-focus (4 testes). 640 testes/53 arquivos; e2e 10.
- MIX-013 **accepted** (PR #15): spike bridge loopback; revisão security XHigh APPROVED. **F-21 aceito como êxito parcial evidenciado** (ADR-007): defesas próprias Host/Origin/token provadas (reviewer 59 raw+7 SDK+9 browser probes, 0 falhas); loopback isolado, revoke/geração/sessão, sem CORS, paridade SDK real, Chromium same-origin/cross-origin. HTTPS público NOT RUN; fallback stdio + runner mesma-origem. Bridge NÃO integrado/anunciado.
- Lead ratificou ADR-007 e corrigiu labels obsoletos (D1–D8) + claim de headers duplicados (F01 spike).
- **F-01 a F-23 aceitos.** Resta F-24 (release readiness) via MIX-014 gate de aceite com Release Verifier Qwen4-Max XHigh.
- v0.1 continua in-progress até MIX-014; não marcar verified sem o gate.

## MIX-014 gate de aceite v0.1 — VERIFIED-WITH-CAVEATS — 2026-12-02
- **Release Verifier independente Qwen4-Max XHigh** (read-only) revisou toda a v0.1 e **reproduziu todos os gates aplicáveis F-01..F-23 no HEAD `16a1b09`** com comandos/exits reais + probes independentes (real MCP SDK client, link check, license sweep 301 entradas 0 GPL, PNG pixel diff). Relatório: [reviews/MIX-014.md](docs/11-orchestration/reviews/MIX-014.md).
- **Decisão F-24: v0.1 VERIFIED-WITH-CAVEATS.** Nenhum finding CRITICAL/HIGH/MEDIUM. 640 vitest + 10 Playwright + 22 MCP + 20 bridge + 23-step CLI replay + 8 SDK probes + guards/audit/license/dedupe verdes. Gate roadmap v0.1 (cube por comando/UI, salvar/reabrir, undo/redo, validar/inspecionar via MCP, segurança local) demonstravelmente atendido.
- **Condição atendida antes do marking:** lead corrigiu MIX-014-F01 (2 links ADR quebrados introduzidos pelo pass D2) + F02 (labels residuais) + F03 (package.json description); link check re-executado **241+84/0 quebrados**; contagens F-23 atualizadas.
- **Caveats explícitos (NOT RUN/human-needed, nenhum alegado pass):** GPU real (perf SwiftShader software-only); NVDA/Orca screen-reader; FSA picker UI real; Lighthouse/field CWV; WCAG certification (axe 0 ≠ cert); Firefox/WebKit (Chromium-only); IDE MCP real; leak/load corpus 50k+ tris; HTTPS público→localhost (mixed-content/PNA); headed modal wrap; **CI workflow publication BLOCKED** (token sem scope workflow); **licença de projeto PENDENTE** (decisão humana).
- **NÃO é release público:** publicação/tag/deploy permanecem human-authorized (0 tags, licença indefinida, private:true). Marcar verified ≠ distribuir artefatos.
- Escopo honesto: "core complete" = fatia foundation (cube/transform/undo/save-open/CLI/MCP stdio/UI mínima acessível), não editor completo; viewport estático sem orbit/picking/gizmos/mesh editing; bridge NÃO integrado/anunciado; export/job/evidence não anunciados.
- Débitos não bloqueantes carregados (reviews/ADRs): snapshot-once, lone-surrogate, in-flight dedup, CJS-whitelisted-JSON edge, truncation duplication, bridge productionization (F01/F02), copy-on-edit→in-place antes v0.4, canonicalizer 2 cópias, SDK Server deprecation forward-compat, context-loss sem teste repo.
- **Próximo: v0.2** (viewport orbit/picking/gizmos, primitivas, selection UI, transform gizmos, clay, medidas) — decompor em novos packets a partir de MIX-017 com Architect; não pull-forward half-edge kernel (v0.4) / bridge productionization / SDK upgrade.

## v0.2 implemented — 2026-12-04 (MIX-017)
- Entregue e commitado: 6 primitivas novas, `view.set/frame/get`, `object.measure`, órbita/pan/zoom, picking, hover, clique repetido com ciclo entre sobrepostos, seleção múltipla, gizmos com preview/cancel, solid/clay/wireframe, medidas. [ADR-008](docs/11-orchestration/decisions/adr-008-viewport-primitives.md) accepted pelo proprietário.
- Evidência local (HEAD v0.2): `npm run check` exit 0 — **57 arquivos/690 testes**; `npm run test:e2e` **13 passed** (Chromium headless 1255 + SwiftShader); paridade dispatcher/MCP/CLI em `tests/integration/viewport-parity.test.ts`. Uma execução da suíte falhou em teste de save/open pré-existente (flake ZIP) e passou nas duas seguintes — registrado, não reproduzido.
- Pendente/NOT RUN: revisão independente (desvio autorizado; **v0.2 não é `verified`**); GPU real, leitor de tela, Firefox/WebKit, toque e benchmark de perf da v0.2.
- Próximo: v0.4 (malha editável, primeiro bump de schema) e então v0.3.

## v0.4 em andamento — 2026-12-04 (MIX-018)
- Kernel half-edge de produção em `src/engine/geometry/editable-mesh/`: build a partir de polygon soup, navegação/validação de invariantes, split de face com `ElementRemap` old→many e roundtrip JSON que valida sem reparar. Movido do spike MIX-012; `experiments/half-edge/` guarda só corpus/medições.
- Evidência local: `npm run typecheck` exit 0; 27 testes verdes em `editable-mesh` + spike/benchmark; ESLint/Prettier limpos. [MIX-018](docs/11-orchestration/tasks/MIX-018.md) `implemented`.
- Pendente/NOT RUN: revisão independente; documento `schemaVersion: 2`, `mesh.extrudeFaces/insetFaces/mergeVertices`, seleção de sub-objeto e Geometry Doctor (MIX-019+).
- Próximo: MIX-019 — `EditableMesh` no documento v2 (migração v1→v2, storage aceita v1/v2 e salva v2, validação das invariantes, triangulação para o renderer).

## v0.4 — Document v2 com malha editável — 2026-12-05 (MIX-019)
- Entregue: `schemaVersion: 2` com leitura v1/v2 e gravação 2; união `primitive`/`editableMesh`; malha em `EditableMeshWire` (arrays simples congeláveis) revalidada na fronteira; `evaluateDocumentGeometry` como avaliação única; `object.inspect` devolve geometria avaliada; `object.convertToEditableMesh` no mesmo `geometryIdentifier` com patch `replaceGeometry` e um Undo; renderer consome DTO agnóstico à origem. [ADR-009](docs/11-orchestration/decisions/adr-009-editable-mesh-document.md) accepted pelo proprietário.
- Evidência local: `npx vitest run` **59 arquivos/702 testes**; `npm run typecheck` e `npm run build` exit 0; `npm run check` exit 0; app Vite conferida (cubo cria/renderiza sem erro de console). [MIX-019](docs/11-orchestration/tasks/MIX-019.md) `implemented`.
- Pendente/NOT RUN: revisão independente (v0.4 não é `verified`); operadores `mesh.*`/remap (MIX-020), Earcut, seleção de sub-objeto, Geometry Doctor, GPU real/leitor de tela.
- Próximo: MIX-020 — operadores `mesh.*` com preview/Undo e triangulação robusta.

## v0.4 — operadores topológicos e Geometry Doctor — 2026-12-05 (MIX-020)
- Entregue: triangulação planar por ear-clipping (`triangulate-polygon.ts`) compartilhada entre `mesh-evaluation.ts` e `rendering/scene-sync.ts`; operadores half-edge (`extrudeFaces`, `insetFaces`, `mergeVertices`, `deleteElements`, `splitFace`) com `ElementRemap`, consulta `mesh.getTopology`, Geometry Doctor (`diagnoseEditableMesh` + `geometry.validate` com `remediationCommandIdentifier`), `geometryChanged` no dispatcher (1 Undo por comando) e painel acessível `mesh-panel.svelte`. Catálogo runtime ampliado para 29 descriptors. [MIX-020](docs/11-orchestration/tasks/MIX-020.md) `implemented`.
- Evidência local: `npm run typecheck`, `npm run lint`, `npm run format:check` e `npm run build` exit 0; `npx vitest run` **59 arquivos/737 testes passed** (16 arquivos/315 testes MIX-020 + contratos/CLI/MCP verdes; 4 falhas apenas por restrições do container: binário Chromium ausente em `bridge-browser`, timeout `169.254.9.1` em `bridge-security` e `uid 0` root em `chmod 0o500`).
- Pendente/NOT RUN: revisão independente (`qwen-gmail/qwen4-max` indisponível — v0.4 não é `verified`), Playwright E2E browser (BLOCKED sem Chromium no container), GPU real, leitor de tela, além de `bevelEdges`/`loopCut`/`bridge` e smart snap.

## v0.4 — fechamento operacional (MIX-021 — 2026-12-05)
- Status: **implemented** (v0.4 funcionalmente completa; revisão independente NOT RUN, portanto v0.4 não é `verified`).
- Entregue: operadores topológicos `mesh.bevelEdges`, `mesh.loopCut` e `mesh.bridge` com `ElementRemap`; motor espacial (`spatial-snap.ts`, `spatial-session.ts`) com snap de grade, vértice, ponto médio de aresta, aresta e centro de face; comandos/queries `snap.get`, `snap.configure`, `snap.findCandidate` e `workplane.set` (catálogo atualizado para **36 descriptors**: 25 commands, 11 queries); sub-seleção (`vertex`/`edge`/`face`) e overlays Three.js com grid de workplane e badge de snap; enquadramento direto de achado (`view.frame`) e remediação explícita no Geometry Doctor com 1 Undo (`diagnostics-panel.svelte` + `mesh-panel.svelte`).
- Evidência local: `npm run typecheck`, `npm run lint` (`--max-warnings=0`), `npm run format:check` e `npm run build` exit 0; `npx vitest run` **61 arquivos/775 testes passed** (`2 skipped`), incluindo novos testes unitários de controller (`tests/unit/editor-controller.test.ts`: 25/25), integração completa v0.4 com arco em U e roundtrip `.mixer3d` v2 (`tests/integration/mesh-operators.test.ts`: 3/3) e paridade três drivers `Dispatcher ≡ MCP SDK real ≡ CLI replay` (`tests/integration/mesh-parity.test.ts`: 3/3). 4 falhas pré-existentes estritamente de ambiente container (Chromium headless ausente em `bridge-browser`, timeout de rede em `bridge-security` e `uid 0` ignorando `chmod 0o500` em `storage-ports` e `save-open-commands`).
- BLOCKED / NOT RUN: `npm run test:e2e` Playwright (binário Chromium headless ausente no container), revisão independente (`qwen-gmail/qwen4-max` indisponível), GPU real e leitor de tela.
- Próximo: v0.3 Reference Studio (ou revisão independente de v0.2 + v0.4 quando modelo autorizado estiver disponível).

