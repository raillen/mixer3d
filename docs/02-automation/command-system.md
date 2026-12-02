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
- Entry Node nativo com import attributes `with { type: "json" }` adiado para MIX-008; imports JSON atuais funcionam sob Vite/vitest/tsc (moduleResolution bundler). Entries não foram alterados.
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

## Sessões de ferramenta
begin → preflight → snapshot → update preview → diagnostics → commit/cancel. Fonte fixa evita drift; valores absolutos do gesto, não acumular erro. Preview pode ser aproximada com qualidade declarada, commit valida resultado definitivo. Commit falha se revisão obsoleta ou transação expirada; Cancel nunca modifica documento. Entrada numérica, clique-mover-clique, mouse/pen, teclado e agentes usam a mesma operação. Preview token vinculado a sessão/cliente, alvo e revisão.

Undo: patches de propriedades/posições/keyframes; patch topológico ou snapshot parcial; tiles raster alterados; restaurar remaps e dependências. Limite em bytes, aviso antes de descarte. Undo/redo comandos próprios; mudança nova invalida redo.

## Testabilidade obrigatória
Testar por chamada direta, CLI, MCP e UI: mesma entrada e estado inicial → mesmo resultado autoral (normalizar IDs/tempo seeded em fixtures). Verificar erro, no-op, cancel, revisão, autorização, undo/redo, roundtrip, estabilidade. Não depender de coordenadas de mouse para testar regra geométrica. UI precisa testes reais de foco, gestos e render independentemente. Expor capabilities e exemplos para agentes. Toda feature nova é bloqueada sem descriptor, handler, tests, documentação, adaptação de automação e evidência.
