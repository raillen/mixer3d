# ADR-007 — Bridge loopback local: viabilidade, defesas próprias e fallback (MIX-013 spike)

- **Status:** accepted (orquestrador lead, 2026-12-02). Draft proposto por implementer-mix013 (`qwen-gmail/qwen4-max`, high); revisão security independente XHigh APPROVED ([reviews/MIX-013.md](../reviews/MIX-013.md)). **F-21 aceito como êxito parcial evidenciado.**
- **Data:** 2026-12-02
- **Task:** [MIX-013](../tasks/MIX-013.md) (spike isolado, NÃO integra bridge de produção)
- **Baseline:** `53c55cc`; implementação `b1201ad` (worktree mixer3d-mix013, merged PR #15).

## Contexto

MIX-009 (stdio, ADR-006) accepted é o baseline funcional. Contratos (automation-and-evidence, storage-and-security) exigem bridge live como spike independente com F-21: loopback autenticado, sessão pareada/consentida, Origin/Host validados, token por handshake, pairing escopado à geração, nenhuma exposição remota; se HTTPS público não alcançar localhost com segurança, runner local mesma-origem; não implementar workaround inseguro. SDK pinado 1.32.2 marca suas opções de proteção DNS-rebinding como deprecated (vendor recomenda middleware externo).

## Alternativas

| Opção | Avaliação |
|---|---|
| **A. SDK StreamableHTTP loopback + gate próprio Host/Origin/token** | PROVADA viável com cliente SDK real + negativos executados (18 testes) — escolhida para o spike |
| **B. Runner local mesma-origem** (mesmo servidor loopback serve página + /mcp) | PROVADO com Chromium real; sem CORS/mixed content; fallback seguro |
| C. HTTPS público → localhost direto (mixed content/PNA) | NOT RUN; sem deployment HTTPS público no ambiente; viabilidade universal não declarada; fallback B |
| D. WebSocket local autenticado | não avaliado (fora da abordagem sugerida) |
| E. Confiar na proteção embutida do SDK | REJEITADA: deprecated no pin; gate próprio é a autoridade |
| F. Fechamento negativo do spike | não necessário: defesas provadas com evidência |

## Decisão (spike)

1. A e B são viáveis e seguros NESTE ambiente com defesas próprias; F-21 executado (20 testes, exit 0; reviewer probing independente 59 raw + 7 SDK + 9 browser, 0 falhas). Conclusão: **êxito parcial com ressalvas** (C não testado).
2. Gate próprio (allowlist exata Host/Origin loopback, Bearer 64 hex só via header, query rejeitada, sem CORS, OPTIONS 403) roda em toda rota ANTES do transporte; opções deprecated do SDK não usadas.
3. Herança integral MIX-009: mesmo composeMcpDispatcher/createMcpServer; grants do host fora do payload; auth-before-cache e cache generation-scoped permanecem autoridade; uma conexão/pairing = uma identidade; revogação em duas camadas (grant store por identidade + pairing por token); create/open invalidam pairing; sessão encerrada nega tudo.
4. Bind exclusivo 127.0.0.1 (porta efêmera); cap de body 1 MiB no transporte (G8), cap de envelope 256 KiB do dispatcher permanece autoridade; sem dependências novas; tokens nunca em log/URL/response.
5. Bridge permanece **NÃO integrado/não anunciado**; stdio (MIX-009) é o único transporte anunciado. Produção exige task/aceite próprios: host config real, UI de consentimento, entrega out-of-band do token, rate limit/timeouts/filas, CSP do runner.
6. Fallback seguro: (1) MCP stdio MIX-009; (2) runner local mesma-origem (provado).

## Correção F01 (review security) — comportamento real de headers duplicados sob Node

A claim original "header duplicado (array) rejeitado" é **imprecisa**. Sob o parser HTTP do Node: `Host`/`Authorization` duplicados apresentam-se como o **primeiro valor (string, nunca array)**; `Origin` duplicado como **string comma-joined**. Os branches `Array.isArray` em `singleHeader`/`originHeader` (bridge-host.ts:259-269) são **dead-code defensivo sob Node**. **NÃO é bypass:** gate e transporte SDK consomem o mesmo valor Node-parsed (sem proxy → sem discrepância de smuggling); Host duplicado valid-first significa que o caller já forneceu Host loopback válido, está on-loopback, e **ainda precisa do token efêmero**; evil-first → 403; Origin duplicado (joined) → 403. Todos os padrões de ataque produzidos por browser (Host/Origin forjados únicos) são bloqueados. **Re-verificar em upgrade de SDK/Node ou se um proxy for introduzido.** Se rejeição explícita de duplicatas for desejada, validar multiplicidade de header crudo em vez de confiar num array que o Node nunca produz. (Débito de productionization; o spike permanece aprovado.)

## Consequências

Êxito parcial: pareamento consentido funciona em loopback e mesma-origem; alcance universal a partir de site HTTPS público permanece não provado (NOT RUN). Superfície local igual à do stdio (processo com permissões do usuário alcança loopback) — sandbox do host segue recomendação; token/pairing defendem contra ataques cross-origin/browser, não malware local. Token em memória da página pareada exige CSP/sanitização no runner de produção. Revogação é por identidade (remove grants de todos os pairings dela) — intencional, herdado. Upgrades do SDK re-verificam gate próprio + paridade (ADR-006 follow-up). Suíte preservada: 615 + 20 = 635 (pós-MIX-011: 640), bundle browser inalterado.

## Evidência (executada)

npm ci exit 0; npx vitest run tests/bridge/ exit 0 (20 testes); npm run check exit 0 (635 testes/52 arquivos no baseline do spike; svelte-check 0; build + guarda browser ok). Reviewer independente: probe-raw 59 PASS, probe-sdk 7 PASS, probe-browser 9 PASS (0 falhas); bind loopback recusa conexões em 192.168.100.4/192.168.240.1 (ECONNREFUSED); Chromium 159 headless real mesma-origem OK, cross-origin TypeError + preflight 403 sem ACAO; paridade bridge↔dispatcher deep-equal.

**NOT RUN:** HTTPS público/mixed content/PNA; GUI real; DNS rebinding com domínio real (simulado por Host forjado — a defesa valida o header que o ataque produz); modo SSE/streaming (enableJsonResponse); WebSocket; rate limit/timeouts/filas; host config/consentimento/entrega de token de produção; multi-tab/PWA/OPFS.

## Follow-ups / débito de productionization

1. Se aprovado bridge de produção: task própria com host config real, UI de consentimento, entrega out-of-band do token, rate limit/timeouts/filas, CSP do runner, avaliação SSE, teste mixed-content/PNA em deployment HTTPS real e gate GUI real.
2. F01: corrigir comments dead-code + claim de duplicatas (accuracy); F02: catch-all request sem stderr log → logar erro sanitizado (observability). Ambos LOW, não bloqueantes, registrados para a task de produção.
3. Upgrade SDK: re-verificar opções deprecated/Server low-level + gate próprio + paridade F-16/F-17.
4. Lead persistiu ADR-007 e atualizou matriz F-21/roadmap/changelog no aceite.
