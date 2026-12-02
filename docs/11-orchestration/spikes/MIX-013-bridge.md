# MIX-013 — Spike: bridge local interativo (viabilidade)

- **Estado:** spike executado; conclusão **êxito parcial com ressalvas (partial-with-caveats)**. ADR-007 draft entregue como texto no handoff (lead ratifica/persiste).
- **Natureza:** SPIKE isolado de viabilidade — NÃO é bridge de produção; nada integrado nem anunciado. stdio (MIX-009, accepted) permanece o único transporte MCP anunciado.
- **Baseline:** `abbaad3` (main). Branch `task/mix-013-bridge-spike`; worktree `mixer3d-mix013`.
- **Ambiente real:** Linux 7.2.6-76070206-generic, Node v26.13.0, npm 11.20.0, Chromium 159.0.8154.6 headless (Playwright 1.65.2), SDK `@modelcontextprotocol/sdk@1.32.2` (pin existente, sem dependências novas).
- **Write scope respeitado:** `experiments/bridge/**`, `tests/bridge/**`, este relatório. Nenhum `src/**` de produção alterado.

## Abordagem

Reuso integral do modelo MIX-009 (ADR-006): `composeMcpDispatcher` + `createMcpServer` com os mesmos ports do CLI; grants do host fora do payload; auth-before-cache e cache generation-scoped permanecem autoridade do dispatcher canônico. O spike acrescenta apenas a camada de transporte:

1. **Loopback-only:** `node:http` com `listen(0, "127.0.0.1")` (porta efêmera; nunca `0.0.0.0`/`::`).
2. **Gate próprio em TODA rota, ANTES do transporte** (`experiments/bridge/bridge-request-gate.ts`, funções puras): allowlist exata de Host (`127.0.0.1:porta`, `localhost:porta`) e Origin (`http://127.0.0.1:porta`, `http://localhost:porta`); Origin ausente permitido (clientes não-browser); headers duplicados: sob Node, Host/Authorization apresentam-se como primeiro valor (string) e Origin como comma-joined — evil-first Host → 403, Origin duplicado (joined) → 403; os branches Array.isArray são dead-code defensivo sob Node (NÃO bypass: mesmo valor Node-parsed consumido por gate e transporte, sem proxy; valid-first ainda exige token efêmero). Re-verificar em upgrade/proxy (ADR-007 F01). A proteção DNS-rebinding embutida do SDK (`enableDnsRebindingProtection`/`allowedHosts`/`allowedOrigins`) está marcada **deprecated em 1.32.2** (vendor recomenda middleware externo) — o gate próprio é a autoridade, não o SDK.
3. **Token por handshake:** `crypto.randomBytes(32)` hex (64 chars), entregue somente ao host no pareamento; transporte exclusivamente via `Authorization: Bearer`; qualquer query string no endpoint é rejeitada; formato estrito validado na fronteira; nunca em log/URL/response (assertions de higiene).
4. **Pairing escopado à geração:** cada pareamento registra a geração do documento no consentimento; `project.create`/`project.open` avançam a geração e invalidam o pairing (403); re-pareamento consentido necessário. Uma conexão/pairing = uma identidade (modelo MIX-009).
5. **Revogação em duas camadas:** grant store mutável do host (remove identidade → dispatcher nega inclusive output cacheado, auth-before-cache) e revogação do pairing (token morto no HTTP + identidade removida).
6. **Sessão encerrada:** `closeSession()` nega todo request do bridge e impede novos pairings.
7. **Sem CORS:** nenhum `Access-Control-Allow-Origin` emitido em nenhuma resposta; preflight `OPTIONS` → 403. Validação do browser permanece ativa (contexto Playwright default, nenhuma flag de desativação).
8. **Runner local mesma-origem (fallback):** o MESMO servidor loopback serve a página (`GET /`, HTML estático sem script/token) e o endpoint MCP (`/mcp`) — uma origem só, sem CORS nem mixed content.
9. **Transporte SDK:** `StreamableHTTPServerTransport` stateful por pairing, `enableJsonResponse: true`, `maxRequestBodySize` 1 MiB (espelha G8; cap de envelope 256 KiB do dispatcher permanece autoridade).

## O que foi testado — evidência real (F-21)

Testes novos: `tests/bridge/bridge-security.test.ts` (18 testes) e `tests/bridge/bridge-browser.test.ts` (2 testes). HTTP crudo via `node:http` permite forjar Host/Origin (fetch/undici proíbem esses headers); caminho positivo com cliente SDK real (`StreamableHTTPClientTransport`) e com Chromium headless real.

| Gate | Prova executada | Resultado |
|---|---|---|
| Bind loopback | `bindAddress().address === "127.0.0.1"` | pass |
| Sem exposição externa | conexão TCP às interfaces não-loopback reais `192.168.100.4` e `192.168.240.1` na porta do bridge → recusada (teste aceita ECONNREFUSED/EHOSTUNREACH/ENETUNREACH; probe independente do bind loopback observou `ECONNREFUSED` em ambas) | pass |
| Host forjado (DNS rebinding) | `Host: evil.example` e `Host: 127.0.0.1:1` com token válido → 403 antes do dispatch (geração intacta); página do runner também rejeita Host forjado | pass |
| Origin forjada | `http://evil.example`, `null`, `https://evil.example` → 403; Origin mesma-origem aceita; Origin ausente (SDK) aceita | pass |
| Cross-origin browser real | página em `http://localhost:porta` fetch para `http://127.0.0.1:porta/mcp` (origens distintas) → `TypeError` no Chromium; preflight OPTIONS chegou ao servidor e foi rejeitado 403 (log capturado); nenhum header CORS | pass |
| Sem CORS wildcard | preflight OPTIONS → 403; `access-control-allow-origin` ausente em respostas 200/403 | pass |
| Token escopado | ausente/malformado (`Basic`, `Bearer short`, scheme minúsculo)/desconhecido → 401 sem eco; token em query → 403; formato 64 hex | pass |
| Higiene de token | spy de `console.error` + bodies de responses (incl. rejeições/revogação/sessão fechada): token nunca presente; URL do transporte SDK não contém token | pass |
| Grants herdados | identidade `readOnly`: escrita via bridge → `PERMISSION_DENIED`, `documentRevision: null`, geração intacta | pass |
| Geração (create) | `project.create` applied rev 0 → geração 1 → mesmo pairing 403 "generation"; re-pair consentido funciona; token antigo morto | pass |
| Geração (open) | create → save → open (geração 2) → pairing vigente 403 | pass |
| Revogação auth-before-cache | retry exato do create cacheado (dedup hit) → grants revogados no host → `PERMISSION_DENIED` rev null sem output, geração inalterada (sem reexecução) | pass |
| Revogação de pairing | token → 401; identidade removida do grant store (novo pair falha) | pass |
| Sessão encerrada | todo request → 403 "session closed"; novo pair lança; página estática continua servível (sem autoridade) | pass |
| SDK StreamableHTTP real | `StreamableHTTPClientTransport` + `Client`: initialize negocia `2025-03-26`, `tools/list` = 8 tools, execute create applied rev 0; token somente no header | pass |
| Paridade de modelo | response do bridge deep-equal ao dispatcher direto (mesmos ports/fixture) | pass |
| Runner mesma-origem | Chromium real: página servida pelo bridge em `http://127.0.0.1:porta/` faz initialize + tools/list same-origin sem CORS | pass |

### Comandos e exits (executados neste worktree)

| Comando | Exit | Resultado |
|---|---:|---|
| `npm ci` | 0 | 0 vulnerabilidades; sem dependências novas |
| `npx vitest run tests/bridge/` | 0 | 2 arquivos, 20 testes pass |
| `npm run check` | 0 | typecheck + svelte-check 0 erros/warnings; lint 0; prettier ok; **635 testes / 52 arquivos** (615 baseline preservados + 20 novos); `vite build` ok, guarda browser-only intacta (193 módulos, bundle sem Node/MCP) |

## Conclusão de viabilidade

**Êxito parcial com ressalvas.** O pareamento consentido com sessão web é viável e seguro NESTE ambiente pelas duas vias avaliadas:

1. **SDK StreamableHTTP loopback** com defesas próprias de Host/Origin/token/geração — provado com cliente SDK real e negativos executados.
2. **Runner local mesma-origem** (fallback) — provado com Chromium real: uma origem loopback serve página + bridge, sem CORS/mixed content.

Não é possível declarar viabilidade universal: o acesso de uma sessão web hospedada em **HTTPS público** ao localhost (mixed content / Private Network Access) **não foi testado** (NOT RUN). Para esse cenário o fallback seguro é o runner mesma-origem; o baseline funcional continua sendo MCP stdio (MIX-009). Nenhuma defesa foi contornada de forma insegura; nenhum resultado negativo bloqueou o spike.

## Fallback seguro

1. **MCP stdio MIX-009 (accepted):** baseline funcional, sem porta de rede, identidade/grants do host.
2. **Runner local mesma-origem (provado neste spike):** processo Node local serve UI + endpoint MCP na mesma origem loopback; browser acessa sem cross-origin, sem CORS, sem mixed content.

## Limitações e NOT RUN (classificação honesta)

- **HTTPS público → localhost (mixed content/PNA): NOT RUN** — sem deployment HTTPS público no ambiente; não alegar que site público alcança localhost.
- **GUI real (não-headless): NOT RUN** — somente Chromium headless; headless pass não equivale a gate visual/GUI.
- **DNS rebinding com domínio real resolvendo para 127.0.0.1: não executado** — simulado por Host forjado (a defesa valida exatamente o header que o ataque produz); rebinding real depende de DNS externo, fora do ambiente.
- **Modo SSE/streaming do StreamableHTTP: NOT RUN** — spike usou `enableJsonResponse: true`; streaming SSE não exercitado.
- **WebSocket local:** não avaliado (abordagem sugerida era StreamableHTTP/runner).
- **Rate limit, timeouts por chamada, filas** (modelo alvo em `docs/02-automation/mcp.md`): não implementados no spike; só caps de body (1 MiB transporte / 256 KiB dispatcher).
- **Host config de produção, UI de consentimento real e entrega out-of-band do token à sessão web:** não implementados — harness usa config do fixture (como MIX-009); token entregue em memória pelo harness.
- **Múltiplas abas, PWA, OPFS, migração:** fora do escopo do spike.
- Suite e2e/visual/a11y do Playwright (`test:e2e`) não reexecutada neste spike (fora do write scope; bundle inalterado).

## Riscos

- Processo local com permissões do usuário pode conectar ao loopback (mesma superfície do stdio MIX-009); token/pairing defendem contra ataques cross-origin/browser, não contra malware local — sandbox do host permanece recomendação do contrato.
- Token em memória da página pareada: XSS no runner poderia exfiltrá-lo; runner de produção exige CSP/sanitização (fora do spike; página do spike é estática, sem script).
- Opções deprecated do SDK não são usadas; em upgrade do SDK, re-verificar o gate próprio e a paridade (follow-up ADR-006).
- Revogação é por identidade (modelo MIX-009): revogar um pairing remove grants da identidade para todos os pairings dela — documentado, intencional.

## Arquivos

- `experiments/bridge/bridge-request-gate.ts` — gate puro Host/Origin/Bearer (autoridade própria).
- `experiments/bridge/bridge-host.ts` — host do spike: loopback, pairing store, middleware, transporte SDK, runner mesma-origem, revogação/sessão.
- `tests/bridge/bridge-security.test.ts` — 18 testes F-21 (HTTP crudo + SDK real).
- `tests/bridge/bridge-browser.test.ts` — 2 testes Chromium real (mesma-origem/cross-origin).
- Este relatório. ADR-007: draft em TEXTO no handoff (lead persiste).
