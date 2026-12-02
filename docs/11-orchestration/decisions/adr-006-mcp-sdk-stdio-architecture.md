# ADR-006 — MCP SDK e arquitetura do servidor stdio local (MIX-009)

- **Status:** accepted (orquestrador lead, 2026-12-02). Rascunho proposto por architect-mix009 (`qwen-gmail/qwen4-max`, xhigh, read-only; tarball inspecionado via `npm pack` em /tmp, sem install).
- **Data:** 2026-12-02
- **Task:** [MIX-009](../tasks/MIX-009.md)
- **Baseline de análise:** main `0da5674`.
- **Dependência aprovada:** `@modelcontextprotocol/sdk@1.32.2` exata (MIT, node>=18), runtime dep, instalada somente na execução de MIX-009. **Sem zod/ajv diretos.**

## Contexto

ADR-001 adiou o SDK MCP para MIX-009. MIX-008 (CLI) accepted fornece peças reutilizáveis (CliHostPorts, replay-runner, expect semantics, granted-storage, identifier-queue, kind-gate, entry Node nativo + hook JSON whitelist). Contratos exigem registry como fonte única de discovery, adapters traduzindo envelopes apenas, grants do host fora do payload, read-only default, stdout protocol-only, paridade com real SDK client (F-16/F-17 completo pendente). ADR-003 pinou cfworker 4.1.7 = peer do SDK.

## Metadados verificados (npm view, 2026-12-02)

- `@modelcontextprotocol/sdk@1.32.2` (latest, time.modified 2026-10-23), **MIT**, engines node>=18 (repo >=24 satisfaz), unpacked 4.492.221 B.
- peers: **zod ^3.25||^4.0**, **@cfworker/json-schema ^4.1.1** (4.1.7 existente satisfaz → dedupe).
- 17 deps regulares: ajv, ajv-formats, zod, zod-to-json-schema (ISC), express, @hono/node-server, hono, cors, raw-body, content-type, express-rate-limit, eventsource, eventsource-parser, jose, pkce-challenge, cross-spawn, json-schema-typed (BSD-2-Clause). Licenças MIT/ISC/BSD-2/BSD-3, **sem GPL**. Sweep transitivo profundo + audit = gate de install. (F01 review MIX-009: json-schema-typed@8.0.2 é BSD-2-Clause, não BSD-3; metadata corrigida — ambas permissivas, gate satisfeito, 97 pacotes 0 GPL.)
- exports subpaths: ./server, ./client, ./validation/*, ./experimental/*. stdio importa node:process → duplamente excluído do bundle browser (guarda + isBuiltin).
- Protocolo: LATEST 2025-11-25; SUPPORTED [2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05, 2024-10-07]; DEFAULT_NEGOTIATED 2025-03-26. structuredContent é 2025-06-18+ → sempre emitir text summary.
- `InMemoryTransport.createLinkedPair()` presente (paridade in-process). `ServerOptions.jsonSchemaValidator` default Ajv (elicitation-only, não tool args) → override com CfWorkerJsonSchemaValidator (./validation/cfworker).
- low-level `Tool.inputSchema` é objeto JSON-Schema plain (type:"object", properties, required) → schemas canônicos passam inalterados; high-level registerTool é zod-typed (rejeitado).

## Alternativas

| Opção | Avaliação |
|---|---|
| **A. SDK 1.32.2 low-level Server + StdioServerTransport** | MIT, peer dedupe, zod transitivo apenas, tool schemas JSON-Schema plain preservam autoridade única — **ESCOLHIDA** |
| B. SDK high-level registerTool | exige zod schemas → zod direto + conversão = segunda autoridade — rejeitada |
| C. JSON-RPC stdio próprio | zero deps mas reimplementa framing/negotiation/errors, drift em 5 versões de protocolo, viola SDK-first (mcp-tooling) e F-16/F-17 real client — rejeitada |

## Decisão

1. Pin `@modelcontextprotocol/sdk@1.32.2` exato; install só em MIX-009; lockfile + license sweep + npm audit no changeset.
2. Low-level `Server` + `StdioServerTransport`. **8 tools:** mixer_list_commands, mixer_describe_command, mixer_execute_command, mixer_query + 4 preview tools traduzindo tool.begin/update/cancel/commit (handlers disponíveis desde MIX-006). Sem job/evidence tools (não implementados). Sem per-domain tools (discovery genérico suficiente).
3. **Sem zod/ajv diretos.** Passar `CfWorkerJsonSchemaValidator` via ServerOptions. execute/query inputSchema = schema canônico de envelope request; describe surfaceia schemas do descriptor. Validação de argumentos permanece no pipeline cfworker do dispatcher (autoridade única, ADR-003). Nosso código não importa zod.
4. Entry separado `src/entries/mcp.ts` + `npm run agent:mcp`; compartilhar hook JSON + composição de host com node.ts via extração pequena (write scope cobre entry Node). Comportamento/testes CLI inalterados.
5. Uma conexão stdio = uma identidade de cliente autenticada; capabilities injetadas pela composição do host (config trusted), nunca de tool arguments. Default read-only (document.read); write/save/open grants opt-in explícitos via host config.
6. stdio apenas; sem HTTP/SSE anunciado. stdout protocol-only, logs stderr. Sem shell/eval/fs arbitrário; storage só via resourceIdentifier opaco + host grants (reusa granted-storage).

## Consequências

- Bundle browser inalterado (guarda + adicionar entry mcp à lista); +1 dep direta / ~17 transitivas (MIT/ISC/BSD-3), Node-only; autoridade única de schema preservada; dedupe cfworker/zod verificado no install; negociação de protocolo 2024-10-07…2025-11-25; reconnect = novo processo/sessão, sem dedup cross-restart (contrato); upgrades do SDK re-verificam paridade, pins exatos.
- Ajv permanece no grafo Node (dep regular do SDK) mas nenhum codegen executa no nosso path (override cfworker; elicitation não usado). express/hono/jose/cors/pkce/eventsource/rate-limit instalados mas NÃO importados via subpath stdio. cross-spawn só pelo client StdioClientTransport (testes spawnam `node src/entries/mcp.ts`); o server não spawna nada.

## Modelo de segurança

Capabilities por identidade definidas pelo host fora do request do LLM; read-only default; scope/consent para write/export/save; grants nunca do payload (fixture host config é harness-only). Dispatcher já enforce auth-before-dedup-cache, cache generation-scoped (create/open invalidam), PERMISSION_DENIED esconde revision/IDs, preview tokens client+generation scoped, lifecycle descarta tokens. MIX-009 não adiciona lógica de auth nova — mapeia conexão→identidade apenas. Revogação = remoção de grant pelo host, efetiva no próximo dispatch (auth rechecada antes do cache); testar com real client (F-16). Output de tool é dado não instrução; sem stack traces/secrets/paths/tokens nas responses.

## Ratificações do orquestrador (G1–G10, 2026-12-02)

- **G1:** 8 tools (4 genéricos + 4 preview) confirmado; job/evidence não anunciados; per-domain diferido.
- **G2:** execute/query recebem envelope canônico completo como inputSchema; describe retorna schemas do descriptor. $ref/$defs internos: verificar tolerância do real client (item de teste; expandir do catálogo só se um client falhar — sem segunda autoridade).
- **G3:** uma conexão = uma identidade; default grant `document.read` apenas; opt-in via host config na composição do entry (nunca payload). F-16 revoke: **host-side mutable grant store** (harness controla; revogação efetiva no próximo dispatch, auth-before-cache nega output cacheado). Ratificado.
- **G4 (crítico):** `project.getSummary` NÃO tem campo digest → client MCP não lê canonicalJson via queries existentes. **Ratificado:** paridade F-17 full via real SDK Client sobre `InMemoryTransport.createLinkedPair()` contra server in-process composto com test ports → harness observa `readState` para canonicalJson por step/finalState; MAIS smoke stdio subprocess (`StdioClientTransport` spawnando `node src/entries/mcp.ts`) replaying fixture com full-response deep-equal. **NÃO mudar schema de getSummary** (fora de escopo).
- **G5:** erro de negócio → CallToolResult isError:true + structuredContent=CommandResponse completo + text summary; falha de protocolo (tool desconhecido/params malformados) → JSON-RPC error; PERMISSION_DENIED mantém documentRevision null. Ratificado.
- **G6:** list = kind filter + offset/limit cobrindo os 18; workspace N/A v0.1. Forma mínima ratificada.
- **G7:** dispatcher vive pela lifetime da conexão; create/open avançam geração (implementado); reconnect = sessão fresca; sem dedup cross-restart. Documentado.
- **G8:** framing JSON-RPC newline-delimited; ReadBuffer default 10 MiB vs cap de envelope 256 KiB (dispatcher, pré-parse). Ratificado: lowering do maxBufferSize do transport para ~1 MiB documentado + cap 256 KiB do dispatcher permanece autoridade + assertion stdout protocol-only.
- **G9:** entry separado src/entries/mcp.ts + extração compartilhada de hook/composição de node.ts. Write scope: src/automation/mcp/**, src/entries/mcp.ts, src/entries/node.ts (extração apenas), package.json+lock (SDK apenas), vite.config.ts (lista da guarda), tests, docs. Ratificado.
- **G10:** structuredContent old-protocol → sempre text summary; testar negociação 2025-03-26. Claim de integração IDE só após smoke real.

## Evidência

Read-only, 2026-12-02: npm view sdk metadata exit 0 (acima); npm view zod 4.6.7 / zod@3 3.25.76; license ×17 (MIT/ISC/BSD-3); npm pack → /tmp tarball (exports, versões de protocolo, framing newline, ReadBuffer 10 MiB, registerTool zod-typed, Tool.inputSchema plain JSON Schema, ServerOptions.jsonSchemaValidator Ajv-default elicitation-only, InMemoryTransport.createLinkedPair); grep vite.config.ts guard; node probe foundation-replay.json (23 steps; owner 8 caps / readOnly document.read; memory storage authorizedResources ["fixture-file"]). **NÃO EXECUTADO:** install/build/typecheck/test (delegação read-only); runtime do SDK não exercitado — gates de MIX-009.

## Follow-ups

1. Gates de install: pin exato, dedupe (`npm ls @cfworker/json-schema`/`npm ls zod` cópia única), license sweep transitivo, npm audit, guarda browser (+ entry mcp).
2. Paridade real SDK client F-16/F-17 completo (G4: linked pair in-process + smoke stdio subprocess).
3. Discovery/schema mapping + testes wrong-kind.
4. Denial/revoke/stale/retry via real client + assertion stdout protocol-only.
5. MIX-013 herda modelo identity/grant/generation; stdio only anunciado; bridge avalia StreamableHTTP loopback com defesas Origin/Host/DNS-rebinding próprias (F-21); transportes não testados não anunciados.
