# Automação, protocolo MCP e evidências

## Interfaces únicas
Registry é fonte de descoberta para UI/CLI/MCP; handlers mesmos. Host MCP/CLI só traduz envelope, valida tamanho e autentica. MCP SDK 1.32.2 pinado (ADR-006); stdio implementado (MIX-009, stdout somente protocolo, logs stderr). Browser PWA não depende de Node, não abre porta. Bridge live é spike independente: loopback autenticado, sessão pareada e consentida, origem/Host validados, nenhuma exposição remota; se HTTPS público não alcançar localhost com segurança, runner local mesma origem. Não implementar workaround inseguro.

| Tool MCP | Contrato |
|---|---|
| mixer_list_commands | filtros kind/workspace, paginação, retorna IDs e descrições |
| mixer_describe_command | identifier, schemaVersion → schemas, capabilities, availability e exemplos |
| mixer_execute_command | envelope de command; domain response estruturada |
| mixer_query | envelope de query; nenhuma mutação |
| mixer_begin_preview/update_preview/commit_preview/cancel_preview | traduz para tool.*; token opaco e revisão |
| mixer_get_job/cancel_job | estado/progresso/cancel quando jobs implementados |
| mixer_get_evidence | evidence identifier autorizado; metadados/resource link; não retorna imagens inexistentes |

Somente tools implementadas aparecem na descoberta. Descriptor de query não pode ser chamado via execute para burlar read-only e vice-versa. Result structuredContent com response e resumo textual compatível com cliente; erro de protocolo SDK separado de rejeição de negócio tipada (isError adequado e diagnostic). Não inventar métodos MCP nem expor todo o registry como ferramentas individuais se discovery genérica suficiente; schema por comando descobrível. Resource URIs propostas em mcp.md; não incluir projeto privado no list sem autorização. Tool annotations não concedem permissões.

## CLI
Scripts implementados (MIX-008/009): npm run mixer -- commands list|describe|execute|query|replay; npm run agent:mcp (para agents preferir `node src/entries/mcp.ts` — stdout protocol-pure; o launcher npm emite banner não-protocolo). Instalação lockfile (`npm ci`) e Node>=24/npm 11.20.0 definidos (ADR-001). Entrada JSON em stdin ou fixture concedida. JSON stdout, logs stderr; exit 0 success/noChange/ok, 2 invalid input/contract, 3 rejected business/permission/stale, 4 IO/internal, 5 cancelled (implementado MIX-008). Replay mantém sessão no processo, aceita document fixture explícito; chamadas CLI isoladas não compartilham estado automaticamente. Nenhum path livre no envelope. Para consumo de agentes, retornar IDs e summary; query paginada, snapshots/evidence por recurso concedido.

## Fixture e replay
Fixture: fixtureVersion, identifier, deterministicIdentifierSeed, initialState opcional, grants (somente harness, não input confiável MCP), steps com request/query e assertions, captures. Resolve referências simbólicas por JSON Pointer em resultado anterior, sem eval e sem executar código vindo de fixture. Cada passo espera status, revision, changed IDs ou invariantes; comparar document digest para igualdade de estado. Para testes de adapter, usar mesmas operações e comparar saída normalizada por request IDs, session IDs e timestamp; NÃO normalizar dados autorais diferentes para fingir paridade. Testes de UI e MCP separados, mais fixture real via cliente MCP SDK.

Exemplo mínimo: project.create(name, units) → object.createPrimitive(cube) → object.inspect → object.transform(translation) → history.undo → history.redo → geometry.validate → project.save → project.open → project.getSummary. Criar cube revision1, transform revision2, undo revision3, redo revision4; query não avança; open reusa saved revision mas nova session, history vazio. Save/open em memória ou arquivo autorizado de teste. Rejeitar stale rev e ID errado, cancelar preview, tentar write read-only, validar que digest/história permanecem.

## Evidências
Registro JSON proposto: taskIdentifier, baselineCommit, implementationCommit, command, workingDirectory relativo, exitCode, status pass/fail/not run/blocked, startedAt/duration somente medidos, environment (OS/Node/browser/GPU quando necessário), fixtureIdentifier, artifactPaths/digests autorizados, observations, diagnostics. Não guardar tokens/paths pessoais; logs sanitizados. Screenshot real via Playwright/browser quando renderer existe; checksum e descrição; headless sem GPU reporta unavailable, não sintetiza sucesso. Benchmarks com corpus, warmup, samples p50/p95 e hardware. Testes ausentes não contam como pass. Evidence manifest por tarefa, arquivos grandes não versionar sem necessidade; links para commit/CI/artifacts com acesso apropriado.
