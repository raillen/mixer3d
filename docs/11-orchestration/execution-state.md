# Execution state — checkpoint operacional de retomada

Atualizado: 2026-12-02 pelo orquestrador lead (DSH 0.2.3-alpha.3). Autoridade de status de produto: [roadmap.md](../../roadmap.md). Este arquivo é somente checkpoint operacional; ao retomar, confrontar com o estado real do Git antes de alterar qualquer coisa.

## Meta persistente
- Goal DSH: `goal-1b6a5061-1926-4470-b5de-12ddc3178743`, armado, `maxGoalRounds` 100.
- Objetivo: concluir integralmente o roadmap v0.1→v1.4 com ciclo seleção→contratos→implementação→testes→revisão independente Qwen4-Max XHigh→correção→docs→gate→integração, sem encerrar após tarefas/versões intermediárias.

## Modelos e delegação (verificados nesta instalação)
- Provider de subagentes autorizado: `qwen-gmail`; modelo `qwen4-max`; reasoning efforts: off/low/high/xhigh.
- DeepSeek V4.1 Flash 1017 NÃO disponível como provider de subagentes. Desvio registrado: Implementer/Tester/Docs usam `qwen4-max` effort high; Architect/Independent Reviewer/Release Verifier usam `qwen4-max` effort xhigh (requisito obrigatório atendido). Lead: modelo da sessão raiz.
- Continuação automática de goal rounds: habilitada (goal armado).

## Estado Git reconciliado (2026-12-02)
- PR #1 (MIX-001) merged `f0eca2b`; PR #2 (MIX-002) merged `ad6d0dc`; PR #3 (MIX-003) merged `69b7d9f`; PR #4 (MIX-015) merged `f1ea1ea`; PR #5 (MIX-012) merged `8422f91`; PR #6 (MIX-004) merged `62fcadb`; PR #7 (MIX-005) merged `4120e9f`; PR #8 (MIX-007 fase 1) merged `10d0b31`; PR #9 (MIX-006) merged `bebaccd`. Main local sincronizada; `npm ci` + `npm run check` pós-integração exit 0 (33 arquivos/448 testes).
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
| MIX-007 fase 2 | implemented + rebased — revisão independente em curso | `task/mix-007-save-open` | `1462e46` (original `bebaccd`) | commit rebased `0b2c2c6` (14 arquivos, 37 testes novos); check exit 0 (37 arquivos/485 testes); full 23-step replay ALL PASS sem overrides; reviewer-mix007-p2 (xhigh) em curso — foco em dirty semantics (proxy revision vs contrato content-digest), async dispatch, lifecycle |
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

## Bloqueios e pendências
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
- **D-M7-2 autorizado** (2026-12-02): extensão de config para MIX-007 fase 1 — `tsconfig.browser.json` exclude `src/infrastructure/storage/node-*.ts` + `tsconfig.node.json` include `src/infrastructure/storage/**/*.ts` (padrão node.ts; svelte-check type-checa todo src/**/*.ts sem node types). Condições: só node-*.ts são Node-only; codec/ports/memory isomorfos no projeto browser; node builtins fora do bundle (dist grep 0 + guarda); sem triple-slash reference; documentar em local-first.md. fflate 0.8.3 pinado, audit 0.

## Débitos técnicos registrados (não bloqueantes)
- MIX-002-R2-F01/R2-F02: **resolvidos** por MIX-015 (merged PR #4). R2-F03 (`-0`): **resolvido** por MIX-003 (canonicalJson + teste).
- MIX-003-F01 (LOW): validate-then-copy double read para getters/Proxy vivos; fora da fronteira JSON. Gatilho: corrigir (snapshot-once) antes de validação consumir objetos vivos — reavaliar na liberação de MIX-007.
- MIX-003-F04 (INFORMATIONAL): `createEmptySession` sem guard de `sessionIdentifier`; candidatar em tarefa de sessão futura (MIX-006).
- MIX-007-F01 (LOW): completude de container ZIP (EOCD/central directory não exigidos pelo streaming fflate; trailing garbage aceito) — sem escape de segurança/conteúdo fully validated. D-M7-3: documentar limitação + teste de comportamento na fase 2; checagem de magic EOCD não adotada (risco de falso-reject + tensão com ADR-005).
- MIX-007-F02 (INFO, engine-level): lone-surrogate strings passam `isSchemaText` (type/length only); roundtrip storage estável. Gatilho: antes de consumidor codificar strings fora de JSON.stringify (TextEncoder raw no browser, MIX-010). Território MIX-003.
- Canonicalizador D2 genérico em 2 cópias documentadas (application/transactions + infrastructure/manifest); refactor futuro autorizado para engine (infrastructure ↛ application).
- MIX-004 review: census guard anti-`$dynamicRef`/`$dynamicAnchor` nos schemas de contrato → **atribuído a MIX-005** (teste contratual). Cap 256 KiB/safe-integer no transporte → MIX-005 (ADR-004). Import attributes Node → MIX-008. Orçamento numérico de bundle → fixar após MIX-010 (primeira integração real ao grafo browser).
- Aviso de chunk >500 kB (Three.js bootstrap) sem meta de performance; CI não publicado; GPU real pendente.

## Próxima ação executável
1. Coletar handoff de implementer-mix007-p2 (save/open + full replay) → revisão independente xhigh → correções → rebase se main avançou → PR/merge → check pós-integração → F-13/14/15 aceitos.
2. Após 006+007 completos: liberar MIX-008 (CLI replay) e MIX-010 (browser shell) em paralelo (write scopes disjuntos); MIX-009 (MCP) após 008.
3. Seguir DAG: 011 (integração/a11y/security/perf) após 009+010; 013 (bridge spike) após 009+010; 014 gate v0.1 com Release Verifier Qwen4-Max XHigh.
4. Atualizar roadmap/changelog/índices a cada integração; manter checkpoint.
