# ADR-009 — Documento v2: malha editável em wire form

- **Status:** accepted pelo proprietário (2026-12-05), com revisão independente **NOT RUN** (mesmo desvio de modelo da v0.2/v0.4; MIX-019 fica `implemented`).
- **Data:** 2026-12-05
- **Task:** [MIX-019](../tasks/MIX-019.md)
- **Baseline:** `6db4631` (kernel half-edge MIX-018)

## Contexto

O kernel half-edge da v0.4 vive em `src/engine/geometry/editable-mesh/` e já tem wire JSON próprio (`schemaVersion: 1`). O Document v1 só conhecia `PrimitiveGeometry`; sem uma representação persistível, a malha não sobrevive a save/open, Undo ou inspeção, e o renderer continuaria avaliando receitas em vez de geometria.

O Document é a única autoridade autoral e precisa ser congelável, serializável e JSON-safe. `Object.freeze` lança em TypedArray não vazio, então guardar `Float64Array`/`Int32Array` diretamente no documento não é possível sem abrir mão do ownership por freeze.

## Decisões

1. **`schemaVersion: 2` com leitura de 1 e 2.** A v1 é identidade: o conteúdo não muda, apenas o número. `validateDocumentData` normaliza qualquer entrada válida para 2 em memória; `createEmptyDocument` grava 2. `schemaVersion` numérico > 2 é `UNSUPPORTED_SCHEMA_VERSION`. Não há release publicada, mas o formato do arquivo muda — o bump é real, ao contrário da exceção documentada no [ADR-008](adr-008-viewport-primitives.md).
2. **União `DocumentGeometry = PrimitiveGeometry | EditableMeshGeometry`.** `editableMesh` guarda `mesh: EditableMeshWire` — arrays simples (`number[]`/`string[]`), não TypedArrays. O wire é congelado em profundidade; os TypedArrays do kernel são reconstruídos sob demanda na avaliação e revalidados. Slots de array continuam sem identidade; os IDs opacos ficam nos arrays `*Ids`.
3. **Validação na fronteira, sem reparo.** `document-structure.ts` valida chaves exatas, tipos e então delega a `readEditableMeshWire`, que reconstrói o registro e roda `validateEditableMesh`. Malha truncada ou inconsistente é `INVALID_DOCUMENT` em `geometries[i].mesh`; nunca é corrigida nem parcialmente aceita.
4. **Uma avaliação por tipo de geometria.** `evaluateDocumentGeometry` é o único ponto que ramifica por `kind`: primitiva → `evaluatePrimitive`; malha → `readEditableMeshWire` + `evaluateEditableMesh`. Queries (`object.inspect`, `object.measure`, `geometry.validate`, `view.frame`) e o renderer consomem a saída comum `EvaluatedGeometry`. O renderer não conhece receitas nem o tipo de origem.
5. **`object.inspect` devolve geometria avaliada.** O output troca `recipe` por `geometry: { vertices, faces: [{ vertexIndices, normal }] }`. É uma quebra de output de query, absorvida no mesmo changeset pelo read model da interface e pelo renderer.
6. **Conversão explícita e reversível.** `object.convertToEditableMesh` converte a primitiva no mesmo `geometryIdentifier` via patch `replaceGeometry` (before/after completos): um Undo, sem IDs novos de objeto/geometria. Objeto já editável responde `noChange` sem revision nem entrada de histórico; inexistente → `NOT_FOUND`; locked → `LOCKED`; geometria ausente → `INVALID_DOCUMENT`. IDs de vértices/half-edges/arestas/faces vêm de `context.createIdentifier("geometry")` e não são reutilizados.
7. **Triangulação em leque é limite conhecido.** A avaliação entrega laços de face e triângulos em leque; n-gon côncavo pode gerar triângulo invertido. Earcut/projeção planar fica para os operadores `mesh.*` (MIX-020).

## Alternativas rejeitadas

- **Guardar TypedArrays no Document:** impede freeze profundo, não é JSON-safe e transfere ownership de buffers para o documento.
- **Tabela separada de malhas fora de `geometries`:** duplica a autoridade de recursos e antecipa um modelo de store que ainda não existe.
- **Conversão criando nova geometria:** quebraria `geometryIdentifier`, patches, seleção e o contrato de um Undo por gesto sem ganho.
- **Manter v1 e adicionar campo opcional:** viola "versionar schema quando introduzir" e deixaria arquivos ambíguos sobre a forma da geometria.

## Consequências

- Arquivos v1 abrem e são gravados como v2. Um leitor v1-only rejeita o arquivo com `UNSUPPORTED_SCHEMA_VERSION` — comportamento esperado e testado.
- `object.inspect` muda de `recipe` para `geometry`; consumidores publicados não existem, mas o read model e os testes foram atualizados no mesmo changeset.
- Edições futuras de malha substituem a geometria inteira (`replaceGeometry`). O patch before/after é O(tamanho da malha); patch incremental fica para quando um operador editar malhas grandes repetidamente.
- UV/material existem no wire por corner, mas ainda não há comandos que os editem nem materiais autorais; são dados preservados, não semântica de render.
- Bounds, topologia e normais continuam derivados; nada disso é persistido no documento.

## Evidência

- `tests/unit/editable-mesh-document.test.ts`: v1/v2 normalizam para 2 congelado, wire congelado, malha truncada rejeitada em `geometries[0].mesh`, canonical JSON re-parseável, avaliação 8/12/6/12, schema v2 aceita primitiva e malha.
- `tests/integration/viewport-commands.test.ts` (bloco v0.4): conversão aplicada, `object.inspect` idêntico antes/depois, undo/redo restauram, segunda conversão é `noChange` sem revision/Undo, ID inexistente rejeitado sem alterar o documento.
- `tests/contracts/document-schema-parity.test.ts` e `tests/unit/document-fixture.test.ts`: fixture cru v1 continua válido; versão futura passou a ser 3.
- Gate completo: `npm run check` — resultado registrado no [MIX-019](../tasks/MIX-019.md) e no changelog.
