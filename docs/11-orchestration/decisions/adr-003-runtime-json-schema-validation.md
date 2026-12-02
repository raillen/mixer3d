# ADR-003 — Runtime JSON Schema validation for the command dispatcher

- **Status:** accepted (orquestrador lead, 2026-12-02). Rascunho proposto por architect-mix004 (`qwen-gmail/qwen4-max`, effort xhigh, somente leitura).
- **Data:** 2026-12-02
- **Task:** [MIX-004](../tasks/MIX-004.md)
- **Baseline de análise:** `d4eb822` (main); worktrees MIX-003/MIX-012 em `ad6d0dc`.
- **Dependência aprovada:** `@cfworker/json-schema@4.1.7` (MIT, zero transitivos) — instalação somente na execução de MIX-004, após aceite de MIX-003. Nada instalado nesta decisão.

## Contexto

MIX-004 exige "Validar schema Draft 2020-12 usando dependência aprovada no spike/ADR". ADR-001 apenas adiou o SDK MCP para MIX-009; não aprovou validador. O contrato [dispatcher-and-transactions.md](../../10-contracts/dispatcher-and-transactions.md) exige "validação runtime derivada de uma autoridade, não manter validação TypeScript e JSON incompatíveis". O catálogo [foundation-commands.json](../../10-contracts/foundation-commands.json) declara: "Registry runtime must be generated from or checked against these descriptors; no second authoritative schema".

Forças verificadas na análise:

- **Autoridade única:** 18 descriptors (12 commands, 6 queries — contagem executada), cada um com `inputSchema` + `outputSchema`, mais o envelope com 3 definições (`request`, `response`, `diagnostic`). Censo de keywords executado sobre os schemas do contrato: usa apenas `type, const, enum, pattern, minLength/maxLength, minimum/maximum, required, properties, additionalProperties, items, uniqueItems, maxItems, anyOf, allOf, if/then/else, not, $defs, $id, $schema` e anotações (`title/description/examples`). **Não usa** `format`, `$dynamicRef`, `$dynamicAnchor`, `unevaluatedProperties/Items`, `prefixItems`, `dependentRequired/Schemas`, nem `$ref` remoto (os 7 `$ref` de document-v1.schema.json são internos `#/$defs/...`). Nenhum schema do contrato precisa de `ajv-formats`.
- **Dois runtimes:** bundle browser com guarda que rejeita builtins Node/MCP (plugin existente, ADR-001); entry Node nativo com `erasableSyntaxOnly`; TypeScript 6.0.3 strict, `verbatimModuleSyntax`, `isolatedModules`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`.
- **Diagnóstico:** erros canônicos com `fieldPath` opcional (JSON Pointer), `relatedIdentifiers` obrigatório, `message` ≤ 2048, `fieldPath` ≤ 512; discriminação INVALID_INPUT (estrutural) vs INVALID_DOCUMENT (documento carregado) vs UNSUPPORTED_SCHEMA_VERSION (versão futura) vs UNKNOWN_COMMAND (antes do handler).
- **Finite numbers:** JSON Schema não rejeita NaN/Infinity em chamadas TS diretas (`type: "number"` aceita ambos em JS); validação estrutural não substitui guards finitos, de norma quaternion, IDs, auth e revision. Guards já existem em `src/engine/mathematics/value-guards.ts` e o padrão de resultado discriminado em `result.ts`. MIX-003 D1/D6 estendem esse padrão ao documento.
- **Licenças:** licença do código próprio pendente (ADR-001); candidatos MIT/Apache/BSD, sem GPL. Varredura do lockfile atual: 205 entradas, MIT/Apache-2.0/MPL-2.0/BSD/ISC/BlueOak, nenhuma GPL.
- **MCP forward-compat:** `@modelcontextprotocol/sdk@1.32.2` declara peer `@cfworker/json-schema ^4.1.1` (verificado via `npm view`). Escolher o mesmo validador agora evita duas bibliotecas de validação em MIX-009.
- **Bundle:** baseline browser 568,46 kB min / 146,57 kB gzip (evidência do ADR-001), já com aviso de chunk >500 kB por Three.js. Qualquer delta do validador precisa ser medido no build real.

## Alternativas consideradas

Metadados reais coletados em 2026-12-02 via `npm view` (registry acessível). Tamanhos são `dist.unpackedSize` (pacote publicado, não bundle medido).

| Opção | Metadados verificados | Prós | Contras |
|---|---|---|---|
| **A. Ajv 8.20.0** (`ajv/dist/2020`) | MIT; deps: `fast-deep-equal ^3.1.3`, `fast-uri ^3.0.1` (resolve 3.1.9, BSD-3-Clause), `json-schema-traverse ^1.0.0`, `require-from-string ^2.0.2`; unpacked 1.033.496 B; **5 pacotes novos**; último publish 2026-04-24 | Draft 2020-12 completo; meta-schemas oficiais embutidos + `validateSchema` default + strict mode; erros ricos (`instancePath`, `keyword`, `params`, `message` — documentado, não exercitado); `allErrors` | Compilação via `new Function` (**verificado no fonte publicado**) → exige CSP `unsafe-eval` ou pré-compilação; compatibilidade com a guarda do bundle **não verificada**; sem `exports`/`browser` field; maior superfície; duplicaria validador em MIX-009 |
| **B. @cfworker/json-schema 4.1.7** | MIT; **zero dependências**; unpacked 398.034 B; **1 pacote novo**; último publish 2026-11-28; ESM+CJS com `exports` e tipos próprios | Interpretador sem `eval`/`new Function` (CSP-safe por construção); drafts 4/7/2019-09/2020-12; validado contra JSON-Schema-Test-Suite (~4.500 asserções, README); `shortCircuit=false` emite todos os erros; `instanceLocation` = JSON Pointer → `fieldPath`; peer do SDK MCP ^4.1.1 → dedupe em MIX-009 | Sem strict-mode de autoria de schema (registro valida descriptors contra meta-schema oficial vendorizado); mensagens sem `params` estruturados; lacunas documentadas (`$dynamicRef` parcial, `unevaluated*`+dynamicRef, format-asserção, refs remotos, IDN/IRI) — **nenhuma usada pelos contratos atuais**; lista de lacunas lida do master, não da tag 4.1.7 (indicativa); `validate(instance: any)` no d.ts (wrapper nosso recebe `unknown`); `const enum OutputFormat` no d.ts — não importar (isolatedModules); mais lento que código compilado (não medido) |
| **C. Validadores manuais derivados do JSON** | 0 dependências | Sem suprimento novo | **37+ espelhos manuais** (18×2 + envelope×3) = exatamente a divergência TS↔JSON que o contrato proíbe; não escala. O espelho manual de MIX-003 D6 é exceção limitada (1 schema + invariantes semânticas inexpressáveis em JSON Schema, com fixtures) |
| **D. Codegen build-time** | Ferramentas não avaliadas em runtime | Tipos derivados; sem eval em runtime; startup rápido | Custo de tooling + artefatos + drift check desproporcional a 18 descriptors; benefício não comprovado; reavaliar com gatilhos medidos |

Variante rejeitada de A: "reusar ajv já instalado" — `npm ls ajv` mostra apenas `ajv@6.15.0` transitivo de `eslint` (dev-only, draft-07). Não atende Draft 2020-12 nem fronteira de runtime.

## Decisão

**Opção B — `@cfworker/json-schema`, versão exata `4.1.7`, dependência de runtime direta**, instalada somente na execução de MIX-004.

Justificativa:
1. Menor superfície que atende 100% do censo de keywords dos contratos (1 pacote, 0 transitivos, MIT).
2. Sem `eval` e sem builtins Node por construção → compatível com a guarda do bundle e CSP estrita futura (passagem da guarda deve ser provada no build de MIX-004).
3. Autoridade única preservada: runtime importa os JSON canônicos de `docs/10-contracts/` (sem cópia, sem segunda fonte).
4. Alinhamento MIX-009: peer `^4.1.1` do SDK MCP → uma única biblioteca de validação.

Forma mínima no código (sem framework de validação):
- Um módulo em `application/commands` encapsula a classe `Validator` da biblioteca (adapter de biblioteca, exceção justificada) e expõe funções puras com união discriminada no padrão `MathematicsResult`/MIX-003 D1: `validateEnvelopeRequest`, `validateEnvelopeResponse`, `validateArguments(descriptor, …)`, `validateOutput(descriptor, …)`. `instanceLocation` → `fieldPath`; `relatedIdentifiers: []` sempre emitido.
- Registro por função de composição explícita do host (sem singleton global): carrega catálogo + envelope, valida cada schema contra meta-schema oficial 2020-12 vendorizado (proveniência registrada), rejeita duplicata/conflito/versão desconhecida, instancia `Validator(schema, '2020-12', false)` uma vez por schema. Discovery ordenado por identifier, listando apenas entradas com handler disponível.
- Ligação descriptor↔handler explícita em código (`handler`, `availability`, `undoPolicy` por identifier+schemaVersion). Descriptors planejados sem handler são inspecionáveis em teste, nunca anunciados em discovery.
- Guards finitos para chamadas TS diretas reutilizam `src/engine/mathematics`, não o validador JSON.
- **Fallback definido:** se os testes de contrato de MIX-004 expuserem lacuna de cobertura para o conjunto de keywords atual, escalar ao orquestrador e migrar para Ajv 8.20.0 com ADR de exceção — não silenciosamente contornar.

Gatilhos de reavaliação (registrar, não implementar agora): schemas futuros com `$dynamicRef`/`unevaluated*`+dynamicRef/`format` como asserção/refs remotos; CSP estrita adotada; custo de validação medido em hot path; crescimento do catálogo que torne codegen vantajoso.

## Consequências

### Positivas
- Uma autoridade estrutural consumida diretamente por runtime e testes; sem espelhos TS divergentes para comandos.
- Superfície de suprimento mínima: +1 pacote MIT, 0 transitivos; nenhum GPL introduzido.
- Sem `eval`/builtins Node no caminho browser; tipos/ESM próprios funcionam com TS strict/`erasableSyntaxOnly`/`verbatimModuleSyntax`.
- MIX-009 deduplica o validador com o peer do SDK MCP.
- Rejeição de schema inválido explícita e testável (meta-schema vendorizado + fixtures).

### Negativas e limites
- Nada instalado/executado contra os schemas reais nesta análise: compatibilidade runtime, delta de bundle e passagem da guarda são **gates de MIX-004**, não fatos verificados.
- Lacunas de cobertura da biblioteca limitam evolução futura de schemas sem reavaliação.
- Mensagens sem `params` estruturados: remediação construída a partir de `keyword` + `instanceLocation` (camada pequena com testes).
- Meta-schema oficial vira artefato vendorizado com proveniência a documentar.
- `diagnostics` sem `maxItems` no schema: limite de quantidade é política de runtime (≤ 32 por response, resolvido abaixo).
- Ajv 6.15.0 continua no lockfile apenas via eslint (dev); não confundir com o validador de runtime.

## Evidência da análise (somente leitura; nenhum install/build/test executado)

Ambiente: Linux x64, Node `v26.13.0`, npm `11.20.0`; 2026-12-02.

| Comando/ação | Resultado |
|---|---|
| `git branch/status/worktree list/log` | main `d4eb822`; worktrees mix003/mix012 em `ad6d0dc` |
| `node --input-type=module` (censo read-only dos schemas + catálogo) | keywords conforme Contexto; 18 descriptors (12 command, 6 query); `examples` ×18; `$ref` apenas interno em document-v1 (7) |
| `npm view ajv version license dependencies dist.unpackedSize` | 8.20.0; MIT; 4 deps; 1.033.496 B |
| `npm view @cfworker/json-schema version license dependencies dist.unpackedSize` | 4.1.7; MIT; zero deps; 398.034 B |
| `npm view fast-deep-equal / fast-uri / json-schema-traverse / require-from-string` | 3.1.3 MIT; fast-uri latest 4.2.4 BSD-3-Clause (resolve 3.1.9 sob ^3.0.1); 1.0.0 MIT; 2.0.2 MIT deps {} |
| `npm view ajv-formats` | 3.0.1 MIT, peer ajv ^8 — desnecessário (censo sem `format`) |
| `npm view @modelcontextprotocol/sdk version peerDependencies` | 1.32.2; peers `zod ^3.25 \|\| ^4.0`, `@cfworker/json-schema ^4.1.1` |
| `npm view ajv time.modified` / `npm view @cfworker/json-schema time.modified` | 2026-04-24 / 2026-11-28 |
| `npm ls ajv @cfworker/json-schema` | apenas `ajv@6.15.0` via eslint@10.16.0 (dev, draft-07) |
| `web_fetch` unpkg ajv@8.20.0 (package.json, dist/2020.js, core.js, compile/index.js, standalone, refs) | sem `exports`/`browser`; **`new Function` confirmado**; meta-schemas embutidos; `require-from-string` não localizado nos módulos inspecionados (grafo completo não percorrido) |
| `web_fetch` unpkg @cfworker/json-schema@4.1.7 (package.json, README, d.ts) | ESM+CJS exports, tipos próprios; `Validator(schema, draft?, shortCircuit?)`, `validate(instance) → {valid, errors: OutputUnit[]}`, `OutputUnit {keyword, keywordLocation, instanceLocation, error}` |
| `web_fetch` raw.githubusercontent cfworker master `unsupported.ts` | lacunas listadas (master ≠ tag 4.1.7, indicativo); nenhuma usada pelos contratos atuais |
| **Não executado / blocked** | install (proibido pela delegação) → sem medição de bundle, sem probe de runtime; typecheck/lint/test/build não rodados (nada mudou) |

## Aceite e resoluções do orquestrador — 2026-12-02

ADR **aceito** com a Opção B. As lacunas G1–G12 levantadas pelo Architect ficam resolvidas como decisões vinculantes para a liberação de MIX-004 (que só ocorre após aceite de MIX-003, com baseline real):

- **G1 — dependência e write scope:** aprovado `@cfworker/json-schema@4.1.7` exato (sem range), dependência de runtime. Write scope de MIX-004 incluirá: `src/application/commands/**`, `src/application/queries/**`, `package.json`+lockfile (apenas esta adição), `tsconfig.base.json` (resolveJsonModule), artefato do meta-schema vendorizado, testes novos, docs do domínio. Varredura de licenças do lockfile + `npm audit` no changeset.
- **G2 — autoridade em runtime:** import direto dos JSON canônicos de `docs/10-contracts/` (zero cópia). `resolveJsonModule` aprovado em `tsconfig.base.json`. Import attributes `with { type: "json" }` para o entry Node nativo: verificar Vite 8/vitest/Node ≥24 na implementação, não assumir. **Exceção à matriz de module-boundaries registrada neste ADR:** `src/application` pode importar *dados* JSON de `docs/10-contracts/` (autoridade contratual, não código de domínio); nenhuma outra pasta de docs vira fonte de runtime.
- **G3 — tipos TS:** tipos readonly escritos à mão para uso interno + testes de contrato validando todos os examples e fixtures negativas contra o JSON (paridade comportamental). Tipos nunca substituem validação de fronteira (`unknown` → validador). Typegen rejeitado por ora; reavaliar com necessidade comprovada.
- **G4 — binding e availability:** registro keyed por identifier+schemaVersion; `availability` em MIX-004 é declaração estática + binding explícito de handler (sem predicado de host). Queries reais permitidas se dependências prontas: `project.getSummary`, `object.list`, `object.inspect`, `selection.get` (MIX-003 aceito) e `geometry.validate` (MIX-002 aceito). `history.get` e todas as mutações permanecem planejadas sem handler até MIX-005/006. Discovery lista só disponíveis (F-05).
- **G5 — namespace conflitante:** conflito = mesmo identifier registrado duas vezes, ou mesmo identifier com kind/schemaVersion divergente. Prefixos compartilhados livremente (`object.list` query + `object.transform` command é válido). Fixtures de teste obrigatórias.
- **G6 — discriminação de versão/erros:** duas etapas — shape mínimo do envelope + extração de `schemaVersion` → `UNSUPPORTED_SCHEMA_VERSION` se > suportada; depois validação completa v1. Versão malformada/ausente → `INVALID_INPUT`. `UNKNOWN_COMMAND` antes de validação de input/handler. `schemaVersion` do envelope (protocolo) e do descriptor (contrato do comando) são independentes; resolução = identifier + versão de descriptor suportada. Requisitos semânticos por comando (documentIdentifier/expectedRevision) são pipeline MIX-005.
- **G7 — schema inválido:** validar cada inputSchema/outputSchema contra meta-schema oficial 2020-12 vendorizado (proveniência json-schema.org registrada) + resolvabilidade de `$ref` internos. Keywords desconhecidas toleradas conforme spec (rejeição estilo Ajv-strict é extra-contratual, não adotada). Fixtures: `type` malformado, `minimum` string, `$ref` quebrado.
- **G8 — diagnósticos:** `fieldPath` = JSON Pointer (RFC 6901) de `instanceLocation`; ao validar `arguments` isoladamente, prefixar `/arguments` (pointer consistente com o envelope completo). `relatedIdentifiers: []` sempre. Truncamento: `message` ≤ 2048 e `fieldPath` ≤ 512 com corte documentado (sem inventar conteúdo). Limite de quantidade: **≤ 32 diagnostics por response** como política de runtime documentada (não no schema). Normalizar o caso do `if` vacante (status ausente) — corrigido no schema abaixo.
- **G9 — duplicação do envelope:** aprovada e aplicada pelo orquestrador em 2026-12-02: `response.diagnostics.items` passa a `$ref: "#/$defs/diagnostic"` (conteúdo verificado idêntico) e o `if` do allOf passa a exigir `required: ["status"]` (endurecimento semântico-preservativo: status já é required no response; elimina erro secundário vacante em `output`). Nenhuma mudança de aceitação para payloads válidos.
- **G10 — guards e limites:** finite/norm/IDs em chamadas diretas reutilizam guards do engine. Cap de 256 KiB de request JSON (storage-and-security) é imposto no adapter/pipeline (MIX-005), não no schema; MIX-004 não deve fingir essa cobertura.
- **G11 — interface com MIX-003:** depender do shape real entregue (D1/D6); reutilizar `validateDocumentData` para discriminar `INVALID_DOCUMENT`. Teste de paridade: fixtures document-v1 validadas pelo cfworker contra `document-v1.schema.json` comparadas com `validateDocumentData` (detecta drift do espelho manual sem reescrever MIX-003).
- **G12 — escopo:** MIX-004 entrega registry + funções de validação (envelope/input/output) + discovery + binding. **Não** executa pipeline, writer, dedup ou commit. "Validar output antes de autorizar commit" = função pronta em MIX-004, imposição no commit em MIX-005.

### Gate de bundle (MIX-004)
Registrar delta min+gzip do chunk browser vs baseline ADR-001 (568,46/146,57 kB) e confirmar passagem da guarda `mixer3d-reject-server-only-modules`. Orçamento numérico será fixado pelo orquestrador **após a primeira medição real** (proposta inicial ≤ 60 kB min, explicitamente não medida — não é gate ainda).

### Defaults propostos para MIX-005 (fixar em ADR próprio na liberação)
- **Histórico:** orçamento 64 MiB por sessão de documento ativa, contabilizado como bytes UTF-8 do JSON canônico de cada entrada (before/after incluídos); cap secundário 10.000 entradas. Overflow → commit bloqueado com `RESOURCE_LIMIT` + decisão do host (`NEEDS_CONFIRMATION`: aplicar sem Undo ou cancelar); nunca descartar silenciosamente. Medir byte cost real das entradas da fixture e revisar a hipótese com evidência. Sem persistência de stacks em v0.1.
- **Cache de dedup:** 1.024 entradas E 4 MiB de bytes canônicos de responses (o que atingir primeiro), eviction LRU; partição por geração de documento (create/open limpa geração anterior); autorização revalidada ANTES de devolver cache; fingerprint = string canonicalJson do envelope (regras MIX-003 D2, sem hash nesta etapa); ID reutilizado com payload diferente → `INVALID_INPUT`; pós-eviction retry reexecuta; queries não deduplicadas. Testes que fixam limites (cabe exatamente/excede 1 byte, eviction por contagem/bytes, geração, auth revogada, payload divergente).
- **Reuso direto de MIX-004:** `validateOutput` antes do commit (output inválido do handler → `INTERNAL_ERROR` + rollback, sem ChangeSet); `validateEnvelopeResponse` antes de emitir; mapeador de diagnósticos único; canonicalização D2 como autoridade única para byte cost e fingerprint.

### Follow-ups
1. MIX-004: pin exato, varredura de licenças, `npm audit`, meta-schema vendorizado com proveniência, gates de bundle/guarda, testes de contrato (examples ×18, negativos por keyword, envelope if/then/else, duplicata/unknown/versão, finite em chamada direta, fieldPath).
2. MIX-009: verificar dedupe (`npm ls @cfworker/json-schema` cópia única) ao instalar o SDK MCP.
3. Reavaliar validador/codegen nos gatilhos registrados; não implementar preventivamente.
