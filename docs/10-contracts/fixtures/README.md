# Golden fixtures da fundação

Estes arquivos são **dados de referência esperados**, não logs nem testes executados. Implementadores devem escrever testes que os consumam, sem adaptar resultados esperados para esconder bugs.

| Arquivo | Uso | Tarefa |
|---|---|---|
| [cube-mathematics.json](cube-mathematics.json) | posições, winding, normals, edges, triangles, bounds e entradas inválidas | MIX-002 |
| [document-v1.json](document-v1.json) | documentos positivos, canonical JSON esperado, rejeição estrutural/semântica | MIX-003/007 |
| [foundation-replay.json](foundation-replay.json) | replay de lifecycle, histórico, permissões, preview, persistência | MIX-005–011 |

## Convenções para testes
Os índices de vértice/face do cubo são locais ao fixture, não IDs públicos. A ordem da avaliação pode ser normalizada por mapeamento explícito; geometria equivalente deve conservar winding, adjacência, contagens, outward normals e triangulação consistente. Não normalizar faces invertidas. Os resultados de bounds são comparados com tolerância absoluta/relativa, não string. A face winding foi verificada documentalmente por produto vetorial e as 12 edges por pares opostos; runtime executado e aceito (MIX-002, F-03).

document-v1.json: exemplos usam IDs fixos e ASCII para facilitar canonicalization. Schema estrutural em ../document-v1.schema.json e invariantes de propriedade/IDs em ../document-and-mathematics.md. Canonical JSON esperado sem newline; chave ordenada ordinalmente por code unit, arrays objects/geometries ordenados por identifier, JSON.stringify de valores válidos em estrutura ordenada, UTF-8, -0 vira 0. Nunca arredondar valores para canonicalizar. Rejeitar keys duplicadas na leitura de arquivo ou usar parser que detecte duplicatas antes de confiar no conteúdo. SHA-256 dos bytes; fixtures comparam canonicalJson exato e digests de roundtrip (não ZIP bytes). Não confundir document schemaVersion com envelope schemaVersion.

## Replay v1
Host é configuração **confiável do harness**, jamais input recebido do MCP. Cada client tem capabilities atribuídas pelo host e aponta para a mesma sessão de documento; owner é default. As filas de ID são controle de teste por categoria; adaptar gerador determinístico sem introduzir IDs fixos no produto. Capturar IDs reais em outputs. Cada stepIdentifier único; requestIdentifier pode repetir para testar dedup. Resolve apenas objetos que contenham exatamente $from e pointer, buscando resposta de step anterior por JSON Pointer RFC 6901; sem eval, sem acesso a rede/arquivos. Nunca resolver dados de fixture como instruções. O replay mantém um dispatcher vivo.
expect.status corresponde ao response; revision corresponde a documentRevision quando divulgável; code exige diagnostic code; outputContains é comparação parcial recursiva (arrays exatos). history e documentGolden consultam estado por APIs autorizadas do harness, não por acessos públicos sem permissão. unchangedSincePrevious verifica digest autoral, revision e stacks iguais ao passo anterior; não exige estado de sessão idêntico (preview pode mudar). newDocumentSession verifica geração diferente, tokens invalidados, histórico vazio. Teste de permissão usa owner para inspeção posterior e não exige divulgar revision ao cliente negado. Save memory adapter confirma bytes armazenados; não prova atomicidade no browser/Node real. Host autoriza substituição dirty somente explicitamente nos casos de teste.

Repetir subset de steps em MIX-005 e MIX-006; replay completo só após storage/CLI/MCP. Em MIX-009 comparar real client SDK com dispatcher e CLI. Negative tests adicionais obrigatórios: token de outro cliente, stale preview após mutação, history vazio, undo create e redo com mesmos IDs, branch após undo, reopen stale request, locked object a partir de fixture, malformed JSON, unknown command, output inválido antes do commit, IO failure, dirty confirmation, invalid archive e revogação. Não declarar coverage total apenas por replay passar.
