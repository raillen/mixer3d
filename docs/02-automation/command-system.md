# Command Engine — constituição de execução

Toda funcionalidade semanticamente acionável precisa estar representada por comando ou consulta. Esta exigência vale desde a v0.1, inclusive criação de primitivas, referências, seleção, câmera, ferramentas, paint, UV, rig, export, layout, acessibilidade e diagnóstico. Eventos brutos, frames de renderização e funções matemáticas internas não são comandos públicos; sessões de preview absorvem eventos de alta frequência.

## Registro canônico
Um descriptor por ação: identifier estável (namespace.verb), version, title, description, synonyms, workspace, inputSchema, outputSchema, examples, availability(context), risk/capabilities, mutationScope (document/session/preferences/external/none), undoPolicy, previewPolicy, handler, testFixture. Schema JSON compatível com descoberta MCP; validação runtime decidida no [ADR-003](../11-orchestration/decisions/adr-003-runtime-json-schema-validation.md): `@cfworker/json-schema@4.1.7`, Draft 2020-12, autoridade única nos JSON de `docs/10-contracts/`. Catálogo gerado do registro, não manutenção manual divergente. Erros tipados: INVALID_INPUT, NOT_AVAILABLE, NOT_FOUND, STALE_REVISION, LOCKED, UNSUPPORTED_TOPOLOGY, NEEDS_CONFIRMATION, PERMISSION_DENIED, CANCELLED, RESOURCE_LIMIT, INTERNAL_ERROR. ID e mensagem legível, localização e ações de reparação sugeridas. A visão constitucional acima é mais ampla que a fatia implementada; o subconjunto real da v0.1 está em [Implementação v0.1 — MIX-004](#implementação-v01--mix-004-registry-e-validação-runtime).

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

## Implementação v0.1 — MIX-004 (registry e validação runtime)

Status: implementado na branch `task/mix-004-command-registry` (baseline `6381518`; original `f1ea1ea` antes do rebase de integração), escopo G12: registry + validação envelope/input/output + discovery + binding explícito. **Sem** pipeline, writer, dedup ou commit — imposição de output no commit e transações chegam em MIX-005.

### Módulos e fluxo de dados

| Módulo | Responsabilidade |
|---|---|
| `src/application/commands/command-descriptor.ts` | Tipos readonly à mão (G3) + leitura guardada do catálogo canônico |
| `src/application/commands/schema-validator.ts` | Adapter exclusivo da biblioteca (compilação uma vez por schema, meta-schema, resolvabilidade de `$ref`) |
| `src/application/commands/command-validation.ts` | Funções puras de validação com união discriminada, mapeamento de diagnostics, guards finitos |
| `src/application/commands/command-registry.ts` | `createCommandRegistry` / `createFoundationCommandRegistry`, binding, discovery |
| `src/application/commands/draft-2020-12-meta-schema.bundle.json` | Meta-schema oficial vendorizado (proveniência abaixo) |
| `src/application/queries/*.ts` | 5 handlers read-only sobre `DocumentSnapshot`/`EditorSessionData`/`evaluateCube` |

Fluxo: JSON canônicos de `docs/10-contracts/` (import direto, exceção ADR-003 à matriz de boundaries) → leitura tipada do catálogo → meta-validação + resolvabilidade de `$ref` → compilação `Validator(schema, "2020-12", false)` uma vez por schema → registro keyed identifier+schemaVersion → discovery ordenado. Tipos TS nunca substituem validação de fronteira: toda entrada chega como `unknown`.

### API com exemplos

```ts
import { createFoundationCommandRegistry } from "./src/application/commands/command-registry.ts";
import { validateArguments, validateEnvelopeRequest, validateOutput } from "./src/application/commands/command-validation.ts";

const registry = createFoundationCommandRegistry(); // composição explícita, sem singleton global
const entry = registry.resolve("object.list");      // RegisteredCommand | null (planned inspecionável)
registry.listAvailable();                            // somente handlers disponíveis, ordenado por identifier (code unit)

validateEnvelopeRequest(request);                    // duas etapas G6 (abaixo)
if (entry !== null) {
  validateArguments(entry.schemas, request.arguments); // fieldPath prefixado /arguments (G8)
  validateOutput(entry.schemas, handlerOutput);        // pronta; imposição no commit é MIX-005
}
```

Registro explícito: `registry.register(descriptor, binding)` com `binding = { availability, undoPolicy, handler }`. Rejeições discriminadas: `duplicateIdentifier`, `conflictingDescriptor` (mesmo identifier com kind/schemaVersion divergente, G5), `invalidDescriptor`, `invalidBinding` (available ⟺ handler presente), `invalidSchema` (meta-schema), `unresolvedReference` (`$ref` interno quebrado ou remoto). Prefixos compartilhados são válidos (`object.list` query + `object.transform` command).

Queries (D-M4-2): `getProjectSummary`, `listObjects`, `inspectObject`, `getSelection`, `validateGeometry` — puras, determinísticas, nunca mutam; recebem `QueryContext { document: DocumentSnapshot | null, documentDirty, session }` e `unknown`. `geometry.validate` reporta geometria inválida como `valid:false` + diagnóstico warning (nunca reparo). `history.get` e as 12 mutações: descriptors planejados **sem handler**, fora do discovery.

### Erros e discriminação

- Duas etapas G6/D-M4-4 no request: shape mínimo + extração de `schemaVersion` → inteiro seguro > 1 = `UNSUPPORTED_SCHEMA_VERSION`; malformada/ausente cai na validação completa v1 = `INVALID_INPUT`. `schemaVersion` do envelope (protocolo) e do descriptor (contrato) são independentes.
- `UNKNOWN_COMMAND` antes de input/handler: resolução `registry.resolve(identifier)` → null; o pipeline MIX-005 emite o código. `NOT_FOUND`/`NOT_AVAILABLE`/`INVALID_DOCUMENT`/`INVALID_INPUT` conforme semântica de cada query.
- `fieldPath` = JSON Pointer RFC 6901 derivado de `instanceLocation` (biblioteca emite `#/pointer`; o `#` é removido; raiz = `""`). Arguments isolados prefixados `/arguments`. Tokens escapam `~`→`~0`, `/`→`~1`. Cortes documentados: `message` ≤ 2048, `fieldPath` ≤ 512 (slice, sem conteúdo inventado).
- `relatedIdentifiers: []` sempre nos diagnostics de validação; handlers podem emitir identifiers relacionados (ex.: objeto com geometria inválida).
- **Cap runtime: ≤ 32 diagnostics por validação/response** (`DIAGNOSTICS_LIMIT`, política G8 — não está no schema). Primeiros 32 na ordem de emissão da biblioteca.
- Guards finitos (G10): `type:number` aceita NaN/Infinity em chamadas TS diretas; toda validação complementa com varredura finita (engine `Number.isFinite`/`Number.isInteger`), e handlers reutilizam guards do engine (`evaluateCube`, `validateObjectTransform`, `isSchemaText`).
- Mensagens estruturais vêm da biblioteca (inglês); mensagens semânticas dos handlers seguem o idioma do código existente (pt-BR).

### Meta-schema vendorizado — proveniência (D-M4-1 + D-M4-1a ratificado)

Artefato único: `src/application/commands/draft-2020-12-meta-schema.bundle.json` (11.440 bytes, sha256 `0ac349cfa622fd4065345393b30ab10042ff6be4f97af30f13c2e1147cf6ad0b`; formatação final Prettier do repo, sem mudança semântica). Fontes oficiais fetchadas em **2026-12-02** via HTTPS:

| URL | bytes | sha256 |
|---|---|---|
| `https://json-schema.org/draft/2020-12/schema` | 2452 | `41da76f5afb7ce062d248f762463a92f7ca47e4e0f905b224ba6afeef91ded0f` |
| `https://json-schema.org/draft/2020-12/meta/core` | 1471 | `21f79d143fab1f180245c331e5657057045b36794d41fe151e6e4fed65035299` |
| `https://json-schema.org/draft/2020-12/meta/applicator` | 1560 | `bf273b26f9f735b93ece78f2b61b36676e1d122ce78ab37ad5a2e45dfa1ca2b1` |
| `https://json-schema.org/draft/2020-12/meta/unevaluated` | 406 | `fc99f32188da41689a9382af174dd42e8b255e4374965c157b8286556b4ab2bc` |
| `https://json-schema.org/draft/2020-12/meta/validation` | 2735 | `e921c5b79264d3689af01c1af1ffdf692e09f1c45df90a0f08eb7288c9acdeab` |
| `https://json-schema.org/draft/2020-12/meta/meta-data` | 794 | `c664d438a84d58889c8edecd248ce2f945a4bc0e3b087323b11303dc136abfbe` |
| `https://json-schema.org/draft/2020-12/meta/format-annotation` | 342 | `5c79404f831dd905c0f40fefac7c6f3e51bf3729b4a876a5c2020178d97f3bcc` |
| `https://json-schema.org/draft/2020-12/meta/content` | 423 | `a10456605b2b5bb12a1b4dcfc0300f02f54d3e8bb3646bed7724583866627682` |

Transformação mecânica (reprodutível a partir das fontes acima):
1. Embutir cada vocabulário verbatim em `$defs/<último segmento da URL>` (`core`, `applicator`, `unevaluated`, `validation`, `meta-data`, `format-annotation`, `content`), preservando `$id` original — o cfworker resolve `$ref` internos `#/$defs/...` pelo escopo do `$id` (verificado em `dereference.js`).
2. Reescrever os `$ref` relativos da raiz: `meta/<nome>` → `#/$defs/<nome>`; `meta/<nome>#/$defs/<def>` → `#/$defs/<nome>/$defs/<def>` (10 reescritas).
3. **D-M4-1a** (ratificado pelo orquestrador em 2026-12-02): substituir o uso de keyword `{"$dynamicRef":"#meta"}` por `{"$ref":"https://json-schema.org/draft/2020-12/schema"}` (18 substituições). Definições de propriedade *chamadas* `$dynamicRef` (valor objeto) e texto de `$comment` não são tocadas.

Argumento de equivalência: com o bundle como **raiz da validação**, o `$dynamicAnchor "meta"` mais externo do escopo dinâmico é sempre a própria raiz (a raiz o declara; vocabulários embutidos também declaram, mas são internos). Logo o `$ref` estático à raiz resolve identicamente a `$dynamicRef "#meta"` para este uso. **Restrição de uso (vinculante): o bundle é válido SOMENTE como raiz de validação** — nunca validar com um vocabulário embutido como raiz, nem embutir o bundle em schema maior com outro anchor "meta".

Limitação version-specific verificada no fonte instalado do **@cfworker/json-schema@4.1.7**: (a) `$dynamicRef`/`$dynamicAnchor` são **silenciosamente ignorados** (só `$recursiveRef`/`$recursiveAnchor` de 2019-09 existem) — pior que o "parcial" indicativo do master citado no ADR-003; sem D-M4-1a a meta-validação de subschemas aninhados seria vacuosa. (b) Formatos `uri`/`uri-reference`/`regex` (e demais) **são assertados por default**, ao contrário da lista indicativa de lacunas do master. **Consequência: schemas de contrato Mixer3D não devem usar `$dynamicRef`/`$dynamicAnchor` até o validador ser reavaliado** (gatilho ADR-003 reforçado).

Verificação empírica (commitada em `tests/contracts/meta-schema-bundle.test.ts`): auto-validação do bundle; 36 schemas de descriptors + envelope (documento + 3 `$defs`) + `document-v1.schema.json` aceitos; `type` malformado, `minimum` string, `$ref` não-string, e aninhados malformados (`properties`, `$defs`, `items`, `if`, `additionalProperties`, `contentSchema`, `unevaluatedItems`), `$id` fora de formato uri, `required` não-array, `maxItems` negativo rejeitados. **Controle permanente de vacuidade**: o teste reconstrói o bundle sem D-M4-1a (reversão mecânica `$ref` raiz → `$dynamicRef`) e demonstra que o 4.1.7 aceita os schemas aninhados malformados — guard de que a transformação continua correta e load-bearing.

### Limitações registradas

- Sem pipeline/writer/dedup/commit/Undo (MIX-005); `validateOutput` pronta, imposição no commit depois. Cap de 256 KiB de request é do adapter/pipeline (MIX-005), não desta fatia.
- Entry Node nativo com import attributes `with { type: "json" }`: **resolvido em MIX-008** (ver [Implementação v0.1 — MIX-008](#implementação-v01--mix-008-cli-e-replay-determinístico)); os imports JSON da application permanecem sem atributos sob Vite/vitest/tsc (moduleResolution bundler) e o entry Node registra um hook de load para o ESM nativo.
- `$ref` remotos não suportados pelo validador → rejeitados no registro por resolvabilidade.
- `dirty` é estado de lifecycle declarado pelo host no `QueryContext` (comparação com digest salvo chega com storage, MIX-007); não derivável do snapshot.
- Sem documento aberto: `object.list`/`geometry.validate` projetam read model vazio (`total 0` / `valid:true, checkedObjectCount 0`); `project.getSummary` → `NOT_AVAILABLE` (description do catálogo); `selection.get` projeta a sessão verbatim (sanitização é do host/editor, MIX-003).
- Teto de `limit` (500) é autoridade do schema na fronteira; o handler guarda apenas forma/finitude para chamadas diretas.
- Application ainda fora do grafo do entry browser: delta de bundle medido = 0 kB (ver evidência abaixo); orçamento numérico será fixado pelo orquestrador após integração real.

### Testes e evidência (MIX-004)

- `npm run check` → exit 0 (typecheck + lint + format:check + 285 testes + build). 120 testes preservados byte-idênticos + 165 novos em `tests/contracts/` e `tests/unit/query-handlers.test.ts`.
- Cobertura nova: examples ×18 + outputs válidos ×18 + meta-validação ×36; negativos por keyword (required, additionalProperties, types, enum, const, pattern, bounds, uniqueItems, maxItems, minItems, minLength/maxLength, anyOf, integer); envelope if/then/else por status + G9 status ausente; duas etapas de versão; duplicata/conflito/unknown/binding/schema inválido/ref quebrado; guards finitos NaN/Infinity; cap 32 + truncamento 512/2048 + escaping RFC 6901; discovery só disponíveis; paridade D-M4-6 document-v1 (cfworker vs `validateDocumentData`, classificação semântica explícita); controle de vacuidade D-M4-1a.
- `npm audit` → 0 vulnerabilidades. Delta do lockfile: +1 pacote (`@cfworker/json-schema@4.1.7`, MIT, zero transitivos).
- Bundle browser: 568,46 kB min / 146,57 kB gzip (inalterado vs baseline ADR-001); guarda `mixer3d-reject-server-only-modules` passa no build.

## Implementação v0.1 — MIX-005 (writer serializado, histórico, eventos, dedup e pipeline)

Status: implementado na branch `task/mix-005-writer-history` (baseline `62fcadb`). Escopo: pipeline de execução com autorização do host, writer único, patches discriminados, undo/redo, eventos pós-commit e cache de dedup, mais cinco handlers reais mínimos. Limites vinculantes do [ADR-004](../11-orchestration/decisions/adr-004-history-dedup-transport-limits.md). **Sem** preview/tool.* nem selection.set (MIX-006), **sem** save/open/storage (MIX-007); stacks não persistidos em v0.1.

### Módulos e fluxo de dados

| Módulo | Responsabilidade |
|---|---|
| `src/application/transactions/command-dispatcher.ts` | Pipeline serializado + estado do writer (documento, sessão, histórico, geração, dirty); commit atômico e emissão pós-commit |
| `src/application/transactions/request-cache.ts` | Cache de dedup LRU por cliente+requestIdentifier+fingerprint+geração (ADR-004) |
| `src/application/transactions/canonical-json-string.ts` | Canonicalização D2 para valores JSON arbitrários (envelope/patch/response); autoridade de fingerprint e byte cost |
| `src/application/transactions/command-response.ts` | Tipo `CommandResponse` (envelope `$defs/response`) |
| `src/application/history/document-history.ts` | Patches discriminados, aplicar/inverter puros, stacks undo/redo, byte cost e limites |
| `src/application/events/change-set.ts` | `ChangeSet` imutável + emissor ordenado à prova de falha de subscriber |
| `src/application/commands/handlers/*.ts` | `MutationHandler` puro + handlers: create-project, create-primitive, transform-object, history-undo-redo |
| `src/application/commands/command-registry.ts` | `createFoundationWriterRegistry` (adição): bindings das cinco mutações; composição MIX-004 preservada |

Fluxo: envelope → cap de bytes → parse/shape (MIX-004) → descriptor/versão → autenticação/capabilities → dedup → input schema + semântica (target/revision) → handler puro (proposed change) → `validateDocumentData` + `validateOutput` → no-op check → commit atômico (+1 revision, entrada de history) → `ChangeSet` pós-commit → response validada (`validateEnvelopeResponse`). Reuso direto de MIX-004: validação de envelope/input/output e mapeador de diagnósticos; canonicalização D2 (engine `canonicalJson` para digest autoral; `canonicalJsonString` para fingerprint/byte cost de valores não-documento).

### API com exemplos

```ts
import { createFoundationWriterRegistry } from "./src/application/commands/command-registry.ts";
import { createCommandDispatcher } from "./src/application/transactions/command-dispatcher.ts";

const dispatcher = createCommandDispatcher({
  registry: createFoundationWriterRegistry(),
  clients: new Map([["owner", ["project.create", "document.read", "document.write"]]]), // host confiável
  createIdentifier: (category) => `${category}-${counter++}`, // filas determinísticas em teste; UUID no produto
  reportError: (diagnostic) => log(diagnostic),
  subscribers: [(changeSet) => ui.invalidate(changeSet)],
  // confirmDirtyReplacement / confirmHistoryOverflow: decisões do host (default: recusar/cancelar)
});

const response = dispatcher.dispatch("owner", {
  commandIdentifier: "object.createPrimitive", schemaVersion: 1, requestIdentifier: "cube",
  documentIdentifier: "document-001", expectedRevision: 0,
  arguments: { name: "Cube", kind: "cube", dimensions: [1, 1, 1] },
});
// response: { status: "applied", documentRevision: 1, changedIdentifiers: [...], output: {...}, historyEntryIdentifier, diagnostics: [] }
dispatcher.readState(); // inspeção autorizada do harness: document/session/history/generation/dirty
```

`dispatch` aceita objeto (chamada direta) ou JSON crudo (`string`/`Uint8Array`); o cap de 256 KiB é imposto **antes** do parse/execução. Handlers são puros: recebem `MutationContext { document, session, history, createIdentifier }` e devolvem união discriminada (`authoring`/`noChange`/`lifecycle`/`history`/falha). O dispatcher é o único escritor; confirmação do host é resolvida antes do commit, nunca segurando lock através de await.

### Patches e histórico

Patches discriminados: `addObjectWithGeometry` (objeto+recurso completos; inverso `removeObjectWithGeometry` só com IDs), `replaceObjectTransform` (before/after). `applyPatch`/`invertPatch` puros com precondições de identidade/snapshot; o candidato é validado+congelado por `validateDocumentData` antes do commit. Undo aplica o inverso do topo, move a entrada para redo, +1 revision, preserva os IDs restaurados e sanitiza a seleção (session `ChangeSet` separado, sem re-select). Redo reaplica forward. Nova mutação invalida redo; **no-op não elimina redo**. Create/open lifecycle não entra em Undo. `expectedRevision` obrigatório em undo/redo (pipeline).

### Dedup (ADR-004)

Por cliente autenticado + `requestIdentifier` + fingerprint (`canonicalJsonString` do envelope, sem hash) + geração ativa, **antes** de rejeitar stale de retry exato. Autorização revalidada **antes** de devolver cache (revogação nega sem divulgar output anterior). Retry exato autorizado → mesmo resultado sem novo commit. ID reutilizado com payload diferente → `INVALID_INPUT`. Geração anterior → `STALE_REVISION` sem reexecutar ação externa. Eviction LRU por contagem **E** bytes (o que vier primeiro); pós-eviction o retry reexecuta. Queries não são deduplicadas. O record canônico é construído com `Object.fromEntries`, preservando chave própria `__proto__` (fingerprint injetivo; MIX-005-F02), uniforme com o engine `canonicalJson`.

### Eventos

`ChangeSet` único por commit autoral/lifecycle, imutável e ordenado: `eventIdentifier`, `requestIdentifier`, `documentIdentifier`, `previousRevision`, `documentRevision`, `changedObjectIdentifiers`, `changedGeometryIdentifiers`, `categories` utilizadas, `diagnostics`. Categorias emitidas: `documentOpened` (create), `objectAdded`+`resourceChanged`+`historyChanged` (createPrimitive), `transformChanged`+`historyChanged` (transform/undo/redo de transform), `resourceChanged`+`historyChanged` (undo de create), `selectionChanged` (session separado). Rejected/noChange não emitem evento autoral. Exceção de subscriber não desfaz commit: loga diagnóstico e segue. Não é barramento genérico; save events ficam para MIX-007.

### Erros e discriminação

Cap excedido → `RESOURCE_LIMIT` (antes de parse/execução). JSON malformado → `INVALID_INPUT` (requestIdentifier null no transporte). Inteiro não seguro em campo sem `maximum` → `INVALID_INPUT` (ADR-004 §7, complemento aos guards finitos). Versão futura do envelope → `UNSUPPORTED_SCHEMA_VERSION`; comando desconhecido → `UNKNOWN_COMMAND` antes do input; handler planned → `NOT_AVAILABLE`. Capability ausente → `PERMISSION_DENIED` com `documentRevision` null (não divulga estado). Target errado → `CONFLICT`; revisão obsoleta → `STALE_REVISION` (com revisão corrente); objeto locked → `LOCKED`; stack vazia → `NOT_AVAILABLE`. Output/candidato inválido do handler → `INTERNAL_ERROR` + rollback, **sem** `ChangeSet`. Exceção inesperada de handler (query ou mutação) → `INTERNAL_ERROR` sem partial mutation (MIX-005-F01). Overflow de histórico → `RESOURCE_LIMIT` + decisão do host (`NEEDS_CONFIRMATION`: aplicar sem Undo ou cancelar); cancel → `CANCELLED`. Substituição dirty não confirmada → `CANCELLED`.

### Limites vinculantes (ADR-004) e gate de medição

| Limite | Valor | Fronteira testada |
|---|---|---|
| Request JSON UTF-8 | 256 KiB, antes de parse/execução | bytes == cap passa; cap−1 rejeita |
| Histórico (bytes canônicos) | 64 MiB por sessão | entrada cabe exatamente; excede por 1 byte → overflow |
| Histórico (entradas) | 10.000 | cabe exatamente; excede por 1 → overflow |
| Dedup (entradas) | 1.024 LRU | eviction por contagem |
| Dedup (bytes de responses) | 4 MiB LRU | cabe exatamente; excede por 1 byte → eviction |

**Byte cost real medido das entradas da fixture** (canonical UTF-8, regras D2; ambiente Node v26.13.0):

- `addObjectWithGeometry` (create cube, object-001/geometry-001, TRS identidade, dimensions [1,1,1]): **352 bytes**.
- `replaceObjectTransform` (transform translation [2,0,0], before/after identidade→translated): **204 bytes**.

Revisão da hipótese 64 MiB com evidência: para entradas do tamanho da fundação, o **cap secundário de 10.000 entradas vincula primeiro** (10.000 × 352 B ≈ 3,36 MiB ≪ 64 MiB). O orçamento de 64 MiB só seria atingido por patches muito maiores (geometrias/topologia futuras); mantém-se como teto de bytes para entradas grandes. Medição registrada nos testes `document-history.test.ts` e `dispatcher-pipeline.test.ts` (byteCost confere com `canonicalByteLength(patch)`).

### Invariantes

Application é o único escritor; documento é a única autoridade autoral. Commit atômico: revision só incrementa em commit autoral/lifecycle; no-op não altera revision/history/redo. Rejected/cancelled → zero efeito autoral. `ChangeSet` só pós-commit. Undo/redo preservam identidade dos recursos. Fingerprint e byte cost usam canonicalização D2 (autoridade única, sem segunda convenção). Sem snapshots integrais por operação; patches discriminados before/after.

### Limitações registradas

- Preview/tool.* e selection.set pendentes (MIX-006); save/open/storage pendentes (MIX-007). Replay completo (23 steps) **not run**; subset de 13 steps executado. Os expects de `validate`/`summary` no fixture pressupõem preview-commit (revision 5) e save (dirty false); no subset o estado final é revision 4 e dirty true — overrides documentados no runner, não escondem bug.
- Stacks de histórico não persistidos em v0.1 (formato .mixer3d não carrega history/session/tokens).
- `dirty` é estado de lifecycle declarado pelo host; comparação com digest salvo chega com storage (MIX-007).
- Writer serializado por run-to-completion (handlers puros/síncronos nesta fatia); confirmação do host resolvida antes do commit. Jobs assíncronos/preview chegam com MIX-006.
- `command-dispatcher.ts` > 300 linhas: justificado pela coesão do pipeline (etapas isoladas em helpers); revisão registrada.
- Census guard: nenhum schema de contrato usa `$dynamicRef`/`$dynamicAnchor` (teste `contract-schema-census.test.ts`, restrição ADR-003/D-M4-1a).

### Testes e evidência (MIX-005)

- `npm run check` → exit 0 (typecheck + lint + format:check + testes + build). **285 testes preservados byte-idênticos + 54 novos = 339** em `tests/unit/` e `tests/integration/`.
- Cobertura nova: replay subset determinístico (F-06 revisions 0→1→2→3→4, rev1==rev3 e redo==rev2 canônico; F-07 no-op; F-08 stale/wrong-target; F-09 retry dedup + payload divergente; F-12 ordem/contagem de eventos); patches/stacks/limites de histórico (fronteira exata/1 byte, cap, overflow sem descarte); cache LRU (contagem/bytes, geração, divergência, pós-eviction); emissor ordenado + falha de subscriber; census de keywords; pipeline (cap 256 KiB, JSON malformado, unknown/versão, auth antes do cache, auth revogada, output inválido antes do commit, locked, hemisfério q/-q, no-op preserva redo, history vazia, undo create+redo mesmos IDs, branch após undo, confirmação dirty, invalidação por geração, overflow com decisão do host, falha de subscriber não desfaz commit); gate de medição de byte cost.

## Implementação v0.1 — MIX-006 (seleção, sessões de preview e history.get)

Status: implementado na branch `task/mix-006-selection-preview` (baseline `4120e9f`). Escopo: `selection.set`, `tool.begin/update/cancel/commit` (preview de `object.transform`), `history.get` e refinamentos aditivos sobre o writer MIX-005. Autoridade semântica: [foundation-semantics.md](../10-contracts/foundation-semantics.md) (prevalece sobre ambiguidades). **Sem** save/open/storage (MIX-007); replay completo (23 steps) permanece **not run** — subset ampliado de 21 steps executado.

### Módulos e fluxo de dados

| Módulo | Responsabilidade |
|---|---|
| `src/editor/sessions/transform-preview.ts` | `TransformPreviewSession` (token opaco escopado a cliente+geração+source revision+snapshot fixo) + `PreviewRegistry` imutável (`withPreview`/`withoutPreview` puros) |
| `src/application/commands/handlers/set-selection.ts` | `selection.set`: IDs existentes/únicos/ordenados, active ∈ seleção (ratificação MIX-003 imposta aqui); outcome `selection` |
| `src/application/commands/handlers/tool-preview.ts` | `tool.begin/update/cancel/commit`: outcomes `preview`/`authoring`/`noChange` com `consumePreviewIdentifier`; reusa `isNoOpTransform` (hemisfério q/-q) |
| `src/application/queries/get-history.ts` | `history.get`: projeção read-only via `historyOutput` (fonte única, também usada por undo/redo) |
| `src/application/transactions/command-dispatcher.ts` | `WriterState.previews`; commits de sessão/preview separados do autoral; consumo de token só em commit aplicado; lifecycle descarta tokens; `tool.begin` exige target/revision |
| `src/application/commands/command-registry.ts` | `createFoundationSelectionPreviewRegistry` (adição): 16 handlers reais; composições MIX-004/005 preservadas |

`MutationContext` ganha `clientIdentifier`/`generation`/`previews` (somente-leitura); `MutationOutcome` ganha os kinds `selection` e `preview` e o campo opcional `consumePreviewIdentifier` em `authoring`/`noChange`. `QueryContext.history` é opcional (hosts sem histórico projetam stacks vazias; o dispatcher sempre injeta o histórico real). Handlers continuam puros: propõem sessão/registry/patch; o dispatcher é o único escritor.

### Ciclo de vida do token de preview

1. **begin** — preflight (documento aberto, objeto existe/unlocked, target/revision conferem); nenhum outro preview ativo do **mesmo cliente** (senão `CONFLICT`; cancelar explicitamente). Fixa `sourceDocument` (snapshot congelado, nunca relido durante o preview), `sourceRevision`, geração e cliente; `proposedTransform` = transform corrente; `previewRevision=0`; `canCommit=true`. Sem mutação autoral, sem evento.
2. **update** — parâmetros **absolutos** (não acumulam erro). Token do cliente + geração + source revision corrente; stale → `STALE_REVISION` sem mutação. `previewRevision` incrementa **só se os parâmetros mudarem**; idêntico (incl. equivalência q/-q) → `noChange`. `canCommit` reflete lock/objeto corrente.
3. **cancel** — descarte sem mutação, válido **mesmo com source stale**; token some do registry.
4. **commit** — `expectedRevision` obrigatório (pipeline, scope document). Revalida posse/geração/source revision/objeto/lock; aplica `replaceObjectTransform` **uma vez** via `commitAuthoring` (+1 revision, 1 entrada de Undo, 1 `ChangeSet`); consome o token em `applied` **e** `noChange`. No-op (TRS canônico exato, hemisfério q/-q só para comparação) → `noChange` sem history/evento/revision, token consumido. Rejeição (stale/locked/overflow cancelado) **preserva** o token para cancelamento.

Posse antes de detalhes: token de outro cliente → `PERMISSION_DENIED` com `documentRevision` null, sem IDs/revision na mensagem; token inexistente/consumido/geração anterior → `NOT_FOUND`. Lifecycle (`project.create`/open) descarta todos os tokens da geração anterior. Dedup MIX-005 aplica-se aos commands de tool: retry exato retorna o response cacheado (mesmo token); novo gesto exige novo `requestIdentifier`.

**Ownership writer-owned (D-M6-1/D-M6-2, revisão independente F01/F03):** tuples de transform são copiados no limite do writer — `tool.update` copia `proposedTransform` para o registry de preview; `object.transform` copia `patch.before`/`patch.after` (e o output) para a entrada de history; `object.createPrimitive` copia o transform e as dimensions da receita para `patch.object`/`patch.geometry` (D-M6-2). Estado do writer nunca aliasa memória mutável do caller: scratch reutilizado por gesto incremental incrementa `previewRevision` corretamente, e mutação do request após o dispatch não altera o valor previewado nem corrompe undo/redo (inclusive undo/redo de create). Dispatch por JSON string/bytes já era imune (parse fresco); a cópia protege o adapter in-process (UI).

### Session vs autoral

- `selection.set`: grant `session.control`+`document.read`; ordem fornecida preservada verbatim; duplicatas → `INVALID_INPUT` (`uniqueItems` canônico); active deve pertencer à seleção (ou null iff seleção vazia); ID inexistente → `NOT_FOUND`. **Zero** mudança de revision/history/redo/dirty; `changedIdentifiers` vazio; `ChangeSet` de sessão separado (`selectionChanged`, `previousRevision == documentRevision`) somente quando a seleção muda. `sanitizeSelection` após undo/redo continua removendo IDs inválidos sem re-selecionar (MIX-005); `selection.get` projeta a sessão verbatim.
- `tool.begin/update/cancel`: estado efêmero de sessão (`WriterState.previews`), sem `ChangeSet` (não há categoria de preview na v0.1; o output carrega o estado). `tool.commit` é o único caminho autoral do preview.
- `history.get`: query read-only, determinística, output `{undoCount, redoCount, canUndo, canRedo}` conforme catálogo; sem mutação.

### API com exemplos

```ts
import { createFoundationSelectionPreviewRegistry } from "./src/application/commands/command-registry.ts";
import { createCommandDispatcher } from "./src/application/transactions/command-dispatcher.ts";

const dispatcher = createCommandDispatcher({
  registry: createFoundationSelectionPreviewRegistry(), // 16 handlers reais; save/open planned
  clients: new Map([["owner", ["project.create", "document.read", "document.write", "session.control"]]]),
  createIdentifier: (category) => `${category}-${counter++}`, // "preview" é categoria de fila nova
  reportError: (diagnostic) => log(diagnostic),
});

// seleção: session command, sem expectedRevision; documentIdentifier opcional mas conferido
dispatcher.dispatch("owner", {
  commandIdentifier: "selection.set", schemaVersion: 1, requestIdentifier: "select-1",
  documentIdentifier: "document-001",
  arguments: { objectIdentifiers: ["object-001"], activeObjectIdentifier: "object-001" },
}); // → applied, documentRevision inalterado, changedIdentifiers []

// preview: begin fixa fonte; update absoluto; commit uma vez
const begin = dispatcher.dispatch("owner", {
  commandIdentifier: "tool.begin", schemaVersion: 1, requestIdentifier: "begin-1",
  documentIdentifier: "document-001", expectedRevision: 1,
  arguments: { operationIdentifier: "object.transform", objectIdentifier: "object-001" },
}); // → { previewIdentifier, sourceRevision: 1, previewRevision: 0, canCommit: true, proposedTransform }
dispatcher.dispatch("owner", {
  commandIdentifier: "tool.update", schemaVersion: 1, requestIdentifier: "update-1",
  arguments: { previewIdentifier: begin.output?.previewIdentifier,
    transform: { translation: [3, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] } },
}); // → previewRevision 1; documento intacto
dispatcher.dispatch("owner", {
  commandIdentifier: "tool.commit", schemaVersion: 1, requestIdentifier: "commit-1",
  documentIdentifier: "document-001", expectedRevision: 1,
  arguments: { previewIdentifier: begin.output?.previewIdentifier },
}); // → applied revision 2, 1 Undo, token consumido; repetir → NOT_FOUND
```

### Erros e discriminação (MIX-006)

| Situação | Código | Efeito |
|---|---|---|
| begin concorrente do mesmo cliente | `CONFLICT` | nenhum token novo; cancelar explicitamente |
| token de outro cliente | `PERMISSION_DENIED` | `documentRevision` null, sem detalhes |
| token inexistente/consumido/geração anterior | `NOT_FOUND` | sem mutação |
| update/commit com source revision obsoleta | `STALE_REVISION` | sem aplicar; token cancelável |
| commit com `expectedRevision` obsoleto | `STALE_REVISION` (pipeline) | sem aplicar |
| objeto locked (begin/commit/transform) | `LOCKED` | sem mutação; lock recheck no commit |
| seleção duplicada/active inválido | `INVALID_INPUT` | schema + ratificação MIX-003 |
| ID de seleção inexistente | `NOT_FOUND` | `relatedIdentifiers` com o ID |
| overflow de histórico no commit | `CANCELLED`/`RESOURCE_LIMIT` | token **não** consumido (rollback MIX-005) |

### Limitações registradas (MIX-006)

- Preview apenas de `object.transform` (v0.1); geometry/measurements via DTO ficam para fatias futuras. Sem ferramenta interativa/câmera/viewport (fora de escopo).
- Tokens não persistidos; lifecycle os descarta. Um preview ativo por cliente (não por objeto) — decisão da semântica v0.1.
- `selection.set` não tem `expectedRevision` (session command): a validade dos IDs é conferida contra o documento corrente no handler; corrida entre clientes é resolvida pelo writer serializado.
- Replay completo (23 steps) **not run** até MIX-007 (save/open). Subset de 21 steps executado; único override documentado: `summary.dirty` true (fixture pressupõe save excluído). `validate`/`summary` revision 5 conferem com o fixture **sem** override porque o preview-commit está incluído.
- O runner de 13 steps de MIX-005 (`foundation-replay.test.ts`) permanece byte-idêntico; o subset de 21 steps vive em `foundation-replay-preview.test.ts` (mesmo harness/fixture, registry MIX-006).
- `command-dispatcher.ts` > 300 linhas: coesão do pipeline justificada (commits de sessão/preview isolados em helpers); revisão registrada.

### Testes e evidência (MIX-006)

- `npm run check` → exit 0 (typecheck + lint + format:check + testes + build). **397 testes preservados byte-idênticos (main pós-MIX-007 fase 1) + 46 novos + 5 regressões de ownership (D-M6-1/D-M6-2) = 448** (30→33 arquivos).
- Cobertura nova: replay subset 21 steps (F-10 preview/cancel com fonte intacta, commit único rev 5/undo 3/golden cube, token consumido; F-11 select sem revision; F-12 ampliado com evento de sessão; F-05..F-09 preservados); negativos de preview (token alheio, duplicate begin, stale update/commit, cancel stale, token consumido/desconhecido, no-op commit sem history, hemisfério q/-q, invalidação por geração, locked em transform/begin/commit); seleção (ordem/dedup, active válido, undo create remove seleção inválida, redo restaura IDs sem re-selecionar, capability negada); `history.get` (contagens, determinismo, read-only, cliente read-only); availability real (16 handlers, save/open planned) + schemas/examples canônicos; guards de chamada direta dos handlers e pureza do registry de preview; regressões de ownership D-M6-1/D-M6-2 (identidade não-aliased do proposedTransform, scratch-reuse incrementa previewRevision, commit aplica valor previewado após mutação do caller, undo/redo íntegros após mutação do transform no limite autoral, undo/redo de create restauram transform/dimensions originais após mutação do caller).

## Implementação v0.1 — MIX-007 fase 2 (save/open como comando, extensão de lifecycle e persistência)

Status: implementado na branch `task/mix-007-save-open` (baseline `bebaccd`). Escopo: handlers `project.save`/`project.open` reutilizando o codec/ports da fase 1, extensão do contrato de lifecycle no dispatcher (revision salva/dirty/checkpoint digest), bindings no registry e replay determinístico completo (23 steps). Autoridade semântica: [foundation-semantics.md](../10-contracts/foundation-semantics.md) (§Document lifecycle e dirty, §Regras por ação — prevalece) e [storage-and-security.md](../10-contracts/storage-and-security.md) (§Save/open). **Sem** OPFS robusto/migrations/glTF externo/browser file adapter (MIX-010); `downloadInitiated` é semântica reservada ao adapter browser futuro, não implementada aqui.

### Módulos e fluxo de dados

| Módulo | Responsabilidade |
|---|---|
| `src/application/commands/handlers/project-save.ts` | `createProjectSaveHandler(storage, hash)`: encode do snapshot corrente (valida + digest dos bytes reais) → `storage.write` → propõe outcome `checkpoint` (savedRevision/contentDigest/durability). Não limpa dirty nem registra checkpoint. |
| `src/application/commands/handlers/project-open.ts` | `createProjectOpenHandler(storage, hash)`: `storage.read` (bytes limitados pelo port) → `decodeMixer3d` (staging strict: ZIP/manifest/checksums/schema/semântica ANTES da troca) → propõe outcome `lifecycle` com revision salva/dirty false/checkpoint digest. |
| `src/application/commands/handlers/mutation-handler.ts` | `AsyncMutationHandler` (I/O externo); outcome `lifecycle` ganha `savedRevision?/dirty?/checkpointDigest?` (create omite → 0/true/null); novo outcome `checkpoint`; `storageFailureOutcome` traduz falha de storage/codec para código canônico. |
| `src/application/transactions/command-dispatcher.ts` | Preflight síncrono compartilhado (`prepare`); `dispatch` (sync) + `dispatchAsync` (aguarda handlers de I/O); `WriterState.savedCheckpoint`; `commitLifecycle` estendido (open) e `commitCheckpoint` (save); target capturado antes do staging/I/O e revalidado no commit. |
| `src/application/commands/command-registry.ts` | `createFoundationStorageRegistry(storage, hash)` (adição): 18 handlers reais (6 queries + 12 commands), save/open disponíveis com `requiresAsyncDispatch`; composições MIX-004/005/006 preservadas. |
| `src/infrastructure/storage/project-storage.ts` | `StorageWriteSuccess.durability` ganha `downloadInitiated` (reservado ao browser MIX-010; memory/Node nunca o reportam). Codec/ports da fase 1 reutilizados sem alteração. |

Fluxo save: envelope → preflight (cap/shape/descriptor/auth/dedup/input/target+revision) → handler assíncrono encode+write → `validateOutput` → `commitCheckpoint`: revalida identidade/geração capturadas (substituição durante I/O → `CONFLICT`), registra checkpoint e deriva dirty (revision corrente == salva → false; avançou no I/O → true), emite `saved` sem avançar revision. Fluxo open: preflight → handler read+decode (staging) → `commitLifecycle`: revalida target/revision/geração capturados, resolve confirmação de dirty do host, troca documento (revision salva, dirty false, checkpoint), nova geração+session, history/tokens reset, emite `documentOpened`.

### Entrada assíncrona e writer serializado

`dispatch` permanece síncrono para os 16 comandos sem I/O (MIX-005/006 byte-idênticos). `dispatchAsync(client, request): Promise<CommandResponse>` executa o **mesmo pipeline** (preflight/commit compartilhados), aguardando handlers de I/O externo. O target (identidade+revision+geração) é capturado **antes** do await; nenhum lock é segurado através do I/O ou da confirmação do host. Se o documento muda durante o I/O, o commit revalida e rejeita (`CONFLICT` para substituição; save registra a revision salva e o dirty segue o conteúdo corrente vs o digest salvo). Comandos com `requiresAsyncDispatch` rejeitam pela entrada síncrona **sem executar o handler** (nenhum efeito colateral vazado). O host que compõe `createFoundationStorageRegistry(storage, hash)` injeta o **mesmo `Sha256Port`** em `DispatcherDependencies.hash` para o dirty content-based.

### Lifecycle, dirty e checkpoint

- `project.create`: revision 0, dirty true, `savedCheckpoint` null (comportamento MIX-005 preservado).
- `project.open`: carrega a revision salva do arquivo, dirty false (checkpoint estabelecido), respeita o `documentIdentifier` do arquivo, nova `documentSessionIdentifier`, history/selection/tokens reset. Open do mesmo documento mantém ID/revision salva + nova session/history vazio.
- `project.save`: **não** muda a revision autoral nem cria entrada de Undo; registra `savedCheckpoint {documentIdentifier, revision, digest}`.
- **Dirty é content-based (P2-F01):** `dirty = savedCheckpoint === null ? true : sha256(canonicalJson(document)) !== savedCheckpoint.digest` — comparação do CONTEÚDO autoral corrente com o digest do checkpoint, **não da revision** (document-and-mathematics.md / foundation-semantics.md). Undo/redo ou change-then-revert podem voltar ao conteúdo salvo numa revision DIFERENTE → dirty **false**. Aplicado em `commitAuthoring`, `commitHistory` e `commitCheckpoint` (save compara com o digest recém-salvo). Sem checkpoint → dirty true. O hash é o `Sha256Port` injetado pelo host; sem hash não há como verificar conteúdo → conservadoramente dirty true (nunca declara limpo sem comparar). Custo: um SHA-256 sobre o canonical JSON por commit autoral/history quando há checkpoint — O(tamanho do documento), aceitável nos caps v0.1 (≤16 MiB).
- `downloadInitiated` ≠ `confirmed`: write sem confirmação de gravação (adapter browser futuro) não registra checkpoint, não limpa dirty e não emite `saved`. Memory (`volatile`) e Node (`persistent`) confirmam a gravação → `confirmed`.
- Eventos: `documentOpened` após substituição (open) e `saved` (save confirmed) não avançam revision (`previousRevision == documentRevision`).

### API com exemplos

```ts
import { createFoundationStorageRegistry } from "./src/application/commands/command-registry.ts";
import { createCommandDispatcher } from "./src/application/transactions/command-dispatcher.ts";
import { createMemoryProjectStorage } from "./src/infrastructure/storage/memory-project-storage.ts";
import { createNodeSha256 } from "./src/infrastructure/storage/node-sha256.ts";

const storage = createMemoryProjectStorage(); // ou createNodeProjectStorage({rootDirectory, grants})
const hash = createNodeSha256(); // o MESMO hash vai para o registry e para o dispatcher (dirty content-based)
const dispatcher = createCommandDispatcher({
  registry: createFoundationStorageRegistry(storage, hash),
  clients: new Map([["owner", ["project.create", "project.save", "project.open", "document.read", "document.write", "filesystem.readGranted", "filesystem.writeGranted", "session.control"]]]),
  createIdentifier: (category) => `${category}-${counter++}`,
  reportError: (diagnostic) => log(diagnostic),
  hash, // P2-F01: dirty compara sha256(canonicalJson(document)) com savedCheckpoint.digest
  // confirmDirtyReplacement: decisão do host para substituir documento dirty (default recusar)
});

// save/open são assíncronos (I/O externo): use dispatchAsync
const saved = await dispatcher.dispatchAsync("owner", {
  commandIdentifier: "project.save", schemaVersion: 1, requestIdentifier: "save",
  documentIdentifier: "document-001", expectedRevision: 5,
  arguments: { resourceIdentifier: "fixture-file" },
}); // → { savedRevision: 5, contentDigest: "<64 hex>", durability: "confirmed" }
const opened = await dispatcher.dispatchAsync("owner", {
  commandIdentifier: "project.open", schemaVersion: 1, requestIdentifier: "open",
  documentIdentifier: "document-001", expectedRevision: 5,
  arguments: { resourceIdentifier: "fixture-file" },
}); // → revision salva 5, dirty false, nova session, history vazio
```

### Erros e discriminação (MIX-007)

| Situação | Código | Efeito |
|---|---|---|
| save/open sem target/revision (save) ou target errado | `INVALID_INPUT`/`CONFLICT`/`STALE_REVISION` | pipeline; sem I/O |
| resource sem capability do host (Node grant) | `PERMISSION_DENIED` | `documentRevision` null |
| cliente sem capability | `PERMISSION_DENIED` | `documentRevision` null |
| arquivo hostil/corrompido/truncado/duplicata/traversal | `INVALID_DOCUMENT` | staging rejeita; documento/history/seleção/arquivo anteriores intactos |
| schema futuro do manifest/document | `UNSUPPORTED_SCHEMA_VERSION` | sem substituir arquivo |
| limite de bytes/zip bomb | `RESOURCE_LIMIT` | sem substituir |
| falha de I/O (read/write) | `IO_ERROR` | preserva arquivo anterior + documento; dirty não limpo |
| documento substituído durante I/O (open/save) | `CONFLICT` | sem troca / sem checkpoint |
| dirty sem confirmação do host (open) | `CANCELLED` | preserva documento/history/seleção/arquivo |
| output de handler inválido antes do commit | `INTERNAL_ERROR` | rollback, sem ChangeSet |

### Limitações registradas (MIX-007 fase 2)

- `downloadInitiated` é semântica de contrato reservada ao adapter browser (MIX-010); nenhum adapter shipping a reporta. Testado em nível de comando com port stub do host (não é adapter browser real).
- Save memory adapter confirma bytes armazenados (`volatile`); não prova atomicidade no browser/Node real. Node adapter: rename atômico POSIX same-filesystem, sem fsync de diretório (limitações declaradas na fase 1).
- Autosave/recovery OPFS, multiple tabs, migrations e browser file adapter permanecem no roadmap (MIX-010+); não implementados nem fingidos.
- `command-dispatcher.ts` > 300 linhas: coesão do pipeline justificada (preflight/commits isolados em helpers); revisão registrada.
- **Dedup in-flight (P2-F02, débito aceitável v0.1):** o `cache.store` do dedup ocorre só no commit; dois `dispatchAsync` concorrentes com o mesmo requestIdentifier+payload ambos passam o preflight e ambos executam o I/O. Saves idênticos concorrentes → ambos applied, write executado duas vezes com bytes idênticos do mesmo snapshot capturado (last-wins inócuo, checkpoint consistente); opens idênticos concorrentes → o primeiro applied, o segundo `CONFLICT` pela revalidação de geração (geração avança uma vez, único `documentOpened`, sem troca dupla). Retries **sequenciais** são deduplicados (cache hit, sem novo I/O). As cláusulas de dedup do contrato alvo retries; concorrência in-flight não é explicitamente coberta. Para single-user local-first v0.1 com retries sequenciais é aceitável (sem corrupção/troca dupla); coalescing in-flight fica como hardening futuro.

### Testes e evidência (MIX-007 fase 2)

- `npm run check` → exit 0 (typecheck + lint + format:check + testes + build). **448 testes preservados byte-idênticos + 43 novos = 491** (33→37 arquivos de teste). Novos: replay completo 4 + save/open como comando 33 (inclui 6 regressões P2-F01 de dirty content-based) + extensão de lifecycle 5 + F01 streaming 1. Bundle 568,46/146,57 kB (delta 0; application/storage fora do grafo do entry browser).
- Cobertura nova: replay completo determinístico de 23 steps **sem overrides** (`foundation-replay-full.test.ts`; save/open incluídos → validate/summary revision 5 + dirty false conferem com o fixture); F-13 (digest igual save/open, revision salva, nova session/history reset); F-12 completo (eventos autorais/lifecycle/sessão + `saved` + `documentOpened` sem avanço de revision); save/open como comando (`save-open-commands.test.ts`: positivos, stale/wrong/missing target, permissões, dirty confirmation cancel/accept, stale during I/O save/open, documento substituído durante I/O, `downloadInitiated ≠ confirmed`, IO failure preservando arquivo+documento, open do mesmo documento, arquivo hostil F-15 — checksum/future schema/traversal/duplicata/truncado/zip bomb — e Node adapter real same-filesystem); extensão de lifecycle isolada (`dispatcher-lifecycle.test.ts`); F01 semântica streaming fflate (`storage-streaming-limitation.test.ts`).
- F-13/F-14/F-15 exercitados em nível de **COMANDO** (antes apenas codec/port na fase 1). Replay completo agora executado; subsets de 13/21 steps de MIX-005/006 permanecem byte-idênticos.
- **P2-F01 (rodada corretiva):** regressões de dirty content-based — create→cube→save→transform→undo de volta ao conteúdo salvo → dirty false + `project.getSummary` false; transform-away-and-back → false; open→transform→undo → false; transform+undo durante I/O de save → false; redo após undo-back → true de novo; re-save do mesmo conteúdo → false. Verificado via dispatch real + readState + getSummary (`save-open-commands.test.ts`).

## Implementação v0.1 — MIX-008 (CLI e replay determinístico)

Status: implementado na branch `task/mix-008-cli-replay` (baseline `4f32dcb`). Escopo: CLI `list/describe/execute/query/replay` sobre o **mesmo dispatcher** da UI/testes, runner determinístico de fixtures (23 steps do `foundation-replay.json`), entry Node nativo e paridade CLI vs dispatcher (F-17 parcial). **Sem** MCP/bridge/browser renderer (MIX-009/010); sem histórico cross-process. Autoridade: [automation-and-evidence.md](../10-contracts/automation-and-evidence.md) §CLI e [fixtures/README.md](../10-contracts/fixtures/README.md) §Replay v1.

### Módulos e fluxo de dados

| Módulo | Responsabilidade |
|---|---|
| `src/automation/cli/run-cli.ts` | Tradução argv/stdin → dispatcher; gate de kind execute/query; stdout JSON, stderr logs, exit codes |
| `src/automation/cli/cli-arguments.ts` | Parsing de argv em comando discriminado (usage inválido → exit 2) |
| `src/automation/cli/cli-exit-codes.ts` | Mapeamento status/diagnóstico → exit 0/2/3/4/5 (contrato §CLI) |
| `src/automation/cli/replay-fixture.ts` | Validação de fronteira do fixture e do host confiável (unknown → tipado) |
| `src/automation/cli/replay-references.ts` | `$from`/JSON Pointer RFC 6901 e comparação parcial (arrays exatos) |
| `src/automation/cli/replay-expectations.ts` | Avaliação dos expects contra response + `readState()` autorizado |
| `src/automation/cli/replay-runner.ts` | Dispatcher vivo em processo; filas de ID; relatório com canonicalJson por passo |
| `src/automation/cli/identifier-queue.ts` | Gerador determinístico por categoria (fila do host + fallback `${category}-${nnn}`) |
| `src/automation/cli/granted-storage.ts` | Grant de `authorizedResources` sobre o port memory; composição do storage confiável |
| `src/entries/node.ts` | Entry CLI: hook JSON, cap de stdin, ports Node (storage/hash) e config confiável do fixture |

A automation não duplica lógica de domínio: discovery/validação/commit são do registry/dispatcher inalterados (MIX-004–007). Adapters concretos (memory/Node) e o hash são injetados pelo entry; `automation/cli` é isomórfico (sem `node:*`), então a guarda do bundle browser e o typecheck browser continuam passando sem exceções novas.

### Invocação, stdout/stderr e exit codes

O script `npm run mixer` proposto no contrato depende de `package.json` (fora do write scope de MIX-008; consolidação do lead). A invocação real é o entry nativo:

```bash
node src/entries/node.ts commands list
node src/entries/node.ts commands describe object.transform
node src/entries/node.ts commands execute [--client owner|readOnly] < envelope.json
node src/entries/node.ts commands query [--client owner|readOnly] < envelope.json
node src/entries/node.ts commands replay < docs/10-contracts/fixtures/foundation-replay.json
```

Sem argumentos, o entry preserva o relatório de runtime headless (comportamento MIX-001, teste byte-idêntico). **stdout = somente JSON** (um valor por invocação); **stderr = logs/diagnósticos** (vazio em sucesso). Exit codes do contrato:

| Exit | Significado | Mapeamento |
|---|---|---|
| 0 | success/noChange/ok | status `ok`/`applied`/`noChange`; replay com todos os expects passando |
| 2 | invalid input/contract | usage/argv; JSON malformado; `INVALID_INPUT`/`UNKNOWN_COMMAND`/`UNSUPPORTED_SCHEMA_VERSION`/`RESOURCE_LIMIT`/`INVALID_DOCUMENT`; fixture inválido; expects de replay falhando |
| 3 | rejected business/permission/stale | `STALE_REVISION`/`PERMISSION_DENIED`/`NOT_FOUND`/`NOT_AVAILABLE`/`CONFLICT`/`LOCKED`/`UNSUPPORTED_TOPOLOGY`/`NEEDS_CONFIRMATION` |
| 4 | IO/internal | `IO_ERROR`/`INTERNAL_ERROR`; exceção inesperada |
| 5 | cancelled | status `cancelled` ou diagnóstico `CANCELLED` |

`execute`/`query` leem o envelope JSON crudo de stdin e o entregam ao `dispatchAsync` — cap de 256 KiB, parse e validação são autoridade do pipeline; o adapter acrescenta apenas o **gate de kind** (descriptor de query não passa por `execute` e vice-versa; read-only não é burlável) e o cap de transporte de stdin antes do parse. `--client` seleciona um cliente da configuração confiável do host (capabilities do fixture); cliente desconhecido → `PERMISSION_DENIED` sem divulgar estado. Chamadas isoladas **não compartilham estado** entre processos: cada invocação compõe um dispatcher novo (sem documento); contexto explícito vem do replay com fixture, nunca de sessão fictícia.

### Runner determinístico de replay

Host é configuração **confiável** lida do fixture (capabilities por cliente, filas de ID por categoria, storage/grants), validada na fronteira — jamais input público de MCP. O runner:

1. resolve apenas objetos com **exatamente** `{$from, pointer}` contra responses de steps anteriores (JSON Pointer RFC 6901, escaping `~0`/`~1`); referência a step inexistente → erro explícito exit 2; objetos com keys extras são dados inertes; sem eval/rede/arquivos;
2. mantém um **dispatcher vivo em processo** entre os 23 steps (`dispatchAsync`, inclusive save/open);
3. injeta filas de ID determinísticas por categoria e **captura os IDs reais** nos outputs (`document-001`/`object-001`/`geometry-001`);
4. compara `status`/`code`/`revision`/`outputContains` (parcial recursivo, arrays exatos)/`history`/`documentGolden` (canonicalJson D2)/`unchangedSincePrevious` (digest+revision+stacks)/`newDocumentSession` (geração, tokens, histórico, sessão) contra o response e o `readState()` autorizado;
5. emite relatório JSON com response inteiro e `documentCanonicalJson` por passo + estado final — evidência de paridade sem normalização.

Storage: `host.storage.kind "memory"` usa o adapter em memória com camada de grants `authorizedResources` do host (resourceIdentifier opaco sem grant → `PERMISSION_DENIED`); `"node"` usa o adapter Node real (`rootDirectory` + mapa de grants opacos, contenção/symlink/caps herdados de MIX-007). Nenhum path livre no envelope; arquivos só por resource grant de configuração confiável de teste.

### Import attributes JSON (item diferido de MIX-004 — resolvido)

Node ESM nativo (Node ≥24, verificado em v26.13.0) exige `with { type: "json" }` para importar JSON; os imports canônicos de `src/application` (escopo congelado) não têm o atributo. Resolução em duas partes, sem alterar application/configs:

- Arquivos próprios (entry Node e testes novos) importam JSON **com** `with { type: "json" }` — aceito por Node nativo, Vite 8/vitest e tsc/svelte-check (module ESNext + resolveJsonModule).
- O entry registra um hook síncrono `registerHooks({ load })` de `node:module` restrito à **whitelist das 3 URLs JSON canônicas** que a application importa sem atributo: `docs/10-contracts/foundation-commands.json`, `docs/10-contracts/command-envelope.schema.json` e `src/application/commands/draft-2020-12-meta-schema.bundle.json` (dado confiável do repo, validado por `JSON.parse` antes de traduzir em módulo ES com default export — a mesma tradução que Vite/vitest já fazem). **Qualquer outra URL** (fora do repo, `node_modules`, `require()` CJS, `.json` arbitrário) cai no loader nativo via `nextLoad`; no caminho CJS o contexto chega com `importAttributes` undefined em runtime e é guardado com optional chain (review F01/F02). Imports **com** atributo passam intactos ao loader nativo. O hook é registrado antes do import dinâmico do grafo CLI/application; dados de fixture/envelope nunca viram módulo (entram por stdin como dados). Não é shell/eval: nenhum código vindo de fixture é executado.

Alternativas consideradas: adicionar atributos em `src/application` (proibido no write scope — exigiria decisão do orquestrador) e bundling do entry Node (mudança de config proibida). A guarda `mixer3d-reject-server-only-modules` continua passando: o entry Node e `node:*` não entram no bundle browser; `automation/cli` é isomórfico e fica fora do grafo do entry browser (delta de bundle 0).

### Paridade CLI vs dispatcher (F-17 parcial)

Os mesmos 23 steps executados (a) pelo runner CLI in-process e (b) por processo Node real (`node src/entries/node.ts commands replay`) produzem estado autoral **equivalente** ao dispatcher direto (harness MIX-007 inalterado): responses inteiras iguais (IDs reais, diagnostics, outputs, `changedIdentifiers`, `historyEntryIdentifier`), `canonicalJson` por passo igual e estado final igual (revision 5, dirty false, histórico resetado pelo open). Nenhuma diferença autoral é normalizada; um teste negativo demonstra que a comparação detecta diferença de canonicalJson. F-17 completo (MCP real) permanece com MIX-009.

### Testes e evidência (MIX-008)

- `npm run check` → exit 0 (typecheck + lint + format:check + testes + build). **491 testes preservados byte-idênticos + 52 novos = 543** (37→41 arquivos): `cli-commands.test.ts` (19), `cli-replay.test.ts` (18), `cli-parity.test.ts` (4), `cli-node-entry.test.ts` (11).
- **Rodada corretiva (review independente F01/F02/F03):** hook com whitelist das 3 URLs + guard optional-chain para o contexto CJS (`require()` de `.json` arbitrário no processo do entry não quebra; JSON fora da whitelist não é interceptado); record de responses do runner com **null prototype** e lookup `Object.hasOwn` — `$from:"constructor"/"toString"/"__proto__"` resolve como step desconhecido (exit 2). Regressões novas: require CJS + tradução fiel da whitelist (subprocesso real), fallthrough nativo, keys de protótipo via replay e via `resolveFrom`. O harness frozen (`dispatcher-harness.ts`) permanece byte-idêntico com o débito herdado registrado.
- Replay completo de 23 steps via CLI: exit 0, stderr vazio, todos os expects do fixture passando (F-06–F-13 exercitados via CLI); determinismo in-process e cross-process (stdout byte-idêntico).
- Negativos: JSON malformado (envelope e fixture), unknown command, usage/argv, exit codes 0/2/3/4/5, grant ausente (memory e Node), referência a step inexistente, `{$from,pointer,extra}` inerte, strings eval/shell como dados, shapes inválidos de fixture, gate de kind, cliente sem capability, cap de stdin.
- Storage Node real via CLI: fixture com grants de teste grava `.mixer3d` em root autorizado (23 passos, exit 0).
- Bundle browser: guarda passa no build; delta 0 kB (automation fora do grafo browser).

### Limitações registradas (MIX-008)

- Sem histórico/estado cross-process: cada invocação isolada é um dispatcher novo; contexto explícito só via replay com fixture/projeto.
- MCP/bridge não implementados (MIX-009); `npm run mixer`/`agent:mcp` dependem de `package.json` (consolidação do lead).
- `list` sem filtros/paginação (propostos para MCP no contrato); discovery ordenado available-only já conforme F-05.
- `--client` é seleção de cliente da config confiável do harness local, não autenticação de cliente remoto; grants valem somente para configuração de teste concedida.
- Adapter memory é volátil; atomicidade/durabilidade do adapter Node herdadas de MIX-007 (rename same-filesystem, sem fsync de diretório).
- O hook JSON do entry vale para o processo Node nativo; sob vitest/Vite a tradução de JSON é do próprio bundler (comportamento preservado).

## Sessões de ferramenta
begin → preflight → snapshot → update preview → diagnostics → commit/cancel. Fonte fixa evita drift; valores absolutos do gesto, não acumular erro. Preview pode ser aproximada com qualidade declarada, commit valida resultado definitivo. Commit falha se revisão obsoleta ou transação expirada; Cancel nunca modifica documento. Entrada numérica, clique-mover-clique, mouse/pen, teclado e agentes usam a mesma operação. Preview token vinculado a sessão/cliente, alvo e revisão.

A fatia v0.1 real (token opaco, fonte fixa, `previewRevision`, consumo único, erros canônicos) está implementada em MIX-006 — ver [Implementação v0.1 — MIX-006](#implementação-v01--mix-006-seleção-sessões-de-preview-e-historyget).

Undo: patches de propriedades/posições/keyframes; patch topológico ou snapshot parcial; tiles raster alterados; restaurar remaps e dependências. Limite em bytes, aviso antes de descarte. Undo/redo comandos próprios; mudança nova invalida redo.

## Testabilidade obrigatória
Testar por chamada direta, CLI, MCP e UI: mesma entrada e estado inicial → mesmo resultado autoral (normalizar IDs/tempo seeded em fixtures). Verificar erro, no-op, cancel, revisão, autorização, undo/redo, roundtrip, estabilidade. Não depender de coordenadas de mouse para testar regra geométrica. UI precisa testes reais de foco, gestos e render independentemente. Expor capabilities e exemplos para agentes. Toda feature nova é bloqueada sem descriptor, handler, tests, documentação, adaptação de automação e evidência.
