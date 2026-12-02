# Command Engine — constituição de execução

Toda funcionalidade semanticamente acionável precisa estar representada por comando ou consulta. Esta exigência vale desde a v0.1, inclusive criação de primitivas, referências, seleção, câmera, ferramentas, paint, UV, rig, export, layout, acessibilidade e diagnóstico. Eventos brutos, frames de renderização e funções matemáticas internas não são comandos públicos; sessões de preview absorvem eventos de alta frequência.

## Registro canônico
Um descriptor por ação: identifier estável (namespace.verb), version, title, description, synonyms, workspace, inputSchema, outputSchema, examples, availability(context), risk/capabilities, mutationScope (document/session/preferences/external/none), undoPolicy, previewPolicy, handler, testFixture. Schema JSON compatível com descoberta MCP; validação runtime (avaliar Zod/JSON Schema). Catálogo gerado do registro, não manutenção manual divergente. Erros tipados: INVALID_INPUT, NOT_AVAILABLE, NOT_FOUND, STALE_REVISION, LOCKED, UNSUPPORTED_TOPOLOGY, NEEDS_CONFIRMATION, PERMISSION_DENIED, CANCELLED, RESOURCE_LIMIT, INTERNAL_ERROR. ID e mensagem legível, localização e ações de reparação sugeridas.

> Para implementação v0.1, a autoridade concreta é [dispatcher-and-transactions.md](../10-contracts/dispatcher-and-transactions.md), [foundation-commands.json](../10-contracts/foundation-commands.json) e [command-envelope.schema.json](../10-contracts/command-envelope.schema.json). O trecho abaixo é uma visão dos envelopes; schemas normativos propostos prevalecem.

```ts
interface CommandRequest {
    commandIdentifier: string;
    schemaVersion: number;
    requestIdentifier: string;
    documentIdentifier?: string;
    expectedRevision?: number;
    arguments: unknown;
}
interface CommandResult {
    requestIdentifier: string | null;
    status: "ok" | "applied" | "noChange" | "rejected" | "cancelled";
    documentRevision: number | null;
    output?: unknown;
    changedIdentifiers: readonly string[];
    diagnostics: readonly Diagnostic[];
    historyEntryIdentifier?: string;
}
```

Queries são read-only: estado, seleção, geometria resumida, disponibilidade, medidas, checks, catálogo. Comandos de sessão e preferências não entram no Undo do documento; ações externas (save/export) declaram efeitos e autorização. Toda mutação autoral tem single writer, validação, expected revision, snapshot/delta, rollback e uma entrada de Undo. No-op não avança revisão/histórico. Nunca aceitar ID obsoleto ou selecionar outro objeto por índice. Batch atômico explícito quando todos os subcomandos são compatíveis; efeitos externos não podem fingir rollback. Request IDs deduplicados em sessão para retries; não usar idempotência implícita para operações destrutivas.

## Sessões de ferramenta
begin → preflight → snapshot → update preview → diagnostics → commit/cancel. Fonte fixa evita drift; valores absolutos do gesto, não acumular erro. Preview pode ser aproximada com qualidade declarada, commit valida resultado definitivo. Commit falha se revisão obsoleta ou transação expirada; Cancel nunca modifica documento. Entrada numérica, clique-mover-clique, mouse/pen, teclado e agentes usam a mesma operação. Preview token vinculado a sessão/cliente, alvo e revisão.

Undo: patches de propriedades/posições/keyframes; patch topológico ou snapshot parcial; tiles raster alterados; restaurar remaps e dependências. Limite em bytes, aviso antes de descarte. Undo/redo comandos próprios; mudança nova invalida redo.

## Testabilidade obrigatória
Testar por chamada direta, CLI, MCP e UI: mesma entrada e estado inicial → mesmo resultado autoral (normalizar IDs/tempo seeded em fixtures). Verificar erro, no-op, cancel, revisão, autorização, undo/redo, roundtrip, estabilidade. Não depender de coordenadas de mouse para testar regra geométrica. UI precisa testes reais de foco, gestos e render independentemente. Expor capabilities e exemplos para agentes. Toda feature nova é bloqueada sem descriptor, handler, tests, documentação, adaptação de automação e evidência.
