# Documento autoral, validação e sessão — implementado em MIX-003 (2026-12-02)

Contratos públicos: [document-and-mathematics.md](../10-contracts/document-and-mathematics.md), [document-v1.schema.json](../10-contracts/document-v1.schema.json), [foundation-semantics.md](../10-contracts/foundation-semantics.md) (lifecycle/dirty) e golden fixture [document-v1.json](../10-contracts/fixtures/document-v1.json). Kernel puro: sem Three.js, DOM, Node, Svelte ou renderer; erros são dados, não exceções. Baseline `ad6d0dc`; branch `task/mix-003-document`.

## Objetivo

Dados canônicos do documento autoral v1 (subset da fundação), criação vazia com identidade injetada, lookup por ID, validação estrutural + semântica pura e JSON canônico determinístico. Subset de sessão do editor separado do autoral. Dispatcher, comandos, Undo, storage e hash ficam para tarefas posteriores.

## Módulos e API pública

| Módulo | API pública | Contrato |
|---|---|---|
| `engine/document/document-data.ts` | `DocumentData`, `DocumentSnapshot`, `SceneObject`, `PrimitiveGeometry`, `DocumentUnits`, `DOCUMENT_TEXT_MAX_LENGTH`, `DOCUMENT_ARRAY_MAX_ITEMS`; reexporta `CubeRecipe` (geometry) e `ObjectTransform` (mathematics) | tipos canônicos do contrato v0.1; `schemaVersion: 1`, `parentIdentifier: string \| null` (sempre null na v0.1) |
| `engine/document/create-empty-document.ts` | `createEmptyDocument(options)`, `CreateEmptyDocumentOptions` | identidade injetada (`createIdentifier`), `name`, `units`; `MathematicsResult<DocumentSnapshot>`; revision inicial 0 |
| `engine/document/document-lookup.ts` | `getObjectById`, `getGeometryById` | lookup por ID estável; devolve a referência armazenada ou `null` |
| `engine/document/canonical-json.ts` | `canonicalJson(document)` | string JSON canônica determinística; sem hash |
| `engine/document/freeze-document.ts` | `freezeDocumentData` | freeze profundo; mecanismo de ownership usado nos pontos de entrada |
| `engine/validation/document-validation-result.ts` | `DocumentValidationResult`, `DocumentReadResult`, `DocumentValidationFailure`, `DocumentValidationCode`, `invalidDocument` | união discriminada no padrão de `MathematicsResult` |
| `engine/validation/document-structure.ts` | `isSchemaText`, `checkSchemaVersion`, `readDocumentStructure` | estrutura espelhada do schema v1 (`additionalProperties: false` em todos os níveis) |
| `engine/validation/validate-document-data.ts` | `validateDocumentData(input: unknown)` | validação pura: estrutura + semântica; sucesso devolve cópia congelada |
| `editor/sessions/editor-session.ts` | `EditorSessionData`, `createEmptySession`, `sanitizeSelection` | subset v0.1 de sessão; records readonly congelados; funções puras |

## Dados e ownership (D5)

Mecanismo escolhido: **`Object.freeze` profundo nos pontos de entrada** (não cópia no lookup).

- `createEmptyDocument` e `validateDocumentData` devolvem documentos congelados em todos os níveis: raiz, arrays `objects`/`geometries`, cada objeto, `transform`, tuplas `translation`/`rotation`/`scale`, cada geometria, `recipe` e `dimensions`.
- `validateDocumentData` **reconstrói** records e tuplas a partir do input validado: o resultado é dono dos próprios dados. O input nunca é mutado nem congelado (validação pura, sem efeito colateral observável).
- Lookups devolvem a referência armazenada sem cópia: como o documento está congelado, a referência não é mutável. Documentos construídos fora desses pontos de entrada não são congelados; o contrato de ownership exige entrar por `createEmptyDocument`/`validateDocumentData`.
- Sessões seguem o mesmo princípio: `createEmptySession` e `sanitizeSelection` devolvem records congelados; `sanitizeSelection` não muta a sessão recebida.
- Prova: teste de mutação hostil via `Reflect.set` em todos os níveis (falha, conteúdo permanece canônico) e teste de pureza do input em `tests/unit/document-ownership.test.ts`.

## Exemplos

```ts
import { createEmptyDocument } from "./src/engine/document/create-empty-document.ts";
import { canonicalJson } from "./src/engine/document/canonical-json.ts";
import { getObjectById } from "./src/engine/document/document-lookup.ts";
import { validateDocumentData } from "./src/engine/validation/validate-document-data.ts";

// Identidade injetada pelo host (UUID real ou gerador determinístico em fixture).
const created = createEmptyDocument({
    createIdentifier: () => "document-001",
    name: "Foundation cube",
    units: "meters"
});
if (created.success) {
    created.value.revision; // 0 — sem checkpoint persistido, conteúdo dirty por definição
    canonicalJson(created.value.document); // string canônica, sem newline
}

// Fronteira de dados externos: unknown validado, sem reparo, sem throw.
const loaded = validateDocumentData(JSON.parse(bytes));
if (!loaded.success) {
    loaded.code; // "INVALID_DOCUMENT" | "UNSUPPORTED_SCHEMA_VERSION"
    loaded.fieldPath; // ex.: "objects[0].geometryIdentifier"
} else {
    getObjectById(loaded.value, "object-001"); // SceneObject congelado | null
}
```

## Invariantes

- `schemaVersion` é o inteiro 1; versão futura numérica é rejeitada com código próprio.
- IDs opacos, string de 1 a 128 caracteres, **únicos entre objetos e geometrias** (colisão cross-resource rejeitada). Names podem duplicar.
- `geometryIdentifier` deve existir em `geometries`; **exclusividade**: cada geometria é referenciada por exatamente um objeto (sem órfã, sem compartilhada).
- `parentIdentifier` sempre null na v0.1; hierarquia reservada.
- Transform: `translation` finita com |componente| ≤ 1e6; `rotation` quaternion `[x,y,z,w]` com componentes em [-1,1] e |norma−1| ≤ 1e-6 (semântica, não normaliza); `scale` estritamente positivo e ≤ 1e6. `dimensions` do cubo: > 0 e ≤ 1e6. Nenhuma tolerância de apresentação reprime valor autoral.
- `objects`/`geometries` com no máximo 10000 itens cada; `additionalProperties: false` em raiz, objeto, transform, geometria e recipe.
- Revision é inteiro não negativo; novo documento inicia 0 e incrementa apenas em commits autorais (dispatcher futuro). Seleção não avança revision.
- Dirty é **derivado**, não armazenado: sem checkpoint persistido o conteúdo é dirty por definição; com checkpoint, comparação do conteúdo atual com o digest salvo (storage em MIX-007). `DocumentSnapshot` expõe apenas `{ document, revision }`; criação não entra em Undo.

## Erros

`validateDocumentData` nunca lança para input inválido e nunca repara. Falha é união discriminada `{ success: false, code, fieldPath, message }`:

| Código | Quando |
|---|---|
| `INVALID_DOCUMENT` | estrutura fora do schema (tipos, campos ausentes/desconhecidos, comprimentos, limites, finitude, quaternion não unitário, parent não null) ou semântica (ID duplicado, geometria inexistente, órfã ou compartilhada) |
| `UNSUPPORTED_SCHEMA_VERSION` | `schemaVersion` numérico > 1 (versão futura); ausência ou tipo errado continua `INVALID_DOCUMENT` |

`fieldPath` aponta o campo exato (`objects[1].identifier`, `geometries[0].recipe.dimensions`, `schemaVersion`…). `createEmptyDocument` segue `MathematicsResult` com `INVALID_INPUT` para nome/identifier/units fora do contrato.

## Canonicalização (D2)

`canonicalJson(document: DocumentData): string`:

1. Chaves de todos os records ordenadas por **code unit** (comparação padrão de strings JS, não locale), recursivamente. O record ordenado é construído com `Object.fromEntries` (define own properties), preservando chaves próprias como `"__proto__"` sem acionar o setter de `Object.prototype` — fidelidade D2 uniforme com `canonicalJsonString` (MIX-005-F02).
2. Arrays `objects` e `geometries` ordenados por `identifier` (code unit); demais arrays (tuplas) preservam ordem. A ordenação trabalha sobre cópias; o documento não é mutado.
3. `-0` → `0` pelo próprio `JSON.stringify`; **sem arredondamento** de valores autorais; sem newline final; UTF-8.
4. Reordenar propriedades ou os arrays de recursos não muda a string resultante (testado com dois objetos/duas geometrias e com chaves invertidas em todos os níveis).
5. **Sem hash no engine**: canonical bytes/string são suficientes nesta etapa; SHA-256 com isolamento Node/browser fica para MIX-007. Detecção de duplicate keys em JSON bruto também fica para MIX-007.

## Sessão do editor (D3)

`EditorSessionData` readonly: `sessionIdentifier`, `activeDocumentIdentifier: string | null`, `orderedSelection: readonly string[]` (object identifiers), `activeElementIdentifier: string | null`. `createEmptySession(sessionIdentifier)` cria sessão vazia congelada. `sanitizeSelection(session, existingObjectIdentifiers)` é pura: remove IDs inexistentes preservando a ordem, mantém `activeElementIdentifier` apenas se o objeto ainda existe (senão null), preserva `sessionIdentifier`/`activeDocumentIdentifier` e devolve novo record congelado. Sem dispatcher, sem comandos, sem Undo; dados de sessão não gravam no documento.

## Decisões vinculantes implementadas

- **D1**: `validateDocumentData(input: unknown)` → união discriminada no padrão `MathematicsResult` com códigos `INVALID_DOCUMENT`/`UNSUPPORTED_SCHEMA_VERSION`, `fieldPath`, `message`; pura, sem reparo, sem throw.
- **D2**: canonicalização como acima; SHA-256 fora do engine (MIX-007).
- **D3**: sessão em `src/editor/sessions` com o subset exato; sem dispatcher/Undo/comandos.
- **D4**: identidade injetada (`createIdentifier`), `name`/`units` mínimos; revision 0; dirty sem checkpoint documentado como semântica derivada; `DocumentSnapshot { document, revision }`.
- **D5**: freeze profundo na criação/validação (mecanismo único escolhido); lookups sem cópia; teste de mutação hostil comprova.
- **D6**: estrutura espelha `document-v1.schema.json` (inclusive `additionalProperties: false` no transform, que `validateObjectTransform` não verifica — o checador de chaves é do validation); semântica de IDs únicos cross-resource, existência e exclusividade; duplicate keys em JSON bruto para MIX-007.
- **D7**: guards de mathematics reutilizados sem alteração (`isRecord`, `validateVector3`, `validateQuaternion` via `validateObjectTransform`, `COORDINATE_LIMIT`, `QUATERNION_UNIT_TOLERANCE`, `success`/`invalid`); `CubeRecipe` importado de geometry sem modificá-lo; engine sem DOM/Node/Three (`tsconfig.engine.json`, `types: []`); imports relativos `.ts`. Os limites de `dimensions` são aplicados pelo validation porque `readCubeRecipe` de geometry é privado e inclui regra de underflow própria da avaliação, não do schema.

## Limitações

- Sem storage ZIP, comandos públicos, dispatcher, Undo/Redo, hierarquia, deleção/duplicação, UI ou recursos futuros.
- Sem hash/digest no engine; `lastSavedContentDigest` e comparação de dirty chegam com MIX-007.
- Validação não detecta duplicate keys em JSON bruto (parser do host deve rejeitar; MIX-007).
- `sanitizeSelection` não deduplica a seleção nem exige que o active esteja na seleção (validade = objeto existe); a política completa de `selection.set` é do dispatcher futuro.
- Documentos construídos manualmente fora dos pontos de entrada não são congelados nem validados; canonicalJson não valida (responsabilidade separada).

## Testes e evidência

Comando executado no worktree (Node v26.13.0, npm 11.20.0): `npm run check` — **exit 0** (typecheck engine+browser+node, `eslint . --max-warnings=0`, `prettier --check .`, `vitest run`, `vite build`). Suíte: **10 arquivos, 89 testes, 89 pass / 0 fail** (pós-integração com MIX-015 na main `f1ea1ea`: 11 arquivos, 94 testes, exit 0) — os 52 testes existentes preservados intactos + 37 novos:

- `tests/unit/document-fixture.test.ts` (19): 3 `validCases` canonicalizam com igualdade exata de string; 8 `invalidCases` rejeitados com `expectedCode`; reordenação de propriedades e de arrays; `-0`→`0`; não arredondamento; não finitos; limites ±1e6 e scale > 0; tolerância de norma 1e-6 (1e-7 aceita, 1e-5 rejeitada); tipos errados/campos ausentes/propriedades desconhecidas; comprimentos 1..128 e maxItems 10000; versão futura vs inválida.
- `tests/unit/document-ownership.test.ts` (10): `createEmptyDocument` com identidade injetada, revision 0, snapshot `{document, revision}` (dirty derivado, sem checkpoint), gerador determinístico, rejeições como dados; lookup por ID e null; freeze profundo em todos os níveis; mutação hostil via `Reflect.set`; lookup devolve referência congelada; validação não congela/muta o input (cópia própria).
- `tests/unit/editor-session.test.ts` (8): sessão vazia congelada; sanitize remove inválidos preservando ordem; active válido/null; lista vazia; pureza e freeze do resultado.
- Apoio: `tests/unit/document-fixture-cases.ts` (acesso ao fixture e unwrap de resultados, padrão de `fixture-tolerance.ts`).

Gate de fronteira preservado: `tests/unit/engine-imports.test.ts` percorre os novos módulos e exige imports relativos `.ts` dentro de `src/engine`; `tsconfig.engine.json` (`types: []`) prova ausência de DOM/Node no engine.

## Documento v2 — malha editável (v0.4, MIX-019)

Contrato: [document-v2.schema.json](../10-contracts/document-v2.schema.json) e [ADR-009](../11-orchestration/decisions/adr-009-editable-mesh-document.md).

| Módulo | API pública | Contrato |
|---|---|---|
| `engine/document/document-data.ts` | `DocumentSchemaVersion`, `DOCUMENT_SCHEMA_VERSION`, `EditableMeshGeometry`, `DocumentGeometry` | `DocumentData.schemaVersion: 1 \| 2` (leitura); `geometries` é união `primitive`/`editableMesh` |
| `engine/document/evaluate-document-geometry.ts` | `evaluateDocumentGeometry` | única ramificação por `kind`; malha de wire é reconstruída e revalidada sob demanda |
| `engine/geometry/mesh-evaluation.ts` | `EvaluatedFace`, `EvaluatedGeometry`, `assembleGeometry` | normais Newell, arestas únicas, triângulos em leque e bounds para primitivas e malhas |
| `engine/geometry/editable-mesh/evaluate-editable-mesh.ts` | `evaluateEditableMesh` | laços de face → `assembleGeometry`; face com < 3 corners é erro |
| `engine/geometry/editable-mesh/serialize-editable-mesh.ts` | `EditableMeshWire`, `toEditableMeshWire`, `readEditableMeshWire` | wire JSON-safe; leitura valida tipos/finitude/inteiros e roda `validateEditableMesh` sem reparar |
| `engine/validation/document-structure.ts` | `readDocumentStructure`, `checkSchemaVersion` | v1/v2 válidas; saída normalizada para 2; > 2 é `UNSUPPORTED_SCHEMA_VERSION` |
| `engine/document/freeze-document.ts` | `freezeDocumentData` | freeze profundo do wire (todos os arrays e o record) |

- **Migração:** v1 → v2 é identidade; `createEmptyDocument` grava 2 e `validateDocumentData` normaliza qualquer entrada v1/v2 para 2. O fixture cru continua v1 e o canonical esperado passou a `schemaVersion: 2`.
- **Ownership:** o Document guarda arrays simples (não TypedArrays) para permitir freeze; a avaliação reconstrói `Float64Array`/`Int32Array` e valida antes de usar.
- **Erros:** malha corrompida é `INVALID_DOCUMENT` com `fieldPath` em `geometries[i].mesh`; validação nunca repara nem aceita parcialmente.
- **Consumo:** `object.inspect`, `object.measure`, `geometry.validate` e `view.frame` usam `evaluateDocumentGeometry`; `object.inspect` devolve `geometry` (vértices e faces com normal), substituindo `recipe`. O renderer monta `BufferGeometry` a partir desse DTO.
- **Conversão:** `object.convertToEditableMesh` (application) mantém o `geometryIdentifier`, aplica patch `replaceGeometry` e gera um Undo; já editável é `noChange`; locked/inexistente/geometria ausente são rejeitados.
- **Testes:** `tests/unit/editable-mesh-document.test.ts` (v1/v2, wire congelado, corrupção, JSON-safe, avaliação 8/12/6/12, schema v2) e bloco v0.4 de `tests/integration/viewport-commands.test.ts` (conversão, inspeção, undo/redo, noChange, ID inexistente).
- **Limite:** triangulação em leque; Earcut e patch incremental de malha ficam para os operadores `mesh.*`.
