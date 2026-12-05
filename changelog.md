# Changelog

## 2026-12-02 — baseline documental
- Projeto nomeado Mixer3D; pesquisa Petunia3D/CraftSuite consolidada por domínio.
- Constituição local-first, reference-first, feedback-first e command-first.
- Contratos propostos de comandos, CLI, MCP stdio/bridge, catálogo, gates e roadmap.
- Nenhum runtime implementado, build ou teste executado nesta entrega.

## 2026-12-02 — governança de engenharia
### Changed
- AGENTS.md reforçado: clean code estrito, data-oriented design, funções antes de classes, composição e poucas abstrações, organização por domínio e command-first.
- agent.md aponta para a autoridade única; roadmap.md e changelog.md são os arquivos canônicos na raiz, com atualização obrigatória após entregas grandes.
### Docs
- Padrões de engenharia e fluxo de documentação/aceite detalhados. Histórico anterior preservado.
- Nenhuma implementação de runtime ou teste de build nesta etapa.

## 2026-12-02 — workforce do Prumo
### Added
- 20 agentes e 60 skills selecionados do Prumo, revisão fixada `f6e582903c1bb6d672b0a8785ff00d940da45cd3`, com avisos MIT, catálogo e guia de roteamento.
- 6 pacotes completos de skills fundamentais (architecture-quality, clean-code, mcp-integration, mcp-security, mcp-tooling, testing-quality); 54 perfis documentais com manifestos e links para materiais auxiliares upstream.
### Verification
- Importação documental via GitHub; scripts upstream não executados. Nenhum runtime, build ou testes funcionais implementados.

## 2026-12-02 — contratos e orquestração
### Added
- Contratos de módulos, matemática, dados, comandos/transações, storage/security, MCP/CLI/evidência e fronteiras de domínios futuros.
- 18 descriptors de comandos/queries v0.1 em JSON e schemas de envelope; não são runtime.
- Protocolo orquestrador/implementadores, DAG MIX-001–014, 24 critérios de aceite, template de tarefa, primeiro pacote MIX-001 e auditoria documental.
### Verification
- Documentação apenas; build, MCP, UI, benchmarks e testes funcionais ainda not run.

## 2026-12-02 — fixtures e pacotes de execução
### Added
- Schema de documento v1, regras de lifecycle/dedup/preview e golden fixtures de matemática, documentos e replay de 23 operações.
- Drafts MIX-002–014 com gates, context packs, write scope e dependências. MIX-001 continua a única tarefa pronta para delegação.
### Verification
- Corpus geométrico validado por produto vetorial e pares de edges durante autoria. Nenhum teste de runtime/CI/SDK executado nesta etapa.

## 2026-12-02 — bootstrap técnico (MIX-001)
### Added
- Scaffold TypeScript strict + Vite 8/Svelte 5 + Three.js 0.187/WebGL 2, com entradas separadas `src/entries/browser.ts` e `src/entries/node.ts`, lockfile npm e shell mínimo acessível sem features falsas.
- Smoke browser que cria um `WebGLRenderer`, desenha um cubo estático e libera os recursos; entrada Node headless que reporta o runtime sem DOM/WebGL.
- Guard de build que rejeita builtins Node, `@modelcontextprotocol/*` e `src/entries/node.ts` no bundle browser, com teste do predicado.
- Configs `tsconfig.base/browser/node`, ESLint 10 + typescript-eslint (regras type-aware `strictTypeChecked`/`stylisticTypeChecked`) + eslint-plugin-svelte, Prettier 3, Vitest 5 e [ADR-001](docs/11-orchestration/decisions/adr-001-technical-foundation.md).
- Dependências diretas fixadas: Svelte 5.59.2, Three.js 0.187.0, Vite 8.4.1, TypeScript 6.0.3, Vitest 5.1.2, ESLint 10.16.0, Prettier 3.10.1; Node `>=24` (testado em 24.23.0 e 26.13.0) e npm 11.20.0.
### Changed
- README, arquitetura/stack, índices de documentação, backlog e roadmap refletem o bootstrap real; v0.1 passa a in-progress, sem aceite e sem declarar features de edição.
### Verification
- `npm ci` exit 0 (178 pacotes) e `npm run check` exit 0: `svelte-check` 0 erros/0 warnings, ESLint 0 warnings, Prettier check, 2 arquivos/3 testes, build com 116 módulos.
- `node src/entries/node.ts` exit 0 sem DOM/WebGL; Chrome 156 headless (SwiftShader) renderizou WebGL 2 e o DOM confirmou `Three.js r187`; screenshot em [evidence](docs/11-orchestration/evidence/mix-001-browser-smoke.png); `npm audit` 0 vulnerabilidades.
- Build emite aviso de chunk >500 kB (568,46 kB JS; 146,57 kB gzip) por causa do renderer Three.js; nenhuma meta de performance foi fixada.
- Não executado: GPU/hardware real, Playwright/axe e SDK MCP. CI não publicado nem executado: o token disponível não tem escopo `workflow` e o GitHub rejeita `.github/workflows/`; a definição pretendida está preservada no ADR-001. Aceite do orquestrador pendente; MIX-002 não iniciado.

## 2026-12-02 — revisão MIX-001 e liberação MIX-002
- Revisão estática e lockfile do PR #1 concluídas; bootstrap aceito para avanço com ressalvas de CI e execução independente. Não foram executados build/testes nesta revisão (Node local 22 e DNS bloqueado).
- ADR-001 aceito como baseline. Publicado contrato público da API matemática, task packet MIX-002 ready, relatório de findings e atualização de índices/roadmap. Nenhum código de motor alterado.

## 2026-12-02 — matemática e primitiva cube (MIX-002)
### Added
- `src/engine/mathematics`: `MathematicsResult` (`INVALID_INPUT` + `fieldPath`), `Vector3`/`Quaternion` com guards de shape/finitude/norma (componentes em `[-1,1]`, tolerância 1e-6), `Bounds3` e `ObjectTransform` com `transformPoint` em ordem `T × R × S`; quaternion normalizado só na avaliação.
- `src/engine/geometry`: `evaluateCube` (8 vértices, 12 arestas, 6 quads, 12 triângulos, normais planas outward, winding CCW, bounds local) e `calculateWorldBounds` sobre os vértices avaliados.
- `tsconfig.engine.json` compilando `src/engine` com `types: []`; typecheck do engine somado ao pipeline; import relativo `.ts` compatível com type stripping do Node >= 24.
- 5 novos arquivos de teste (44 casos): `mathematics.test.ts`, `cube.test.ts`, `cube-fixture.test.ts`, `engine-imports.test.ts`, `engine-node.test.ts`, além do smoke `tests/headless/engine-smoke.ts`.
### Changed
- `tsconfig.base.json` habilita `allowImportingTsExtensions`; `tsconfig.node.json` mantém engine/testes; `package.json` executa `tsc -p tsconfig.engine.json` antes de `svelte-check` e do projeto Node.
- Docs de geometria/arquitetura, aceitação F-03, catálogo de tarefas, backlog, API e README refletem a API real; contrato da API atualizado com a seção de implementação e a divergência do `-0`.
### Verification
- `npm ci` e `npm run check` exit 0: 7 arquivos/47 testes, `svelte-check` 0/0, ESLint 0 warnings, Prettier ok, build com 116 módulos; 3 testes do bootstrap preservados.
- Golden fixture executada contra o runtime: 4 transformações de bounds e 4 entradas inválidas com tolerância `1e-9 + 1e-9·max(|a|,|b|)`; casos em memória de NaN/Infinity, underflow de `halfDimensions`, `q/-q`, não mutação e bounds > 1e6.
- Fronteira provada por `tsc` sem DOM/Node, teste de imports e smoke headless com `hasDocument: false` e `hasWebGl2Context: false`.
- Não executado: renderer/Three.js para a primitiva, half-edge, Playwright/axe, GPU real e CI. Divergência do `-0` fica para decisão do orquestrador; MIX-003 não iniciado.

## 2026-12-02 — revisão corretiva MIX-002 (findings F01/F02)
### Fixed
- `MIX-002-F01`: `evaluateCube` clona `faces`, `vertexIndices` e `normal` a cada avaliação, evitando referência mutável compartilhada com a constante `CUBE_FACES`.
- `MIX-002-F02`: `tryRotateVector`, `transformPoint` e `calculateWorldBounds` validam resultados intermediários e finais para rejeitar overflow, `Infinity` e `NaN` com `INVALID_INPUT`, preservando valores derivados finitos até `Number.MAX_VALUE` sem limites arbitrários.
### Docs
- Resolvida a divergência documental de `-0`: canonicalização de `-0` pertence à MIX-003 (serialização autoral), mantendo o kernel matemático sem essa responsabilidade e preservando `cube-mathematics.json`.
### Verification
- `npm run check` exit 0: `tsconfig.engine.json` + `svelte-check` (0/0) + `tsconfig.node.json`, ESLint (`--max-warnings=0`), Prettier check, Vitest **7 arquivos / 52 testes** (5 novos testes de regressão para isolamento e overflow), build Vite 116 módulos.
- MIX-003 e MIX-012 não iniciados.

## 2026-12-02 — reconciliação MIX-002 e liberação MIX-003/MIX-012
### Changed
- main local sincronizada com origin/main (`ad6d0dc`, PR #2 merged). MIX-002 registrado como aceito para avanço; verificação independente pós-merge em curso com Qwen4-Max XHigh.
- Pacotes MIX-003 e MIX-012 liberados (ready) com baseline `ad6d0dc`, write scope concreto e decisões vinculantes; índices de orquestração, README e backlog atualizados.
### Added
- [execution-state.md](docs/11-orchestration/execution-state.md): checkpoint operacional de retomada (meta persistente, modelos verificados, branches, bloqueios, próxima ação).
### Verification
- Entrega documental; nenhum código de runtime alterado neste commit. Mecanismos verificados: DSH 0.2.3-alpha.3; provider de subagentes `qwen-gmail`, modelo `qwen4-max`, efforts off/low/high/xhigh; goal persistente armado (100 rounds). DeepSeek V4.1 Flash indisponível como provider de subagentes — desvio registrado.

## 2026-12-02 — verificação independente MIX-002 (APPROVED)
### Verification
- Revisão pós-merge por reviewer independente `qwen-gmail/qwen4-max` effort xhigh: **APPROVED** no commit `a851268`. `npm run check` reexecutado independentemente: exit 0, 7 arquivos/52 testes, svelte-check 0/0, build 116 módulos. 42 probes hostis independentes (fora do repo, /tmp): 0 falhas. Fixture e lockfile verificados inalterados; código no HEAD idêntico ao revisado. Relatório integral em [reviews/MIX-002.md](docs/11-orchestration/reviews/MIX-002.md).
- Findings não bloqueantes: R2-F01 (dead code `rotateVector`, LOW) e R2-F02 (TypeError em cube null/malformado, LOW) registrados para cleanup; R2-F03 (`-0`) coberto pelos critérios de MIX-003.
### Changed
- MIX-002 passa a **accepted**; F-03 aceito na matriz de aceitação; índices de orquestração e roadmap atualizados. Novo draft [MIX-015](docs/11-orchestration/tasks/MIX-015.md) para o cleanup LOW (aguardando slot de implementação).

## 2026-12-02 — ADR-003 aceito: validador runtime de schema (MIX-004)
### Added
- [ADR-003](docs/11-orchestration/decisions/adr-003-runtime-json-schema-validation.md) (accepted): `@cfworker/json-schema@4.1.7` (MIT, zero transitivos, sem `eval`) aprovado como validador Draft 2020-12 do dispatcher; Ajv 8.20.0 como fallback com gatilho definido; resoluções vinculantes G1–G12 para a liberação de MIX-004; defaults propostos para history/dedup de MIX-005. Análise read-only do architect-mix004 (qwen4-max xhigh) com metadados `npm view` reais; nenhuma dependência instalada.
### Changed
- `command-envelope.schema.json`: `response.diagnostics.items` passa a `$ref: "#/$defs/diagnostic"` (duplicação interna removida; conteúdo verificado idêntico) e o `if` do allOf passa a exigir `required: ["status"]` (elimina erro secundário vacante em `output`); sem mudança de aceitação para payloads válidos.
- `module-boundaries.md`: exceção registrada para import de dados JSON canônicos de `docs/10-contracts/` por `src/application` (autoridade única de schema).
- Pacotes MIX-004/MIX-005 anotados com a preparação arquitetural; MIX-004 aguarda somente o aceite de MIX-003.
### Verification
- Entrega documental/contratual; nenhuma dependência instalada nem runtime executado. Compatibilidade do validador, delta de bundle e passagem da guarda são gates obrigatórios de MIX-004.

## 2026-12-02 — MIX-003 Document Engine e MIX-015 cleanup (merged)
### Added
- `src/engine/document` (tipos v1, `createEmptyDocument` com identidade injetada e revision 0, lookup por ID, `canonicalJson`) e `src/engine/validation` (`validateDocumentData` pura: espelho estrutural de `document-v1.schema.json` + semântica de IDs únicos/exclusividade de geometry; códigos `INVALID_DOCUMENT`/`UNSUPPORTED_SCHEMA_VERSION` com `fieldPath`). `src/editor/sessions` (`EditorSessionData`, `createEmptySession`, `sanitizeSelection`). Ownership por `Object.freeze` profundo nos pontos de entrada. [docs/01-engine/document.md](docs/01-engine/document.md) novo.
- 37 testes MIX-003 (canonicalização exata ×3, inválidos ×8, ownership hostil, sessão) + 5 regressão MIX-015 (fronteira estrutural de `calculateWorldBounds`).
### Changed
- MIX-015: `rotateVector` morto removido (normative API inalterada); `calculateWorldBounds` rejeita cube null/malformado com `INVALID_INPUT` sem throw; política de finitude/overflow byte-idêntica ao baseline (A/B verificado).
- Contagens de testes reconciliadas em `geometry.md` e `document.md` após integração; índices, README e matriz de aceitação atualizados (F-01/F-02/F-03/F-04 aceitos).
### Verification
- Revisões independentes Qwen4-Max XHigh: MIX-003 **APPROVED** (`97eebe2`, 35 probes), MIX-015 **APPROVED** (`b0bd7c3`, 53 probes + mutation check). PRs #3 e #4 merged; `npm run check` exit 0 na main `f1ea1ea`: **11 arquivos/94 testes**, svelte-check 0/0, build 116 módulos. `npm ci` exit 0 reproduzido nas worktrees.
- Débitos não bloqueantes registrados: MIX-003-F01 (getter/Proxy double-read; gatilho antes de validação consumir objetos vivos), MIX-003-F04 (guard de `sessionIdentifier`).

## 2026-12-02 — MIX-012 spike half-edge e ADR-002 (merged)
### Added
- `experiments/half-edge/` (11 arquivos): half-edge própria data-oriented (TypedArrays densos, IDs opacos estáveis, n-gons, boundary loops fechados, navegação twin/next/prev, atributos por corner, rejeições tipadas non-manifold, split com `ElementRemap`, serialização validada) + adapter da biblioteca candidata; 26 testes (25 spike + 1 benchmark sem gates de timing).
- [ADR-002](docs/11-orchestration/decisions/adr-002-half-edge-representation.md) (accepted): adotar direção própria; rejeitar `three-mesh-halfedge` como dependência de produção; kernel e operadores diferidos para v0.4.
- devDependency `three-mesh-halfedge@1.0.3` exata, retida para reprodutibilidade da evidência (isolamento do vitest verificado por contrafactual; ausente do bundle browser).
### Changed
- Rodada corretiva da revisão: deserializer rejeita valores fracionários em topologia/material (`Number.isInteger`, sem reparo); 2 exports mortos removidos; wording do ADR corrigido com números factuais.
- `tsconfig.node.json` inclui `experiments/**/*.ts`; arquitetura, índices e matriz de aceitação registram a decisão topológica (F-22 aceito).
### Verification
- Revisão independente Qwen4-Max XHigh em 2 rodadas: APPROVED (`7469cb0`) e re-verification APPROVED (`905f6a3`); 8 defeitos da biblioteca reproduzidos; medições reproduzidas (navegação ~3× própria; edição ~50× gap documentado como simplificação copy-on-edit; memória ~1,5× com GC controlado).
- PR #5 merged; `npm ci` + `npm run check` exit 0 na main `8422f91`: **13 arquivos/120 testes**. `src/` intocado pelo spike.

## 2026-12-02 — MIX-004 command registry e validação runtime (merged)
### Added
- `src/application/commands`: registry tipado (`createCommandRegistry`/`createFoundationCommandRegistry`, composição explícita, sem singleton), validação runtime Draft 2020-12 via `@cfworker/json-schema@4.1.7` (pin exato, MIT, zero transitivos; adapter único), meta-schema oficial vendorizado com bundle D-M4-1a (proveniência completa, sha256 pinado em teste, controle de vacuidade permanente), funções puras `validateEnvelopeRequest/Response`, `validateArguments`, `validateOutput` com uniões discriminadas, fieldPath JSON Pointer, cap de 32 diagnostics, guards finitos complementares.
- `src/application/queries`: 5 handlers reais read-only (`project.getSummary`, `object.list`, `object.inspect`, `selection.get`, `geometry.validate`) sobre Document/Session/evaluateCube; mutações e history.get planejados sem handler.
- 165 testes novos (examples ×18, negativos por keyword, envelope if/then/else, registry, meta-schema bundle, paridade document-v1, queries); `tests/contracts/` estreado.
- [ADR-004](docs/11-orchestration/decisions/adr-004-history-dedup-transport-limits.md) (accepted): limites vinculantes de history (64 MiB canônicos + 10.000 entradas), dedup (1.024/4 MiB LRU por geração) e request (256 KiB), com gate de medição em MIX-005.
### Changed
- `tsconfig.base.json`: `resolveJsonModule` (import direto dos JSON canônicos, autoridade única; exceção registrada em module-boundaries/ADR-003).
- `docs/02-automation/command-system.md`: decisão ADR-003 substitui texto obsoleto; seção de implementação v0.1 com API, proveniência e limitações; contagens pós-rebase reconciliadas pelo lead (F01).
- Pacotes MIX-005 (liberado) e MIX-006 (coordenação de handlers) atualizados.
### Verification
- Revisão independente Qwen4-Max XHigh **APPROVED** em `c4069e7`: proveniência re-fetch (8 URLs, hashes conferidos) + reconstrução mecânica do bundle; 24/24 probes de vacuidade; 40 testes de probe; integridade do rebase por cmp de diffs; 120 testes preservados byte-idênticos.
- PR #6 merged; `npm ci` + `npm run check` exit 0 na main `62fcadb`: **20 arquivos/285 testes**. Bundle delta 0,00 kB vs baseline; guarda de build passa; `npm audit` 0 vulnerabilidades. F-05 aceito.

## 2026-12-02 — MIX-005 writer serializado, histórico e pipeline (merged)
### Added
- `src/application/transactions`: pipeline de despacho single-writer (cap 256 KiB pré-parse, ordem auth/dedup/stale/schema/semântica, validação de candidato+output antes do commit, no-op, commit atômico, ChangeSet pós-commit, response validada), cache de dedup LRU por geração (1024/4 MiB, auth revalidada antes do cache, fingerprint canonical injetivo), canonicalJsonString (espelho D2 para não-documentos).
- `src/application/history`: patches discriminados addObjectWithGeometry/replaceObjectTransform, apply/invert puros, undo/redo (+1 revision, sanitize selection, sem auto re-select), byte-cost accounting (64 MiB + 10.000 entradas; overflow RESOURCE_LIMIT + NEEDS_CONFIRMATION, nunca descarte silencioso).
- `src/application/events`: ChangeSet imutável ordenado; subscriber falho não desfaz commit.
- `src/application/commands/handlers`: 5 mutações reais (project.create, object.createPrimitive, object.transform, history.undo/redo); composição additive no registry (MIX-004 preservado).
- 60 testes novos (replay subset 13 steps F-06..F-09/F-12, limites ADR-004 fronteiras exatas, census guard, fidelidade canônica `__proto__`, boundary de exceção de query).
- [ADR-005](docs/11-orchestration/decisions/adr-005-zip-dependency.md) (accepted): fflate (MIT, zero transitivos) para o codec ZIP nativo; gates de verificação em MIX-007.
### Changed
- Extensão engine autorizada (corretiva F02): `canonical-json.ts` usa `Object.fromEntries` para preservar own keys `__proto__` (D2 uniforme; canonicalização de documentos válidos string-equal ao fixture).
- Pacotes MIX-006 (liberado) e MIX-007 (fase 1 liberada, fase 2 após 006) com ownership disjunto; matriz de aceitação F-06/F-07/F-08/F-09/F-12 aceita.
### Verification
- Revisão independente Qwen4-Max XHigh em 2 rodadas: APPROVED `9560453` (41 probes; subset overrides = delta exato; geração keep-and-reject aceito; dispatcher coeso) e re-verification APPROVED `29c996d` (41/41 probes, extensão engine confinada).
- PR #7 merged; `npm ci` + `npm run check` exit 0 na main `4120e9f`: **27 arquivos/345 testes**. Byte cost medido independentemente (352/204 B). Replay completo 23 steps honestamente NOT RUN (MIX-006/007).

## 2026-12-02 — MIX-007 fase 1 codec nativo e storage ports (merged)
### Added
- `src/infrastructure/storage` (10 módulos): codec ZIP `.mixer3d` v1 isomórfico (fflate/browser), manifest canônico + SHA-256 dos bytes reais por `Sha256Port` injetada, parser strict de entradas ZIP com caps de saída real, staging puro (valida assinatura/estrutura/nomes/limites/manifest/checksums/schema+semântica antes de retornar; nunca muta durante parse), ports `ProjectStorage` memory (Map, cópias defensivas) e Node (temp O_CREAT|O_EXCL 0600 + fsync + rename atômico POSIX same-fs; read O_NOFOLLOW + fstat cap; contenção realpath-parent; IO failure preserva anterior; erros redigem paths).
- 52 testes novos (31 contrato de formato + 21 codec/ports): roundtrip digest, rejeição hostil (checksum/schema futuro/duplicate keys/truncado/zip bomb/lying header/extra entries/traversal/symlink/NUL), limites exatos/+1, IO failure, pureza de staging.
- `fflate@0.8.3` exato (MIT, zero transitivos runtime); exceção de config D-M7-2 (tsconfig.browser exclude node-*.ts, tsconfig.node include storage/**).
### Changed
- `docs/07-platform/local-first.md` + nota de implementação no ADR-005 (versão pinada + resultados dos gates + limitações honestas).
- Matriz de aceitação: F-15 aceito em nível codec; F-13/F-14 exercitados em nível codec/port (comando pendente fase 2).
### Verification
- Revisão independente Qwen4-Max XHigh **APPROVED** em `fc62838`: 185+ probes adversariais (builder ZIP próprio), strace (openat O_EXCL 0600 → fsync → rename; read O_NOFOLLOW; sem dir fsync), pico de memória VmHWM (bomb abort bounded), symlink defense sound (whitelist + nunca extrair + validação de conteúdo), atomicidade sem promessa universal.
- PR #8 merged; `npm ci` + `npm run check` exit 0 na main `10d0b31`: **30 arquivos/397 testes**. Bundle delta 0; guarda passa; dist grep 0; audit 0; lockfile sem GPL.
- 1 LOW (F01 EOCD-less container completeness, sem escape; D-M7-3 doc+test na fase 2); F02 INFO engine-level lone-surrogate escalado. Fase 2 (save/open comandos) honestamente NOT RUN.

## 2026-12-02 — MIX-006 selection, preview de transform e history query (merged)
### Added
- `selection.set` (comando de sessão: IDs ordenados/únicos/existentes, active∈selection, zero mudança autoral, ChangeSet selectionChanged separado); `tool.begin/update/cancel/commit` (preview de object.transform: token opaco scoped client+generation+sourceRevision sobre snapshot fixo congelado, previewRevision incrementa só em mudança, noChange idêntico incl. q/-q, cancel válido stale, commit revalida owner/source/locks e aplica uma vez consumindo token em applied/noChange, CONFLICT/PERMISSION_DENIED/NOT_FOUND/STALE_REVISION); `history.get` (query read-only).
- Novos outcome kinds puros `selection`/`preview`; registry aditivo `createFoundationSelectionPreviewRegistry` (16 handlers reais; save/open planejados); helper compartilhado `composeCatalogRegistry` (DRY behavior-preserving).
- 51 testes novos (46 slice + 5 regressões de ownership); replay subset 21 steps.
### Changed
- Rodada corretiva D-M6-1/D-M6-2 (classe de ownership fechada uniformemente): tool.update copia tuples do proposedTransform; transform-object copia patch.before/after + output.transform; create-primitive copia transform + recipe.dimensions; campo morto documentIdentifier removido.
- Contagens/baseline do command-system.md normalizados pelo lead na integração (R2-F01).
### Verification
- Revisão independente Qwen4-Max XHigh em 2 rodadas: CHANGES_REQUIRED inicial (F01 MEDIUM) + re-verification **APPROVED** em `2e0075b` (reviewer fresco, 5/5 probes adversariais de ownership com expectativas corrigidas).
- PR #9 merged; `npm ci` + `npm run check` exit 0 na main `bebaccd`: **33 arquivos/448 testes**. F-10/F-11 aceitos. Full 23-step replay honestamente NOT RUN (save/open MIX-007 fase 2).

## 2026-12-02 — MIX-007 fase 2 save/open comandos e full replay (merged)
### Added
- `project.save`/`project.open` handlers (resourceIdentifier concedido, expectedRevision, confirmação overwrite/dirty, replace atômico onde suportado, downloadInitiated≠confirmed, open carrega revision salva + nova session/history reset).
- Dispatcher: `AsyncMutationHandler` + `dispatchAsync` compartilhando pipeline com sync; guarda `requiresAsyncDispatch` rejeita save/open na entry sync sem IO; target capturado antes do await e revalidado no commit (sem lock através de IO); lifecycle outcome estendido (savedRevision/dirty/checkpointDigest) + kind `checkpoint`; `WriterState.savedCheckpoint`.
- Registry aditivo `createFoundationStorageRegistry` (18 handlers; save/open anunciados); porta durability `downloadInitiated` reservada para MIX-010.
- 43 testes novos (full replay 4, save-open 33 incl. 6 regressões dirty, lifecycle 5, streaming 1); **full 23-step replay ALL PASS sem overrides**.
### Changed
- Correção P2-F01: dirty agora por **digest de conteúdo** (sha256 canonicalJson vs savedCheckpoint.digest) nos 3 sitios de commit, substituindo o proxy de revision que violava document-and-mathematics.md:20; Sha256Port injetado (opcional, fallback fail-safe dirty=true). F03 comentários de cast restaurados; F02 dedup in-flight documentado como débito v0.1.
- F01/D-M7-3: limitação de streaming fflate (EOCD não exigido) documentada + teste de comportamento; sem EOCD tail-magic parsing.
### Verification
- Revisão independente Qwen4-Max XHigh em 2 rodadas: CHANGES_REQUIRED (P2-F01 MEDIUM) + re-verification **APPROVED** em `9ffca5c` (35/35 dirty probes; 267/273 checks fase 2; full replay independente 94/94; async/lifecycle/hostile/real-fs sound).
- PR #10 merged; `npm ci` + `npm run check` exit 0 na main `4f32dcb`: **37 arquivos/491 testes**. **F-13/F-14/F-15 aceitos em nível de comando.** 1 INFO (R2-F01 falha transiente isolada não reproduzida em 7+ execuções — observação).

## 2026-12-02 — MIX-008 CLI e replay determinístico (merged)
### Added
- `src/automation/cli` (9 módulos isomórficos, sem node:* — adapters/hash/trusted config injetados via CliHostPorts): list (18 available ordenados), describe (descriptor completo), execute/query (envelope stdin → dispatcher inalterado, kind gate), replay (runner determinístico: $from/RFC6901, host trusted config, ID queues, dispatcher vivo em processo, todas as expect semantics).
- stdout JSON only; stderr logs/diagnostics; exit codes 0/2/3/4/5; stdin cap 256 KiB antes de parse; grants opacos (memory layer + Node adapter real); execute/query isolados stateless.
- Entry Node: item JSON-import-attributes de MIX-004 resolvido (D-M8-1) — arquivos owned com `with {type:"json"}`; hook sync registerHooks WHITELIST das 3 URLs de contrato attribute-less + guard `importAttributes?.type` + nextLoad fallthrough nativo para o resto.
- 52 testes novos (cli-commands 19, cli-replay 18, cli-parity 4, cli-node-entry 11); script `npm run mixer` (lead).
### Changed
- Correção F01/F02/F03: guard CJS + whitelist exata (crash latente e scope amplo resolvidos); record de responses null-prototype + Object.hasOwn ($from prototype-keys → step desconhecido). Harness frozen intocado (débito herdado registrado).
### Verification
- Revisão independente Qwen4-Max XHigh em 2 rodadas: APPROVED `411b8e9` (51 probes subprocess + paridade independente tamper-sensitive) + re-verification APPROVED `5e23507` (F01/F02/F03 fixed, probes reais).
- PR #11 merged; `npm run check` exit 0 na main `64d8b4f`: **41 arquivos/543 testes**. 23-step CLI replay via subprocesso real exit 0; `npm run mixer commands list` exit 0. Bundle delta 0. **F-17 parcial aceito.** 1 LOW latente (R2-F01 CJS require de JSON whitelisted, non-shipped) registrado como débito.

## 2026-12-02 — ADR-006 aceito: SDK MCP e servidor stdio local (MIX-009)
### Added
- [ADR-006](docs/11-orchestration/decisions/adr-006-mcp-sdk-stdio-architecture.md) (accepted): `@modelcontextprotocol/sdk@1.32.2` exato (MIT, metadados verificados via npm view + tarball npm pack read-only), low-level Server + StdioServerTransport, sem zod/ajv diretos (CfWorkerJsonSchemaValidator override, autoridade única de schema), 8 tools, entry separado src/entries/mcp.ts, uma conexão = uma identidade, grants do host read-only default, stdio only. G1–G10 ratificados (tool surface, schema mapping, identity/grants, paridade via InMemoryTransport linked pair + smoke stdio, error mapping, list filters, session/generation, framing/limits, entry/write scope, old-protocol).
### Changed
- Pacote MIX-009 liberado (ready) com baseline 3b43a82, write scope e plano de reuso do MIX-008; índices/backlog atualizados.
### Verification
- Análise read-only do architect-mix009 (qwen4-max xhigh); nenhuma dependência instalada nem runtime exercitado. Gates de install/paridade/protocolo são obrigatórios em MIX-009.

## 2026-12-02 — MIX-010 editor web mínimo, renderer Three e browser storage (merged)
### Added
- `src/interface` (editor-controller, read-model, outliner/transform/diagnostics panels, project-dialog, shell): toda ação UI via mesmo dispatcher de CLI/MCP; availability com razões visíveis; sem botões falsos.
- `src/rendering` (render-scene-model, scene-sync, render-scheduler, viewport-renderer): geometria derivada do evaluateCube (não BoxGeometry autoral), scene cache por documentIdentifier+revision, refcount por receita, render-on-demand (sem idle RAF), disposal GPU real, context-loss preserva Document. Smoke bootstrap compatibility-scene.ts removido.
- `src/infrastructure/storage/browser-*`: FSA picker (persistent) + download fallback (downloadInitiated≠confirmed); js-sha256@1.1.0 subpath ESM puro sync adapter (D-M10-1, porta/dispatcher inalterados); grants opacos, caps, erros sem paths.
- 50 testes novos + Playwright e2e 6 + axe 0 violations (4 estados) + screenshots reais; `npm run test:e2e`; @playwright/test Apache-2.0 + axe-core/@axe-core/playwright MPL-2.0 dev-only (D-M10-2).
### Changed
- Correção F01/F02/F03: sufixo .mixer3d reservado em nomes longos; diagnostics merge (warning de truncamento alcançável após ações); gate axe todas as severidades. D-M10-3: .prettierignore ignora artefatos gerados (gate robusto check→e2e→check).
- index.html title/description atualizados (lead); contagens reconciliadas.
### Verification
- Revisão independente Qwen4-Max XHigh em 2 rodadas: APPROVED `5326797` (F-18/F-19 MET, evidência visual real 3 formas, renderer/dispatcher/durability/hash/axe MET) + re-verification APPROVED `d2fde68`.
- PR #12 merged; `npm ci` + `npm run check` exit 0 na main `332402a`: **47 arquivos/593 testes**; e2e 6 passed; axe 0 violations. Bundle delta +188.73 kB min/+53.63 kB gzip medido; dist grep node/MCP/axe/playwright 0; guarda passa. **F-18/F-19 aceitos.**
- NOT RUN honestos: FSA picker UI real, NVDA/Orca, Lighthouse, F-20 latency benchmarks, WCAG certification. 1 INFO (R2-F01 duplicação de warning >500 objetos) + flake ZIP-byte pré-existente (MIX-016) registrados.

## 2026-12-02 — MIX-016 cleanup teste flaky ZIP (merged)
### Fixed
- `tests/integration/save-open-commands.test.ts` F-14 (memory adapter): comparação de bytes ZIP brutos re-encodados na assertion (flake de DOS mod-time fflate 2s) substituída por canonical digest + manifest + conteúdo canônico via decodeMixer3d — alinhado a storage-and-security.md/fixtures README. Intenção preservada (IO failure preserva arquivo anterior; overwrite corrupto falha decode/digest). Auditoria: única comparação flaky; demais são capture-once/determinísticas.
### Verification
- Revisão independente Qwen4-Max XHigh APPROVED, zero findings (reviews/MIX-016.md); mecanismo do flake reproduzido empiricamente. PR #13 merged; `npm run check` ×3 (incl. sob carga) exit 0, 47 arquivos/593 testes; arquivo ×5 exit 0 sem flake. Test-only, sem mudança de produção/contrato/config/dep.

## 2026-12-02 — MIX-009 MCP stdio server, host grants e paridade real SDK client (merged)
### Added
- `src/automation/mcp` (mcp-host, mcp-server, mcp-tools): servidor MCP stdio local (ADR-006) — low-level Server + StdioServerTransport + CfWorkerJsonSchemaValidator override (sem zod/ajv diretos; autoridade única de schema). 8 tools (list/describe/execute/query + 4 preview tool.*) sobre o MESMO dispatcher/registry inalterado; inputSchema = envelope canônico $defs/request inalterado.
- `src/entries/mcp.ts` + `npm run agent:mcp`; uma conexão = uma identidade injetada pelo host (default read-only document.read; opt-in write/save/open via argv; grant store mutável → revoke efetivo no próximo dispatch via auth-before-cache). stdout protocol-only, stderr logs; transport maxBufferSize 1 MiB, cap 256 KiB do dispatcher autoridade.
- Extração compartilhada: composeCliPorts + registerJsonLoadHook → `src/automation/host/`; kindGate → `src/automation/kind-gate.ts` (puro, compartilhado CLI+MCP). Comportamento/testes CLI byte-idênticos (52 testes).
- 22 testes MCP novos (protocol 11, client 8, parity 3); F-16 real SDK client + F-17 full parity três drivers.
### Changed
- D-M9-1: tsconfig.browser exclude += módulos Node-only mcp/host (espelha node.ts; kind-gate/cli incluídos). D-M9-2: 6 eslint-disable no-deprecated escopados+justificados (ADR-006; McpServer zod-typed rejeitado). vite guard += entry mcp. ADR-006 metadata licença corrigida (json-schema-typed BSD-2-Clause, F01). mcp.md cosmetics (F04).
### Verification
- Revisão independente Qwen4-Max XHigh APPROVED, sem findings bloqueantes (reviews/MIX-009.md); paridade três drivers reproduzida independentemente; 4 INFO não bloqueantes.
- PR #14 merged; `npm ci` + `npm run check` exit 0 na main `39eb050`: **50 arquivos/615 testes**; e2e 6 passed. Install gates: npm ls dedupe (sdk 1.32.2/cfworker 4.1.7/zod 4.6.7 cópia única), license sweep 97 pkgs sem GPL, npm audit 0, dist grep SDK/node 0. **F-16 + F-17 completo aceitos. Funcionalidade core v0.1 completa (F-01..F-19 + F-22).**
- NOT RUN honestos: IDE integration não claimada (só smoke subprocess); export/job/evidence/bridge não anunciados; host config produção follow-up; SDK Server deprecation forward-compat (pin exato + re-verificação em upgrade).

## 2026-12-02 — MIX-013 spike bridge loopback (merged)
### Added
- `experiments/bridge/` (bridge-request-gate, bridge-host): spike isolado de viabilidade de bridge local consentido — gate PRÓPRIO Host/Origin/Bearer (opções DNS-rebinding do SDK 1.32.2 deprecated → middleware próprio autoridade), loopback 127.0.0.1, pairing escopado à geração, revogação duas camadas, runner mesma-origem. Herda dispatcher/grants/auth-before-cache de MIX-009.
- `tests/bridge/` (20 testes F-21: security raw HTTP + real SDK client + Chromium real). `docs/11-orchestration/spikes/MIX-013-bridge.md`. ADR-007 ratificado (lead).
### Verification
- Revisão security independente Qwen4-Max XHigh APPROVED (reviews/MIX-013.md); probing independente 59 raw + 7 SDK + 9 browser, 0 falhas. PR #15 merged; check exit 0 (635 testes no baseline do spike). **F-21 aceito êxito parcial evidenciado.** 2 LOW (F01 claim headers duplicados / dead-code defensivo sob Node — NÃO bypass; F02 catch-all sem stderr log) → débito de productionization; claim corrigida no ADR/report.
- NOT RUN: HTTPS público→localhost (mixed content/PNA), GUI real, SSE, DNS-rebinding domínio real, rate limits/queues, host config/consent/token produção. Bridge NÃO integrado; stdio único transporte anunciado; fallback stdio + runner mesma-origem.

## 2026-12-02 — MIX-011 evidência integração/security/a11y/perf (merged)
### Added
- `tests/integration/security-regression.test.ts` (5 testes): injeção de grants/capabilities/clientIdentifier/host no payload MCP envelope+arguments e CLI → INVALID_INPUT, sem mutação/escalação (gap real coberto).
- `tests/accessibility/manual-focus.spec.ts` (4 testes): modal inert/focus restore, keyboard authoring, Ctrl+Z isTyping guard, focus-visible, Ctrl+S via dispatcher.
- `tests/perf/` (benchmark SwiftShader + artifact): idle 0 RAF, input→feedback latency p50/p95, frame schedule, heap aproximação. `docs/09-delivery/v0.1-evidence.md` (evidência completa + docs audit + CI proposta).
### Verification
- Revisão independente Qwen4-Max XHigh APPROVED (reviews/MIX-011.md); todos os gates re-executados + probes security/MCP/link independentes. PR #16 merged; `npm run check` exit 0 na main `ca35948`: **53 arquivos/640 testes**; e2e 10 passed; axe 0. **F-20 aceito** (perf honesto, GPU real NOT RUN). **F-23 aceito** (D1–D7 válidos, sem drift). 4 LOW/INFO (F01 suplementos auditoria D8+, F02 link-check command, F03 Run1 log, F04 CI YAML guard) → lead-owned fixes.
- NOT RUN/blocked: CI workflow publication (token sem scope workflow), GPU real, NVDA/Orca, FSA picker real, Lighthouse, WCAG, Firefox/WebKit, IDE real, leak/load corpus.
### Docs
- Lead: ADR-007 ratificado; labels obsoletos D1–D8 corrigidos (contratos/catalog/semantics/dispatcher/mathematics-api/READMEs/roadmap checklist); claim headers duplicados spike corrigida; link-check command + CI YAML guard fail-closed registrados; ADR index atualizado (004–007).

## 2026-12-02 — MIX-014 gate de aceite v0.1: VERIFIED-WITH-CAVEATS
### Verification
- **Release Verifier independente Qwen4-Max XHigh** (read-only) revisou toda a v0.1 e reproduziu todos os gates aplicáveis F-01..F-23 no HEAD `16a1b09` com comandos/exits reais + probes independentes (real MCP SDK client 8/8, link check, license sweep 301 entradas 0 GPL/AGPL/LGPL, PNG pixel diff). Relatório: reviews/MIX-014.md.
- **Decisão F-24: v0.1 VERIFIED-WITH-CAVEATS.** Nenhum CRITICAL/HIGH/MEDIUM. 640 vitest + 10 Playwright + 22 MCP + 20 bridge + 23-step CLI replay + guards/audit/license/dedupe verdes. Gate roadmap v0.1 atendido (cube por comando/UI, salvar/reabrir, undo/redo, validar/inspecionar via MCP, segurança local).
- 2 LOW + 2 INFO: F01 (2 links ADR quebrados introduzidos pelo lead pass D2) + F02 (labels residuais) + F03 (package.json description) **corrigidos pelo lead antes do marking**; link check re-executado 241+84/0 quebrados; F04 (variância LSB ±1 SwiftShader em artefato visual) INFO não-defeito.
### Docs
- roadmap v0.1 → **verified-with-caveats**; matriz F-24 aceita; README/docs/README/contratos labels atualizados; package.json description refresh.
### Caveats (NOT RUN/human-needed, nenhum alegado pass; NÃO é release público)
- GPU real (perf SwiftShader software-only); NVDA/Orca; FSA picker real; Lighthouse/CWV; WCAG certification; Firefox/WebKit; IDE MCP real; leak/load corpus; HTTPS público→localhost; headed modal wrap; **CI workflow publication BLOCKED** (token sem scope workflow); **licença de projeto PENDENTE** (decisão humana). Publicação/tag/deploy human-authorized não realizados (0 tags, private:true).
- Próximo: v0.2 (viewport/primitivas/selection/transform/clay/medidas), novos packets a partir de MIX-017; não pull-forward half-edge kernel (v0.4)/bridge productionization/SDK upgrade.

## 2026-12-04 — v0.2 viewport, primitivas e medidas (MIX-017) — implemented
### Added
- Primitivas plane, sphere, cylinder, cone, torus e capsule em `object.createPrimitive`.
- Comandos `view.set`, `view.frame`; consultas `view.get`, `object.measure`.
- Viewport: órbita, pan, zoom, vistas, ortográfica, picking, hover, seleção múltipla, gizmos, solid/clay/wireframe, painel de medidas.
- Clique repetido no mesmo ponto (≤ 4 px) cicla entre objetos sobrepostos; Shift/Ctrl adiciona sem ciclar (`tests/unit/pick-policy.test.ts`).
### Changed
- `recipe` do documento v1 vira união por `kind` (ADR-008). `object.inspect` devolve topologia de qualquer primitiva.
- O viewport não reenquadra sozinho após cada revisão; usar Enquadrar, F ou Home.
- Ordem do roadmap: v0.2 → v0.4 → v0.3.
### Docs
- ADR-008, pacote MIX-017, catálogo, geometria, interface. Petunia3D usado só como referência de comportamento.

### Verification
- `npm run check` exit 0 — **57 arquivos/690 testes**; `npm run test:e2e` **13 passed** (Chromium headless 1255 + SwiftShader); paridade dispatcher/MCP/CLI coberta por `tests/integration/viewport-parity.test.ts`; axe 0 violações na suíte existente.
- Uma execução da suíte falhou em teste de save/open pré-existente (flake ZIP, `versao-1`), passando nas duas seguintes — registrado como intermitente, não reproduzido.
- NOT RUN: revisão independente (desvio autorizado — v0.2 é `implemented`, não `verified`); GPU real; leitor de tela NVDA/Orca; Firefox/WebKit; toque; benchmark de perf da v0.2.

## 2026-12-04 — kernel de malha editável half-edge (MIX-018) — implemented
### Added
- `src/engine/geometry/editable-mesh/`: kernel half-edge de produção (`EditableMesh`) com build a partir de polygon soup, navegação/validação de invariantes, split de face com remap old→many e roundtrip JSON que valida sem reparar.
- `tests/unit/editable-mesh.test.ts`: 15 casos (cubo do fixture, plano aberto, n-gon côncavo, non-manifold de aresta/vértice, entrada inválida, remap, atributos por corner, roundtrip, corrupção e limite de bowtie interior).
- Split de face é o primeiro operador topológico e prova o contrato `ElementRemap` de [geometry-viewport.md](docs/10-contracts/geometry-viewport.md).
### Changed
- O kernel do spike MIX-012 foi **movido** para produção, não copiado: `experiments/half-edge/` guarda só corpus, adaptador da biblioteca descartada e medições.
- `tests/unit/half-edge-spike.test.ts` passou a cobrir apenas `three-mesh-halfedge`; o benchmark agora mede o kernel de produção.
### Docs
- Pacote [MIX-018](docs/11-orchestration/tasks/MIX-018.md), seção de malha editável em [geometry.md](docs/01-engine/geometry.md), ponteiro em `experiments/half-edge/README.md`, contrato de geometria atualizado.
### Verification
- `npm run typecheck` exit 0 (engine com `lib` ES2022/`types: []`, svelte-check 0/0, node).
- `npx vitest run tests/unit/editable-mesh.test.ts tests/unit/half-edge-spike.test.ts tests/unit/half-edge-spike-benchmark.test.ts` — 3 arquivos, **27 testes passed**.
- `npx eslint` e Prettier limpos nos módulos e testes tocados.
- NOT RUN: revisão independente (mesmo desvio de modelo da v0.2); documento v2, operadores de UI e renderer de malha editável ficam para MIX-019+.

## 2026-12-05 — Document v2 com malha editável (MIX-019) — implemented
### Added
- `schemaVersion: 2` no Document: leitura de v1/v2 com normalização para 2, `DocumentGeometry` como união `primitive`/`editableMesh` e `EditableMeshGeometry` guardando `EditableMeshWire` (arrays simples, JSON-safe e congeláveis). [ADR-009](docs/11-orchestration/decisions/adr-009-editable-mesh-document.md).
- `docs/10-contracts/document-v2.schema.json`: schema canônico com a união primitiva/malha e o wire half-edge; o schema v1 continua autoridade estrutural das entradas cruas v1.
- `engine/geometry/mesh-evaluation.ts` (`assembleGeometry`, normais Newell, arestas únicas, triângulos em leque, bounds) e `editable-mesh/evaluate-editable-mesh.ts`; `evaluateDocumentGeometry` como avaliação única por tipo.
- `object.convertToEditableMesh`: primitiva → malha no mesmo `geometryIdentifier` via patch `replaceGeometry`, um Undo; já editável é `noChange`; locked/inexistente/geometria ausente rejeitados.
- Testes: `tests/unit/editable-mesh-document.test.ts` (v1/v2, wire congelado, corrupção, JSON-safe, avaliação, schema v2) e bloco v0.4 em `tests/integration/viewport-commands.test.ts` (conversão, inspeção, undo/redo, noChange, ID inexistente).
### Changed
- `object.inspect` passa a devolver `geometry` avaliada (vértices e faces com normal), não mais `recipe`; read model da interface e renderer consomem o DTO agnóstico à origem.
- `object.measure`, `geometry.validate` e `view.frame` avaliam primitiva ou malha pelo mesmo caminho; `freezeDocumentData` congela o wire em profundidade.
- Fixture `document-v1.json`: canonical dos casos válidos passou a `schemaVersion: 2`; o caso de versão futura passou a 3.
- Catálogo: 23 descriptors (18 v0.1 + 4 v0.2 + 1 v0.4).
### Docs
- Pacote [MIX-019](docs/11-orchestration/tasks/MIX-019.md), ADR-009, contrato de documento, engine (document/geometry), catálogo, índices, roadmap e execution-state.
### Verification
- `npx vitest run` — **59 arquivos/702 testes passed**; `npm run typecheck` e `npm run build` exit 0; `npm run check` exit 0.
- App Vite conferida em `http://localhost:5173/`: criar cubo e renderizar sem erro de console.
- NOT RUN: revisão independente (mesmo desvio de modelo da v0.2/v0.4; v0.4 permanece `implemented`, não `verified`); GPU real, leitor de tela, Firefox/WebKit. Earcut/triangulação robusta, operadores `mesh.*` e patch incremental ficam para MIX-020.

## 2026-12-05 — operadores topológicos, triangulação planar e Geometry Doctor (MIX-020) — implemented
### Added
- `src/engine/geometry/triangulate-polygon.ts`: triangulação planar determinística por ear-clipping (`triangulatePolygonFace`, `projectLoopTo2d`, `has2dSelfIntersection`, `maxLoopPlanarityDeviation`), mantendo `[0,1,2, 0,2,3]` em quads convexos e rejeitando faces de área nula ou contorno autointersectante.
- `src/engine/geometry/editable-mesh/`: `assemble-editable-mesh.ts`, `extrude-faces.ts`, `inset-faces.ts`, `merge-vertices.ts`, `delete-elements.ts` e `diagnose-editable-mesh.ts` (Geometry Doctor com severidades `error`/`warning`/`info` e `remediationCommandIdentifier`), todos validando invariantes via `validateEditableMesh` e retornando `ElementRemap`.
- `src/application/`: query `mesh.getTopology`, comandos `mesh.extrudeFaces`, `mesh.insetFaces`, `mesh.mergeVertices`, `mesh.deleteElements` e `mesh.splitFace` (total de **29 descriptors** em `docs/10-contracts/foundation-commands.json`: 20 commands, 9 queries) e integração com `CommandDispatcher` (`geometryChanged`, 1 Undo por operação).
- `src/interface/mesh-panel.svelte`: painel acessível para conversão em malha editável, inspeção de topologia e execução dos operadores `mesh.*` exclusivamente via `EditorController` -> `CommandDispatcher`.
- Testes MIX-020: `tests/unit/triangulate-polygon.test.ts` (7), `tests/unit/editable-mesh-operators.test.ts` (10), `tests/unit/render-scene-sync.test.ts` (13), `tests/integration/mesh-operators.test.ts` (2 cenários completos incl. roundtrip `.mixer3d` v2) e `tests/integration/mesh-parity.test.ts` (paridade dispatcher ≡ MCP SDK ≡ CLI).
### Changed
- `mesh-evaluation.ts`, `editable-mesh/evaluate-editable-mesh.ts` e `rendering/scene-sync.ts` passam a usar `triangulatePolygonFace` em vez de triangulação em leque, eliminando inversão de triângulos em n-gons côncavos no kernel e na GPU.
- `geometry.validate` passa a reportar achados localizáveis do Geometry Doctor em malhas editáveis; `diagnostics-panel.svelte` exibe os diagnósticos estruturais na interface.
- Contagens canônicas de catálogo/discovery atualizadas nos testes de contrato, CLI e MCP para 29 descriptors.
### Docs
- Pacote [MIX-020](docs/11-orchestration/tasks/MIX-020.md), [geometry.md](docs/01-engine/geometry.md), [command-catalog.md](docs/02-automation/command-catalog.md), [geometry-viewport.md](docs/10-contracts/geometry-viewport.md), [tasks/README.md](docs/11-orchestration/tasks/README.md), [execution-state.md](docs/11-orchestration/execution-state.md) e [roadmap.md](roadmap.md).
### Verification
- `npm run typecheck` (`tsconfig.engine.json`, `svelte-check` 0/0, `tsconfig.node.json`), `npm run lint` (`--max-warnings=0`), `npm run format:check` e `npm run build` (226 módulos Vite): exit 0.
- `npx vitest run`: **59 arquivos / 737 testes passed** (todos os 16 arquivos / 315 testes de unidade, contrato, CLI, MCP, render e integração/paridade MIX-020 verdes). 4 arquivos falharam exclusivamente por restrições do ambiente container (`bridge-browser.test.ts` sem binário Chromium; `bridge-security.test.ts` timeout `169.254.9.1`; `storage-ports.test.ts:126` e `save-open-commands.test.ts:703` onde `chmod 0o500` não impede escrita por `uid 0` root).
- BLOCKED / NOT RUN: `npm run test:e2e` Playwright (binário Chromium headless ausente em `/ms-playwright`), revisão independente (`qwen-gmail/qwen4-max` indisponível — v0.4 permanece `implemented`), GPU real e leitor de tela.

## 2026-12-05 — modelagem avançada, snap/workplane e sub-seleção (MIX-021) — implemented
### Added
- `src/engine/geometry/editable-mesh/`: operadores `bevel-edges.ts`, `loop-cut.ts` e `bridge-loops.ts` validando invariantes half-edge e retornando `ElementRemap`.
- `src/engine/geometry/spatial-snap.ts` e `src/editor/sessions/spatial-session.ts`: tipos e avaliação de snap (`grid`, `vertex`, `edgeMidpoint`, `edge`, `faceCenter`, prioridades e tolerância) e plano de trabalho (`world`, `face`, `custom`).
- `src/application/`: comandos/queries `mesh.bevelEdges`, `mesh.loopCut`, `mesh.bridge`, `snap.get`, `snap.configure`, `snap.findCandidate` e `workplane.set`, ampliando `docs/10-contracts/foundation-commands.json` para **36 descriptors** (25 commands, 11 queries).
- `src/interface/sub-object-projection.ts`: resolução de picking de sub-objeto (`vertex`/`edge`/`face`), construção de overlays e detecção de edge loops abertos (`findOpenBoundaryEdgeLoops`) para pré-preencher o botão de Bridge.
- Testes MIX-021: `tests/unit/editor-controller.test.ts` (+4 casos -> 25/25), `tests/integration/mesh-operators.test.ts` (fluxo completo v0.4 incluindo `bevelEdges`, `loopCut`, ponte em U `bridge`, `Geometry Doctor` e `.mixer3d` v2 -> 3/3) e `tests/integration/mesh-parity.test.ts` (paridade três drivers para todos os novos comandos/queries v0.4 -> 3/3).
### Changed
- `src/rendering/scene-sync.ts`: renderização derivada do overlay de sub-objetos, visualização de plano de trabalho (`workplane`) e descarte seguro com guarda `instanceof BufferGeometry`.
- `src/interface/`: `editor-read-model.ts`, `editor-controller.ts`, `application-shell.svelte`, `viewport-panel.svelte`, `mesh-panel.svelte` e `diagnostics-panel.svelte` atualizados com modo de sub-seleção, controles de bevel/loop-cut/bridge, configuração de snap/workplane e botões de enquadramento (`view.frame`) e remediação explícita em 1 Undo para achados do Geometry Doctor.
- Contagens de catálogo/discovery nos testes de contrato, CLI e MCP atualizadas para 36 descriptors.
### Docs
- Pacote [MIX-021](docs/11-orchestration/tasks/MIX-021.md), [geometry.md](docs/01-engine/geometry.md), [command-catalog.md](docs/02-automation/command-catalog.md), [feedback-spatial.md](docs/03-experience/feedback-spatial.md), [geometry-viewport.md](docs/10-contracts/geometry-viewport.md), [tasks/README.md](docs/11-orchestration/tasks/README.md), [execution-state.md](docs/11-orchestration/execution-state.md) e [roadmap.md](roadmap.md).
### Verification
- `npm run typecheck`, `npm run lint` (`--max-warnings=0`), `npm run format:check` e `npm run build`: exit 0.
- `npx vitest run`: **61 arquivos / 775 testes passed** (`2 skipped`). 4 falhas pré-existentes estritamente de ambiente container (`bridge-browser.test.ts` sem binário Chromium; `bridge-security.test.ts` timeout `169.254.x`; `storage-ports.test.ts:126` e `save-open-commands.test.ts:703` com `uid 0` ignorando `chmod 0o500`).
- BLOCKED / NOT RUN: `npm run test:e2e` Playwright (binário Chromium headless ausente no container), revisão independente (`qwen-gmail/qwen4-max` indisponível — v0.4 permanece `implemented`), GPU real e leitor de tela.
