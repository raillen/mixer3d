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
- PR #1 (MIX-001) merged `f0eca2b`; PR #2 (MIX-002) merged `ad6d0dc`; PR #3 (MIX-003) merged `69b7d9f`; PR #4 (MIX-015) merged `f1ea1ea`; PR #5 (MIX-012) merged `8422f91`. Main local sincronizada; `npm ci` + `npm run check` pós-integração exit 0 (13 arquivos/120 testes).
- MIX-001: accepted com ressalvas (CI, GPU real). MIX-002: **accepted** — verificação independente pós-merge APPROVED ([reviews/MIX-002.md](reviews/MIX-002.md), diff `1df4a4a..a851268`, qwen4-max xhigh).

## Tarefas em andamento
| ID | Estado | Branch | Baseline | Responsável |
|---|---|---|---|---|
| MIX-002 review | completed — APPROVED | main (read-only) | `1df4a4a..a851268` | reviewer-mix002 (qwen4-max xhigh); relatório em reviews/MIX-002.md |
| MIX-003 | **accepted / merged PR #3** | `task/mix-003-document` | `ad6d0dc` | commit `97eebe2`; revisão xhigh APPROVED (reviews/MIX-003.md); F-04 aceito |
| MIX-015 | **accepted / merged PR #4** | `task/mix-015-mathematics-cleanup` | `d91ddd1` | commit `b0bd7c3`; revisão xhigh APPROVED, zero findings (reviews/MIX-015.md) |
| MIX-004 | implemented + rebased — revisão independente em curso | `task/mix-004-command-registry` | `6381518` (original `f1ea1ea`) | commit rebased `c4069e7` (24 arquivos, 165 testes novos); npm ci + check exit 0 pós-rebase (20 arquivos/285 testes); reviewer-mix004 (xhigh) em curso |
| MIX-012 | **accepted / merged PR #5** | `task/mix-012-half-edge-spike` | `ad6d0dc` | commits `7469cb0` + `905f6a3`; revisão xhigh APPROVED em 2 rodadas (reviews/MIX-012.md); ADR-002 **accepted**; F-22 aceito; devDependency retida |
| MIX-004 prep | completed — ADR-003 accepted | main (read-only) | — | architect-mix004 (qwen4-max xhigh); ADR-003 + resoluções G1–G12 persistidas |

## Worktrees
- `/home/raillen/Documentos/Projetos/mixer3d-mix003` — MIX-003.
- `/home/raillen/Documentos/Projetos/mixer3d-mix012` — MIX-012.
- `/home/raillen/Documentos/Projetos/mixer3d-mix015` — MIX-015.
- `/home/raillen/Documentos/Projetos/mixer3d-mix004` — MIX-004.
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

## Bloqueios e pendências
- CI não publicado: token sem escopo `workflow` (intervenção humana necessária para publicar workflow).
- Validação em GPU/hardware real pendente.
- Licença do código próprio pendente (decisão humana).
- DeepSeek V4.1 Flash indisponível como provider (desvio registrado, não bloqueante).

## Decisões pendentes
- ADR-003 **aceito** (2026-12-02): `@cfworker/json-schema@4.1.7` aprovado para MIX-004; instalação somente na execução, após aceite de MIX-003. Envelope schema corrigido (G9: `$ref` diagnostic + `required:["status"]` no if).
- **D-M4-1a ratificado** (2026-12-02): bundle do meta-schema 2020-12 substitui `{"$dynamicRef":"#meta"}` por `{"$ref":"<root $id>"}` (cfworker 4.1.7 ignora `$dynamicRef` silenciosamente; equivalência válida somente com bundle como root de validação). Condições: teste de controle permanente anti-vacuidade, proveniência completa (sha256/regras/argumento), constraint root-only documentada, schemas do contrato não podem usar `$dynamicRef` até reavaliação do validador. Achado adicional: 4.1.7 asserta formats uri/uri-reference/regex por default.
- MIX-005: limites de history/dedup com defaults propostos em ADR-003; fixar em ADR próprio na liberação do pacote.

## Débitos técnicos registrados (não bloqueantes)
- MIX-002-R2-F01/R2-F02: **resolvidos** por MIX-015 (merged PR #4). R2-F03 (`-0`): **resolvido** por MIX-003 (canonicalJson + teste).
- MIX-003-F01 (LOW): validate-then-copy double read para getters/Proxy vivos; fora da fronteira JSON. Gatilho: corrigir (snapshot-once) antes de validação consumir objetos vivos — reavaliar na liberação de MIX-007.
- MIX-003-F04 (INFORMATIONAL): `createEmptySession` sem guard de `sessionIdentifier`; candidatar em tarefa de sessão futura (MIX-006).
- Aviso de chunk >500 kB (Three.js bootstrap) sem meta de performance; CI não publicado; GPU real pendente.

## Próxima ação executável
1. Coletar handoff de implementer-mix004 → revisão independente xhigh → correções → rebase local (main avançou com PR #5; package.json/lock compartilhados) + `npm install`/`npm ci` + reexecutar check → PR/merge → check pós-integração.
2. Liberar MIX-005 (writer/history; fixar limites em ADR próprio conforme defaults do ADR-003) e seguir DAG: MIX-006/007 paralelos após 005.
3. Atualizar roadmap/changelog/índices a cada integração; manter checkpoint.
