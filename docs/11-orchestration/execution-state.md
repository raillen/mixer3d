# Execution state — checkpoint operacional de retomada

Atualizado: 2026-12-02 pelo orquestrador lead (DSH 0.2.3-alpha.3). Autoridade de status de produto: [roadmap.md](../../roadmap.md). Este arquivo é somente checkpoint operacional; ao retomar, confrontar com o estado real do Git antes de alterar qualquer coisa.

## Meta persistente
- Goal DSH: `goal-1b6a5061-1926-4470-b5de-12ddc3178743`, armado, `maxGoalRounds` 100.
- Objetivo: concluir integralmente o roadmap v0.1→v1.4 com ciclo seleção→contratos→implementação→testes→revisão independente Qwen4-Max XHigh→correção→docs→gate→integração, sem encerrar após tarefas/versões intermediárias.

## Modelos e delegação (verificados nesta instalação)
- Provider de subagentes anterior (`qwen-gmail/qwen4-max`) tornou-se **INDISPONÍVEL** após troca de sessão/modelo (`Error: LLM provider "qwen-gmail" is not allowed by the current subagent model selection setting`); `architect-v02` falhou sem saída nesse evento.
- Único provider/modelo autorizado no DSH neste momento: `nine-router/gemini-only` (reasoning efforts: off/low/high/xhigh). Sessão raiz também migrada para `nine-router/gemini-only`.
- Regra obrigatória vigente: Architect/Independent Reviewer/Release Verifier DEVEM ser `Qwen4-Max XHigh`; proibido substituir silenciosamente. Bloqueio de governança registrado em `Bloqueios e pendências` aguardando decisão do usuário (reabilitar `qwen-gmail/qwen4-max` OU autorizar desvio explícito para `nine-router/gemini-only`).
- DeepSeek V4.1 Flash 1017 permanece indisponível como provider de subagentes.
- Continuação automática de goal rounds: `goal-1b6a5061-1926-4470-b5de-12ddc3178743` (`phase: active`, `activation: disarmed`).

## Estado Git reconciliado (2026-12-02)
- PR #1–#16 merged: MIX-001 `f0eca2b`; MIX-002 `ad6d0dc`; MIX-003 `69b7d9f`; MIX-015 `f1ea1ea`; MIX-012 `8422f91`; MIX-004 `62fcadb`; MIX-005 `4120e9f`; MIX-007 f1 `10d0b31`; MIX-006 `bebaccd`; MIX-007 f2 `4f32dcb`; MIX-008 `64d8b4f`; MIX-010 `332402a`; MIX-016 `f33dfcd`; MIX-009 `39eb050`; MIX-013 `c83d436`; MIX-011 `ca35948`. **MIX-014 gate de aceite: v0.1 VERIFIED-WITH-CAVEATS** (Release Verifier xhigh reproduziu F-01..F-23 no HEAD `16a1b09`; F-24 aceito; lead corrigiu F01/F02/F03). Main 53 arquivos/640 testes; e2e 10. **F-01 a F-24 aceitos.** Próximo: v0.2 (MIX-017+).
- MIX-001: accepted com ressalvas (CI, GPU real). MIX-002: **accepted** — verificação independente pós-merge APPROVED ([reviews/MIX-002.md](reviews/MIX-002.md), diff `1df4a4a..a851268`, qwen4-max xhigh).

## Tarefas em andamento
| ID | Estado | Branch | Baseline | Responsável |
|---|---|---|---|---|
| MIX-002 review | completed — APPROVED | main (read-only) | `1df4a4a..a851268` | reviewer-mix002 (qwen4-max xhigh); relatório em reviews/MIX-002.md |
| MIX-003 | **accepted / merged PR #3** | `task/mix-003-document` | `ad6d0dc` | commit `97eebe2`; revisão xhigh APPROVED (reviews/MIX-003.md); F-04 aceito |
| MIX-015 | **accepted / merged PR #4** | `task/mix-015-mathematics-cleanup` | `d91ddd1` | commit `b0bd7c3`; revisão xhigh APPROVED, zero findings (reviews/MIX-015.md) |
| MIX-004 | **accepted / merged PR #6** | `task/mix-004-command-registry` | `6381518` (original `f1ea1ea`) | commit `c4069e7`; revisão xhigh APPROVED (reviews/MIX-004.md); F-05 aceito; F01 reconciliado pelo lead |
| MIX-005 | **accepted / merged PR #7** | `task/mix-005-writer-history` | `0ae2ab7` (original `62fcadb`) | commits `9560453` + `29c996d`; revisão xhigh APPROVED em 2 rodadas (reviews/MIX-005.md); F-06/07/08/09/12 aceitos |
| MIX-006 | **accepted / merged PR #9** | `task/mix-006-selection-preview` | `481892f` (original `4120e9f`) | commit `2e0075b`; revisão xhigh APPROVED em 2 rodadas (reviews/MIX-006.md); F-10/F-11 aceitos; ownership class fechada |
| MIX-007 fase 1 | **accepted / merged PR #8** | `task/mix-007-native-storage` | `f4e2550` (original `4120e9f`) | commit `fc62838`; revisão xhigh APPROVED (reviews/MIX-007.md, 185+ probes/strace/VmHWM); F-15 aceito nível codec; F01 LOW → D-M7-3 doc+test na fase 2; F02 INFO engine debt |
| MIX-007 fase 2 | **accepted / merged PR #10** | `task/mix-007-save-open` | `1462e46` (original `bebaccd`) | commits `0b2c2c6` + `9ffca5c`; revisão xhigh APPROVED em 2 rodadas (reviews/MIX-007.md); F-13/14/15 aceitos comando; full 23-step replay sem overrides |
| MIX-008 | **accepted / merged PR #11** | `task/mix-008-cli-replay` | `ef18cf0` (original `4f32dcb`) | commits `411b8e9` + `5e23507`; revisão xhigh APPROVED em 2 rodadas (reviews/MIX-008.md); F-17 parcial aceito; script `npm run mixer` adicionado pelo lead; R2-F01 LOW latente registrado |
| MIX-009 | **accepted / merged PR #14** | `task/mix-009-mcp-stdio` | `e8185a9` (original `3b43a82`) | commit `71d5add`; revisão xhigh APPROVED sem findings bloqueantes (reviews/MIX-009.md); F-16/F-17 completo aceitos (paridade três drivers); D-M9-1/D-M9-2 aplicados; 4 INFO registrados (F01/F04 corrigidos pelo lead) |
| MIX-010 | **accepted / merged PR #12** | `task/mix-010-browser-editor` | `0414454` (original `4f32dcb`) | commits `5326797` + `d2fde68`; revisão xhigh APPROVED em 2 rodadas (reviews/MIX-010.md); F-18/F-19 aceitos; R2-F01 INFO + flake ZIP (MIX-016) registrados |
| MIX-016 | **accepted / merged PR #13** | `task/mix-016-zip-test-cleanup` | `332402a` | commit `95ecad1` (test-only digest+manifest); revisão xhigh APPROVED zero findings (reviews/MIX-016.md); flake ZIP resolvido, auditoria completa |
| MIX-011 | **accepted / merged PR #16** | `task/mix-011-integration-evidence` | `f460ea3` (original `abbaad3`) | commit `1326845`; revisão xhigh APPROVED (reviews/MIX-011.md); F-20/F-23 aceitos; 4 LOW/INFO lead-owned (D8+ suplementos, link-check command, CI YAML guard) |
| MIX-013 | **accepted / merged PR #15** | `task/mix-013-bridge-spike` | `53c55cc` (original `abbaad3`) | commit `b1201ad`; revisão security xhigh APPROVED (reviews/MIX-013.md); F-21 êxito parcial evidenciado; ADR-007 ratificado; F01/F02 débito productionization |
| MIX-014 | **accepted — v0.1 VERIFIED-WITH-CAVEATS** | main (read-only) | `16a1b09` | release-verifier-mix014 (qwen4-max xhigh) reproduziu F-01..F-23 no HEAD; F-24 verified-with-caveats (reviews/MIX-014.md); lead corrigiu F01/F02/F03 antes do marking; link check 241+84/0; roadmap v0.1 verified-with-caveats |
| MIX-012 | **accepted / merged PR #5** | `task/mix-012-half-edge-spike` | `ad6d0dc` | commits `7469cb0` + `905f6a3`; revisão xhigh APPROVED em 2 rodadas (reviews/MIX-012.md); ADR-002 **accepted**; F-22 aceito; devDependency retida |
| MIX-004 prep | completed — ADR-003 accepted | main (read-only) | — | architect-mix004 (qwen4-max xhigh); ADR-003 + resoluções G1–G12 persistidas |

## Worktrees
- `/home/raillen/Documentos/Projetos/mixer3d-mix003` — MIX-003.
- `/home/raillen/Documentos/Projetos/mixer3d-mix012` — MIX-012.
- `/home/raillen/Documentos/Projetos/mixer3d-mix015` — MIX-015.
- `/home/raillen/Documentos/Projetos/mixer3d-mix004` — MIX-004.
- `/home/raillen/Documentos/Projetos/mixer3d-mix005` — MIX-005.
- `/home/raillen/Documentos/Projetos/mixer3d-mix006` — MIX-006.
- `/home/raillen/Documentos/Projetos/mixer3d-mix007` — MIX-007.
- `/home/raillen/Documentos/Projetos/mixer3d-mix008` — MIX-008.
- `/home/raillen/Documentos/Projetos/mixer3d-mix010` — MIX-010.
- `/home/raillen/Documentos/Projetos/mixer3d-mix009` — MIX-009.
- `/home/raillen/Documentos/Projetos/mixer3d-mix016` — MIX-016.
- `/home/raillen/Documentos/Projetos/mixer3d-mix011` — MIX-011.
- `/home/raillen/Documentos/Projetos/mixer3d-mix013` — MIX-013.
- Checkout principal: `/home/raillen/Documentos/Projetos/mixer3d` (main; docs de orquestração e revisões).

## Interpretações MIX-003 ratificadas pelo orquestrador (2026-12-02)
- `dirty=true` sem checkpoint é semântica derivada documentada; `DocumentSnapshot` mantém shape `{document, revision}` (D4). Cálculo de dirty por digest pertence à camada application/storage (MIX-005/007).
- `sanitizeSelection` mantém `activeElementIdentifier` quando o objeto existe, mesmo fora da seleção; a regra "active ∈ selection" será imposta pelo comando `selection.set` em MIX-006. Sem dedup na sanitize (unicidade é do comando em MIX-006).
- `document-structure.ts` com 303 linhas (>300): justificativa de coesão aceita provisoriamente, sujeita à avaliação do reviewer independente.

## Dependências e próximas tarefas
- MIX-004 (registry) depende de MIX-003 aceito; MIX-005 depende de 004; MIX-006/007 dependem de 005 (paralelizáveis); MIX-008 depende de 006+007; MIX-009 de 008; MIX-010 de 006+007; MIX-011 de 009+010; MIX-013 de 009+010; MIX-014 de 011+012+013.
- Concorrência de implementações limitada a 2 (MIX-003 + MIX-012, write scopes disjuntos).

## Regras de integração vigentes
- Implementers não editam changelog/roadmap/README/índices/configs compartilhados (exceção MIX-012: include em tsconfig.node.json e devDependency opcional verificada). Lead consolida documentação de estado na integração.
- PR por tarefa; merge somente após gate (testes + revisão Qwen4-Max XHigh APPROVED no commit exato); sem force push; integrar sequencialmente e reexecutar testes após integração.
- Após merges, reconciliar contagens de testes e menções cruzadas em `docs/01-engine/geometry.md` e `document.md` (cada branch reporta contagens locais; integração muda os totais).
- package.json/lockfile compartilhado entre MIX-012 (devDep spike) e MIX-004 (dep validador): mergear MIX-012 antes; se main avançar, rebase local da branch MIX-004 antes do push + `npm install` para reconciliar lockfile + reexecutar check; revisão cobre o commit final.
- **Ownership MIX-007 fase 2 (sequencial, MIX-006 já merged):** dono de `src/application/commands/handlers/project-save|open.ts`, `src/application/transactions/command-dispatcher.ts` (lifecycle extension), `mutation-handler.ts`, `command-registry.ts` (bindings), `src/infrastructure/storage/**` (F01 doc/test), testes integration/unit, docs command-system/local-first/ADR-005. Sem concorrência (única implementação ativa). Rebase sobre main antes do push se main avançar.
- **Ownership MIX-008 × MIX-010 (paralelo):** MIX-008 dono de `src/automation/cli/**`, `src/entries/node.ts`, `tests/integration/cli-*`, `docs/02-automation/command-system.md` (seção CLI); MIX-010 dono de `src/entries/browser.ts`, `src/interface/**`, `src/rendering/**`, browser storage adapter (`src/infrastructure/storage/browser-*` + sha256-port extensão), testes e2e/visual/a11y, `docs/03-experience/interface-accessibility-learning.md`, package devDeps de teste. Disjuntos. Nenhum altera `src/application/**` (dispatcher/registry) sem escalar. Integração: MIX-008 antes de MIX-010 se ambos prontos; rebase se main avançar. MIX-010 deve escalar a questão da porta Sha256 sync vs WebCrypto async antes de mudar interfaces compartilhadas.

## Bloqueios e pendências
- **Bloqueio de modelo obrigatório (v0.2+):** `qwen-gmail/qwen4-max` bloqueado pela configuração atual de seleção de modelos de subagentes (`Error: LLM provider "qwen-gmail" is not allowed by the current subagent model selection setting`); apenas `nine-router/gemini-only` disponível. Regra proíbe substituir Qwen4-Max silenciosamente; decomposição v0.2 (`architect-v02`) pausada aguardando decisão do usuário.
- CI não publicado: token sem escopo `workflow` (intervenção humana necessária para publicar workflow).
- Validação em GPU/hardware real pendente.
- Licença do código próprio pendente (decisão humana).
- DeepSeek V4.1 Flash indisponível como provider (desvio registrado, não bloqueante).

## Decisões pendentes
- ADR-003 **aceito** (2026-12-02): `@cfworker/json-schema@4.1.7` aprovado para MIX-004; instalação somente na execução, após aceite de MIX-003. Envelope schema corrigido (G9: `$ref` diagnostic + `required:["status"]` no if).
- **D-M4-1a ratificado** (2026-12-02): bundle do meta-schema 2020-12 substitui `{"$dynamicRef":"#meta"}` por `{"$ref":"<root $id>"}` (cfworker 4.1.7 ignora `$dynamicRef` silenciosamente; equivalência válida somente com bundle como root de validação). Condições: teste de controle permanente anti-vacuidade, proveniência completa (sha256/regras/argumento), constraint root-only documentada, schemas do contrato não podem usar `$dynamicRef` até reavaliação do validador. Achado adicional: 4.1.7 asserta formats uri/uri-reference/regex por default.
- MIX-005: limites de history/dedup com defaults propostos em ADR-003; fixar em ADR próprio na liberação do pacote.
- **ADR-004 aceito** (2026-12-02): limites vinculantes de history (64 MiB canônicos + 10.000 entradas; overflow RESOURCE_LIMIT + NEEDS_CONFIRMATION), dedup (1.024 entradas E 4 MiB, LRU, por geração, auth antes do cache, fingerprint canonicalJson) e request (256 KiB antes de parse). Gate de medição do byte cost obrigatório no handoff de MIX-005.
- **ADR-005 aceito** (2026-12-02): fflate (MIT, zero transitivos) para codec ZIP nativo; versão exata pinada na execução de MIX-007 com gates (npm view license/deps, audit, bundle delta, guarda). SHA-256 por porta injetada (Node crypto / WebCrypto futuro / memory teste).
- **D-M10-1 aprovado** (2026-12-02): browser SHA-256 sync via `js-sha256@1.1.0` (MIT, zero transitivos, verificado npm view) — WebCrypto async-only incompatível com porta sync + contentDirty sync; adapter browser satisfaz interface existente sem mudar dispatcher/codec/Node/CLI. Runtime dep autorizada (scope package estendido). Gates: testes diferenciais vs node:crypto, audit, licença, bundle delta, guarda. Nota registrada no ADR-005. Alternativa A (pure-TS) rejeitada por reinventar algoritmo especializado.
- **D-M10-2 aprovado** (2026-12-02): exceção MPL-2.0 para `axe-core` + `@axe-core/playwright` como **devDependencies ONLY** (test tooling a11y, nunca bundled/distribuído; copyleft file-level, não GPL; não obriga o código próprio; compatível com licença de produto pendente). F-19 exige axe + manual. Condições: pins exatos, nunca em src/bundle (dist grep 0 + guarda), licença/proveniência registrada, audit 0, scan de licença nota entradas MPL dev. Allowlist MIT/Apache/BSD estendida para dev-only test tooling sob esta exceção.
- **D-M8-1 ratificado e verificado** (2026-12-02): item JSON-import-attributes diferido de MIX-004 resolvido no entry Node — arquivos owned usam `with {type:"json"}`; imports JSON attribute-less de src/application tratados por hook sync `node:module registerHooks({load})` WHITELIST das 3 URLs de contrato + guard `importAttributes?.type` + nextLoad fallthrough (correção F01/F02). Reviewer XHigh APPROVED (crash CJS latente resolvido, scope restrito, null-prototype F03); MIX-008 merged PR #11. R2-F01 (CJS require de JSON whitelisted → SyntaxError, non-shipped) registrado como débito LOW.
- **D-M10-3 autorizado** (2026-12-02): exceção de config para MIX-010 — `.prettierignore` adiciona `tests/**/artifacts/` (evidência gerada axe/Playwright não é format-gated; consistente com ignore de package-lock.json/docs). Corrige gate failure pós-rebase (prettier em 4 artefatos axe) e torna o check robusto à regeneração por e2e. Única mudança de config além de package.json.
- **ADR-006 aceito** (2026-12-02): SDK MCP `@modelcontextprotocol/sdk@1.32.2` exato (MIT), low-level Server + StdioServerTransport, sem zod/ajv diretos (cfworker validator override), 8 tools, entry mcp.ts separado, grants host read-only default, stdio only. G1–G10 ratificados. Paridade F-17 full via InMemoryTransport.createLinkedPair() + smoke stdio subprocess (getSummary sem digest → harness readState). package.json/lock compartilhado com MIX-010 → integração sequencial + rebase + npm install reconcile.
- **D-M9-1 autorizado** (2026-12-02): exceção de config para MIX-009 (espelha D-M7-2) — `tsconfig.browser.json` exclude estendido para `src/entries/mcp.ts`, `src/automation/host/**/*.ts`, `src/automation/mcp/**/*.ts` (módulos inerentemente Node-only: node builtins + SDK stdio). kind-gate.ts permanece incluído (puro/browser-safe); automation/cli/* incluído (isomórfico). tsconfig.node.json inalterado. Não é enfraquecimento — tratamento de fronteira correto, complementa a guarda vite (dist grep SDK/node 0). Documentar em mcp.md.
- **D-M9-2 autorizado** (2026-12-02): 6 `eslint-disable-next-line @typescript-eslint/no-deprecated` escopados + justificados (cada um cita ADR-006) nas referências ao `Server` low-level do SDK. Conflito genuíno: SDK 1.32.2 depreca Server em favor de McpServer (zod-typed), mas ADR-006 §Decisão 2-3 MANDATA low-level Server para preservar autoridade única de schema (McpServer = segunda autoridade, rejeitado). Supressão JUSTIFICADA (AGENTS §3 proíbe injustificadas), targeted, documentada — não disable global, não enfraquecimento de teste, não esconde erro real. SDK pinado exato; depreciação registrada como débito forward-compat (upgrade re-verifica Server + paridade). 4 erros de lint genuínos corrigidos na raiz (sem supressão).
- **D-M7-2 autorizado** (2026-12-02): extensão de config para MIX-007 fase 1 — `tsconfig.browser.json` exclude `src/infrastructure/storage/node-*.ts` + `tsconfig.node.json` include `src/infrastructure/storage/**/*.ts` (padrão node.ts; svelte-check type-checa todo src/**/*.ts sem node types). Condições: só node-*.ts são Node-only; codec/ports/memory isomorfos no projeto browser; node builtins fora do bundle (dist grep 0 + guarda); sem triple-slash reference; documentar em local-first.md. fflate 0.8.3 pinado, audit 0.

## Débitos técnicos registrados (não bloqueantes)
- MIX-002-R2-F01/R2-F02: **resolvidos** por MIX-015 (merged PR #4). R2-F03 (`-0`): **resolvido** por MIX-003 (canonicalJson + teste).
- MIX-003-F01 (LOW): validate-then-copy double read para getters/Proxy vivos; fora da fronteira JSON. Gatilho: corrigir (snapshot-once) antes de validação consumir objetos vivos — reavaliar na liberação de MIX-007.
- MIX-003-F04 (INFORMATIONAL): `createEmptySession` sem guard de `sessionIdentifier`; candidatar em tarefa de sessão futura (MIX-006).
- MIX-007-F01 (LOW): completude de container ZIP (EOCD/central directory não exigidos pelo streaming fflate; trailing garbage aceito) — sem escape de segurança/conteúdo fully validated. D-M7-3: documentar limitação + teste de comportamento na fase 2; checagem de magic EOCD não adotada (risco de falso-reject + tensão com ADR-005).
- MIX-007-F02 (INFO, engine-level): lone-surrogate strings passam `isSchemaText` (type/length only); roundtrip storage estável. Gatilho: antes de consumidor codificar strings fora de JSON.stringify (TextEncoder raw no browser, MIX-010). Território MIX-003.
- Canonicalizador D2 genérico em 2 cópias documentadas (application/transactions + infrastructure/manifest); refactor futuro autorizado para engine (infrastructure ↛ application).
- MIX-004 review: census guard anti-`$dynamicRef`/`$dynamicAnchor` nos schemas de contrato → **atribuído a MIX-005** (teste contratual). Cap 256 KiB/safe-integer no transporte → MIX-005 (ADR-004). Import attributes Node → MIX-008. Orçamento numérico de bundle → fixar após MIX-010 (primeira integração real ao grafo browser).
- **Flaky test bytes ZIP (MIX-007 fase 2, pré-existente):** `save-open-commands.test.ts` F-14 compara bytes ZIP brutos re-encodados na assertion; fflate DOS mod-time 2s → flake intermitente; viola storage-and-security.md "não exigir ZIP bytes determinísticos". **MIX-016** criado para corrigir (digest+manifest). Flag honesto do implementer-mix010; não bloqueia MIX-010.
- MIX-010-F01/F02/F03: **resolvidos** por d2fde68 (correção); R2-F01 MIX-008 (CJS require whitelisted JSON, non-shipped) e F03/F04 harness frozen: débitos LOW registrados.
- Aviso de chunk >500 kB (Three.js bootstrap) sem meta de performance; CI não publicado; GPU real pendente.

## Próxima ação executável
1. **v0.4 fechada como `implemented` (MIX-018 + MIX-019 + MIX-020 + MIX-021, 2026-12-05).** Kernel half-edge, Document v2 com malha editável, triangulação planar por ear-clipping, operadores `mesh.*` completos (`extrudeFaces`, `insetFaces`, `bevelEdges`, `loopCut`, `bridge`, `mergeVertices`, `deleteElements`, `splitFace`, `getTopology`), snap/workplane (`snap.get/configure/findCandidate`, `workplane.set`), sub-seleção no viewport (`vertex`/`edge`/`face`), feedback localizável/remediação explícita no Geometry Doctor e painel `mesh-panel.svelte` entregues. Próximo passo de produto: **v0.3 (Reference Studio)** conforme prioridade `v0.2 → v0.4 → v0.3` do proprietário. Revisão independente de v0.2 e v0.4 permanece NOT RUN (desvio autorizado; não marcar `verified`).
2. Não pull-forward: half-edge in-place patching (otimizar somente sob evidência de volume); bridge productionization (task própria, ADR-007 follow-ups); SDK upgrade (re-verificar Server deprecated + gate próprio + paridade).
3. Human-needed blocks registrados (não bloqueiam o goal nem o aceite interno): licença de projeto; CI workflow publication (gh auth refresh -s workflow); GPU real; NVDA/Orca; FSA picker real; Lighthouse/WCAG; Firefox/WebKit; IDE real; leak/load corpus.
4. Honrar debt triggers: snapshot-once antes de validação consumir objetos vivos; lone-surrogate antes de TextEncoder crudo; in-flight dedup coalescing se transportes concorrentes; bridge F01/F02 na productionization.
5. Atualizar roadmap/changelog/índices a cada integração; manter checkpoint.

## Retomada — 2026-12-04
- **Desvio de modelo:** `qwen-gmail/qwen4-max` não está disponível. O proprietário mandou prosseguir; a v0.2 foi implementada e aceita pelo proprietário em sessão única, **sem revisão independente**. Nenhuma versão passa a verified sem ela.
- **Git:** as branches `task/*` e os worktrees listados acima foram removidos após conferência de integração; resta `main` (base `f17e0df`, v0.2 commitada em 2026-12-04).
- **Ordem:** v0.4 → v0.3 (v0.2 fechada como `implemented`).
- **Estado:** MIX-017 fechada — `npm run check` exit 0 (57 arquivos/690 testes), `npm run test:e2e` 13 passed, uma falha intermitente pré-existente de save/open observada uma vez e não reproduzida. Política de clique repetido em `src/editor/sessions/pick-policy.ts` (ciclo entre sobrepostos; Shift/Ctrl não cicla). MIX-018 fechada — kernel half-edge em `src/engine/geometry/editable-mesh/`, typecheck exit 0 e 27 testes verdes nos arquivos tocados.
- **Próxima ação:** MIX-019 — integrar `EditableMesh` ao documento `schemaVersion: 2` (migração v1→v2, storage v1/v2, validação, triangulação para o renderer) com ADR do bump; depois MIX-020 (operadores `mesh.*` e Geometry Doctor).

## Retomada — 2026-12-05
- **MIX-019 implementada** em `main` (baseline `6db4631`), sem revisão independente.
- **MIX-020 implementada** (`implemented`, revisão independente NOT RUN): triangulação planar por ear-clipping em `triangulate-polygon.ts` compartilhada entre `mesh-evaluation.ts` e `rendering/scene-sync.ts`; operadores `extrudeFaces`, `insetFaces`, `mergeVertices`, `deleteElements`, `splitFace`, query `mesh.getTopology` e Geometry Doctor (`diagnoseEditableMesh` + `geometry.validate`); catálogo ampliado para 29 descriptors; painel `mesh-panel.svelte` e exibição de achados em `diagnostics-panel.svelte`.
- **MIX-021 implementada** (`implemented`, revisão independente NOT RUN — fecha o escopo operacional v0.4): operadores `mesh.bevelEdges`, `mesh.loopCut`, `mesh.bridge`, infraestrutura espacial de snap e plano de trabalho (`spatial-snap.ts`, `spatial-session.ts`, `snap.get`, `snap.configure`, `snap.findCandidate`, `workplane.set`), catálogo canônico em **36 descriptors (25 commands, 11 queries)**, projeção/seleção de sub-objetos no viewport (`sub-object-projection.ts`, overlays Three.js de vértices/arestas/faces + workplane grid + badge de snap), remediação explícita (`Enquadrar alvo` e `Corrigir` com 1 Undo) em `diagnostics-panel.svelte` e controles no `mesh-panel.svelte`.
- **Gate MIX-021:** `npm run typecheck`, `npm run lint`, `npm run format:check` e `npm run build` exit 0; `npx vitest run` **61 arquivos/775 testes passed** (2 skipped; 4 falhas estritamente de ambiente container: Chromium headless ausente em `bridge-browser`, timeout `169.254.x` em `bridge-security`, `uid 0` permitindo escrita `0o500` em `storage-ports` e `save-open-commands`); `npm run test:e2e` BLOCKED (binário Chromium ausente).
- **Próxima ação:** avançar para **v0.3 (Reference Studio)** conforme prioridade do proprietário e executar revisão independente quando modelo autorizado estiver disponível.
