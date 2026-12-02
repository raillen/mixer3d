# MCP, CLI e automação local

## Objetivo
Um agente pode descobrir ferramentas, construir um asset, consultar geometria, validar visual/semanticamente, desfazer, corrigir, exportar e reproduzir bugs sem simular cliques. LLM não é requisito de uso humano. O protocolo oficial MCP é um adaptador, não um segundo motor. SDK TypeScript oficial fixado em `@modelcontextprotocol/sdk@1.32.2` exato (MIT) por [ADR-006](../11-orchestration/decisions/adr-006-mcp-sdk-stdio-architecture.md); ver https://ts.sdk.modelcontextprotocol.io/ e https://modelcontextprotocol.io/specification/.

## Status implementado (MIX-009)
Servidor MCP stdio local **implementado e testado com cliente SDK real** (F-16/F-17). Entry separado `src/entries/mcp.ts` + `npm run agent:mcp`. Low-level `Server` + `StdioServerTransport`; validador `CfWorkerJsonSchemaValidator` via `ServerOptions` (sem zod/ajv diretos no nosso código; autoridade única de schema no pipeline cfworker do dispatcher, ADR-003). Adapter em `src/automation/mcp/` traduz envelopes para o **mesmo** dispatcher/registry da UI/CLI — nenhuma lógica de domínio/auth duplicada. CLI (`npm run mixer`, MIX-008) e MCP compartilham a composição de host (`src/automation/host/`) e a regra de kind gate (`src/automation/kind-gate.ts`).

## Modos
1. Browser/PWA isolado: dispatcher em processo do editor, sem MCP externo obrigatório, sem rede para autoria.
2. Headless local: Node carrega os mesmos pacotes de domínio e adapters de arquivos, CLI e MCP stdio. Não depende de WebGL para comandos de domínio. Render headless opcional por Playwright/browser controlado; não inventar screenshots em Node sem renderer.
3. Sessão interativa: companion local opcional. MCP stdio → bridge loopback autenticada → sessão web explicitamente pareada. Browser inicia conexão aprovada (ex.: WebSocket local autenticado em ambiente permitido); não abrir porta a partir de JS. Validar políticas de mixed content, Private Network Access, HTTPS/WSS e origem por browser/OS; se não funcionar para site HTTPS, fornecer runner local que serve UI e bridge na mesma origem. Não prometer que GitHub Pages acessa localhost universalmente. **Bridge live permanece spike independente (MIX-013+, F-21); não implementado nem anunciado.**
4. Streamable HTTP opcional local; não expor serviço público por default; usar transporte oficial e segurança de Origin/Host. SSE legado não é baseline. **Não implementado; stdio é o único transporte anunciado.**

```mermaid
flowchart LR
 A[LLM host / IDE] -->|MCP stdio| B[Local MCP server]
 B --> C{Target}
 C -->|headless| D[Dispatcher same domain]
 C -->|paired session| E[Authenticated local bridge]
 E --> F[Browser dispatcher]
 F --> G[Document + renderer]
 D --> H[Explicit local project]
```

## MCP tools implementadas (8)
Somente tools implementadas aparecem na descoberta; job/evidence **não** anunciados (sem implementação). Per-domain tools diferidos (discovery genérica suficiente).

| Tool | inputSchema | Contrato |
|---|---|---|
| mixer_list_commands | `{kind?, offset?, limit?}` | available-only do registry; filtro kind (command/query) + paginação cobrindo os 18; retorna IDs/descrições/capabilities |
| mixer_describe_command | `{identifier}` | schemas canônicos do descriptor (input/output), capabilities, availability, undoPolicy, exemplos |
| mixer_execute_command | envelope canônico `$defs/request` | command (mutação); kind gate barra descriptor de query |
| mixer_query | envelope canônico `$defs/request` | query read-only; kind gate barra descriptor de command |
| mixer_begin_preview | envelope canônico | traduz `tool.begin`; commandIdentifier fixo conferido |
| mixer_update_preview | envelope canônico | traduz `tool.update` |
| mixer_commit_preview | envelope canônico | traduz `tool.commit` (aplica via dispatcher uma vez, consome token) |
| mixer_cancel_preview | envelope canônico | traduz `tool.cancel` (descarte sem autoral) |

As 6 tools de dispatch recebem o **envelope canônico completo** como `inputSchema` (passa inalterado; sem segunda autoridade). O adapter só acrescenta o gate de kind (regra compartilhada com o CLI) e a rota fixa das preview tools; cap/parse/validação/auth/dedup permanecem autoridade do dispatcher. Discovery é available-only (`registry.listAvailable()`); descriptor de query não passa por execute e vice-versa (read-only não burlável).

**Output:** `structuredContent` = `CommandResponse` completo nas tools de dispatch (projeção de discovery em list/describe) **+ text summary sempre** (compatível com protocolo antigo, G10). Tool annotations não concedem permissões (omitidas). Resources/prompts do catálogo original permanecem propostas não implementadas.

**Erros (G5):** rejeição de negócio → `isError: true` + `structuredContent` canônico + text summary; falha de protocolo (tool desconhecida, params malformados de list/describe) → JSON-RPC error (`McpError`, `ErrorCode.InvalidParams`). `PERMISSION_DENIED` mantém `documentRevision: null` e não divulga output/IDs. Rejeições de adapter (kind gate, rota preview, describe NOT_FOUND) usam o shape canônico do envelope, validado por `validateEnvelopeResponse`; input abusivo cai em fallback `INTERNAL_ERROR` canônico.

## Sessões e autorização (identity/grants)
**Uma conexão stdio = uma identidade de cliente autenticada.** Capabilities/grants são injetados pela composição do host (config confiável), **nunca** de tool arguments/payload. Default read-only (`document.read`); write/save/open são opt-in explícitos do host. No entry v0.1 a config confiável é o host do fixture canônico (mesma composição do CLI replay): a identidade da conexão é selecionada pelo argv do processo (`node src/entries/mcp.ts [client]`, default `readOnly`); `owner` concede os 8 capabilities. O grant store é o mapa `clients` do host — uma referência mutável do lado do host permite **revogação efetiva no próximo dispatch** (auth-before-cache do dispatcher nega inclusive output cacheado; generation-scoped). MIX-009 não adiciona lógica de auth nova: mapeia conexão→identidade e reusa o pipeline canônico.

Storage só via `resourceIdentifier` opaco + grants do host (reusa `granted-storage`); nenhum path livre no envelope, sem shell/eval/filesystem arbitrário. stdout é **protocol-only**; logs/diagnósticos de host vão para stderr. Nada é enviado a LLM sem chamada/consentimento explícito; responses não vazam paths absolutos, stack traces ou segredos. Output de tool é dado, não instrução.

Agent pairing explícito, token aleatório curto de sessão, escopo por documento, concessões separadas para editar/exportar/importar/apagar, revogação/cancelamento, limite de chamadas/memória, timeouts e filas permanecem o modelo alvo do bridge loopback (spike). Bind apenas loopback, validate Host/Origin e token por request, não CORS wildcard; prevenir DNS rebinding/CSRF; nunca token por URL/log. Browser só acessa arquivos com permissão/handles autorizados; headless raiz permitida com canonicalização e proteção path traversal/symlinks. Remote MCP fora do escopo.

## Transporte e protocolo
- **stdio apenas**, newline-delimited JSON-RPC. `StdioServerTransport` com `maxBufferSize` de **1 MiB** (G8; default do SDK é 10 MiB). O cap de envelope de **256 KiB** do dispatcher (`REQUEST_BYTE_CAP`, pré-parse) permanece autoridade: mensagens entre 256 KiB e 1 MiB chegam ao pipeline e são rejeitadas canonicamente (`RESOURCE_LIMIT`); acima de 1 MiB o transporte fecha com erro.
- **Negociação de protocolo:** SDK 1.32.2 suporta `[2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05, 2024-10-07]`; `DEFAULT_NEGOTIATED_PROTOCOL_VERSION = 2025-03-26`. O server ecoa a versão suportada requisitada; versão desconhecida → LATEST. `structuredContent` é 2025-06-18+ → text summary sempre emitido (old-protocol safe). Testado com cliente real e initialize crudo.
- **Lifetime (G7):** o dispatcher vive pela lifetime da conexão; create/open avançam a geração; reconnect = novo processo/sessão fresca, sem dedup cross-restart (contrato). Uma conexão = uma identidade; o fixture multi-client é exercido por conexões/processos distintos (owner + readOnly).

## Harness e CLI
Implementado: `npm run agent:mcp` (stdio, MIX-009) e `npm run mixer -- commands list|describe|execute|query|replay` (MIX-008). `npm run agent:bridge` permanece proposto (spike). JSON em stdin, stdout JSON/protocol-only, exit codes do contrato CLI, sem interação gráfica. Fixture seeded (`foundation-replay.json`, 23 steps), manifesto com version/platform/steps/assertions. Comparar estado final CLI/MCP/dispatcher; registrar not run/blocked para gates gráficos e assistivos. Screenshot real só quando sessão gráfica disponível.

## Paridade F-17 (completo) e evidência
Paridade real com cliente SDK (G4), sem normalização autoral, tamper-sensitive:
- **In-process linked pair:** `Client` + `InMemoryTransport.createLinkedPair()` contra o server composto pelo entry (`createMcpServerFromHostConfig`), identities owner + readOnly. O harness observa `readState` do dispatcher owner para `canonicalJson` por passo e `finalState` (`project.getSummary` **não** tem digest — schema inalterado). Responses inteiras + expectations do fixture comparadas ao dispatcher direto (harness MIX-007).
- **Smoke stdio subprocess:** `StdioClientTransport` spawnando `node src/entries/mcp.ts` (owner; readOnly para o passo denied), replay dos 23 steps com full-response deep-equal vs dispatcher direto; stderr sem erros de host; stdout protocol-only verificado por spawn crudo.

Gates de install (ADR-006 follow-up 1) e resultados reais em `npm run check`/testes MCP — ver handoff MIX-009. Integração com IDE específico só é declarada após smoke real; o smoke stdio subprocess exercised o entry nativo, não um IDE.

## Limitações
- **Débito de forward-compat (SDK):** pin exato `1.32.2`. O `Server` low-level é marcado `@deprecated` pelo vendor em favor de `McpServer` (high-level, zod-typed) — rejeitado por ADR-006 (segunda autoridade de schema). Os 6 usos de `Server` carregam `eslint-disable-next-line @typescript-eslint/no-deprecated` justificado por ADR-006 (ruling D-M9-2; exceção targeted, não global). Em qualquer upgrade do SDK, re-verificar disponibilidade do `Server` low-level + paridade F-16/F-17 (ADR-006 follow-up); o pin exato protege contra remoção silenciosa.
- v0.1: config confiável do entry = host do fixture canônico; host config de produção (identidades/grants reais por usuário) é follow-up. Identity default read-only; opt-in write via argv do host.
- Export/interchange e job/evidence não implementados → não anunciados.
- Bridge live/Streamable HTTP/SSE não implementados nem anunciados; stdio only.
- Sem dedup cross-restart; reconnect = sessão fresca.
- `tsconfig.browser.json` exclui os módulos server-only (entries/mcp, automation/host, automation/mcp) do projeto browser, espelhando `node.ts`/`node-*.ts` ( ruling D-M9-1, mesma natureza de D-M7-2): são inerentemente Node-only (node builtins + SDK stdio). `kind-gate.ts` e `automation/cli/*` permanecem incluídos (puros/isomórficos, ports injetados). A exclusão complementa — não substitui — a guarda Vite (`mixer3d-reject-server-only-modules`), que rejeita SDK/node builtins/entries no bundle browser.

## Entrega v0.1
Registro descobrível, schema runtime, dispatcher, CLI, MCP stdio real (cliente SDK), fixture create primitive + transform + undo + inspect + preview + save/open, erro de revisão e autorização, revogação por grant store do host. Integração com sessão web pareada permanece spike com gate de segurança e compatibilidade. Testar MCP Inspector/cliente real; sem alegar integração com IDE específico até smoke real.