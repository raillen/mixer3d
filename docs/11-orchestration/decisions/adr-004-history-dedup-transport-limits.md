# ADR-004 — Limites de histórico, cache de dedup e transporte (MIX-005)

- **Status:** accepted (orquestrador lead, 2026-12-02), com **gate de medição obrigatório em MIX-005**.
- **Data:** 2026-12-02
- **Task:** [MIX-005](../tasks/MIX-005.md)
- **Contexto:** [dispatcher-and-transactions.md](../../10-contracts/dispatcher-and-transactions.md) exige history limitado por byte cost ("hipótese 64 MiB, medir e revisar") e proíbe descarte silencioso; [foundation-semantics.md](../../10-contracts/foundation-semantics.md) exige "Fixar limite de cache no ADR de MIX-005"; [storage-and-security.md](../../10-contracts/storage-and-security.md) fixa cap de 256 KiB por request JSON. Defaults propostos pelo architect-mix004 e registrados no [ADR-003](adr-003-runtime-json-schema-validation.md) (seção MIX-005).

## Decisões vinculantes

1. **Orçamento de histórico:** 64 MiB por sessão de documento ativa, contabilizado como bytes UTF-8 do JSON canônico (regras MIX-003 D2) de cada entrada de patch armazenada (before/after incluídos), soma incremental por entrada. Método de estimação documentado: canonical JSON ≠ heap real; o contrato já diz "estimados".
2. **Cap secundário:** 10.000 entradas de histórico (alinha com o cap de 10.000 objetos/geometrias do schema; limita travessia das stacks e metadata).
3. **Overflow:** nunca descartar silenciosamente. Se a nova entrada exceder o orçamento ou o cap → commit bloqueado com `RESOURCE_LIMIT` + decisão do host (`NEEDS_CONFIRMATION`: aplicar sem entrada de Undo ou cancelar). Política exata implementada com teste. Entrada existente não é descartada sem decisão prévia.
4. **Cache de dedup:** 1.024 entradas **E** 4 MiB de bytes canônicos de responses cacheadas (o que atingir primeiro), eviction **LRU**. Partição por geração de documento: create/open limpa a geração anterior; replay só enquanto a geração estiver ativa (senão `STALE_REVISION`/`CONFLICT`, sem reexecutar ação externa). Autorização revalidada **ANTES** de devolver cache; revogação nega sem divulgar output anterior. Nunca armazenar bytes de arquivo ou secrets.
5. **Fingerprint de dedup:** string do canonicalJson do envelope (regras MIX-003 D2) — igualdade de string basta; sem hash/crypto nesta etapa (SHA-256 fica em MIX-007). Dedup por cliente autenticado + requestIdentifier + fingerprint + geração ativa, antes de rejeitar staleRevision de retry exato. ID reutilizado com payload diferente → `INVALID_INPUT`. Pós-eviction: retry idêntico reexecuta; cliente não presume idempotência. Queries não são deduplicadas.
6. **Cap de request:** 256 KiB de bytes JSON imposto no pipeline/adapter **antes** de parse/execução; rejeição `RESOURCE_LIMIT`. Não é validação de schema (MIX-004 não finge cobertura).
7. **Safe-integer no transporte:** campos integer do envelope já têm `maximum: 9007199254740991` no schema; o pipeline rejeita unsafe integers em chamadas diretas onde o schema não tem maximum, conforme política documentada (complemento aos guards finitos do engine).

## Gate de medição (MIX-005)

Medir o byte cost real das entradas da fixture (create cube, transform) nos testes e registrar; revisar a hipótese 64 MiB com evidência (contrato: "medir e revisar"). Sem meta inventada; sem persistência de stacks em v0.1.

## Testes que fixam os limites

Entrada que cabe exatamente / excede por 1 byte; eviction por contagem e por bytes; reexecução pós-eviction; invalidação por geração; auth revogada antes do cache; payload divergente com ID reutilizado; overflow com decisão do host; request acima de 256 KiB rejeitado antes de execução.

## Alternativas rejeitadas

- Histórico ilimitado: risco de memória em sessão longa; contrato exige limite.
- Snapshots integrais por operação: contrato proíbe ("sem snapshots integrais por pointermove"); patches discriminados before/after são a forma da fundação.
- Descarte silencioso de entradas: proibido pelo contrato e pela constituição (feedback-first).
- Hash/crypto para fingerprint nesta etapa: desnecessário (igualdade de string canônica basta); SHA-256 chega com storage em MIX-007.

## Consequências

- Limites testáveis e documentados; writer não inventa segunda convenção de serialização (canonicalização D2 é a autoridade única para byte cost e fingerprint).
- Reuso direto de MIX-004: `validateOutput` antes do commit (output inválido do handler → `INTERNAL_ERROR` + rollback, sem ChangeSet), `validateEnvelopeResponse` antes de emitir, mapeador de diagnósticos único.
- Hipótese 64 MiB pode ser revisada para baixo/cima com evidência medida; mudança exige atualização deste ADR.

## Evidência

Decisão de defaults proposta pelo architect-mix004 (qwen4-max xhigh, análise read-only registrada no ADR-003) e aceita pelo orquestrador. **Nenhuma medição executada nesta decisão** — o gate de medição é obrigatório em MIX-005 e deve constar do handoff.
