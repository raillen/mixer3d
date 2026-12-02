# Dispatcher, transações, histórico e eventos

Status: contrato de fundação proposto. Schemas em foundation-commands.json e command-envelope.schema.json; usar validação runtime derivada de uma autoridade, não manter validação TypeScript e JSON incompatíveis.

## Registro
Descriptor por ação: identifier, schemaVersion, title, description, kind command/query, scope document/session/external/none, requiredCapabilities, inputSchema, outputSchema, examples; código associa handler, availability e undoPolicy. Registry rejeita duplicata, schema inválido e command/query em namespace conflitante; discovery ordenado por identifier. A UI usa título, help e availability; MCP lista e descreve schemas. Sem cadastro manual paralelo de handlers em cada adapter.

## Pipeline
1. Parse envelope e validar shape/limites, sem execução.
2. Resolver descriptor + version; rejeitar unknown. Autenticar sessão/target e capabilities antes de divulgar estado sensível.
3. Validar arguments pelo input schema e invariantes semânticos; verificar documentIdentifier, expectedRevision e locks. Document mutation exige expectedRevision, exceto criação/abertura de documento; query pode solicitar revisão para leitura consistente.
4. Em writer serializado, resolver snapshot atual, preflight; nunca esperar confirmação interativa segurando lock. Efeitos externos não participam de batch autoral.
5. Operação pura retorna proposed change + diagnostics + value, ou erro. Validar candidato por domínio; se no-op, não altera revisão/history/redo. Se rejected/cancelled, nenhum efeito autoral.
6. Commit atômico patch, incrementa revision, cria entrada history quando autoral comum; undo/redo manipulam stacks, não criam nova entrada. Invalida redo somente em nova mutação. Só depois emite ChangeSet; exceção de subscriber não desfaz commit.
7. Retornar response tipada, resultado de handler validado, diagnostics e revision. Falha de I/O externa não se mascara como autoral aplicada. Nunca engolir erro.

## Resposta
status applied (document/session/external ação concluída), noChange (idempotência/no-op), rejected, cancelled, ok (query bem-sucedida). documentRevision null sem documento; changedIdentifiers vazio quando não alterou documento; output conforme schema somente em applied/noChange/ok; diagnostics sempre array. requestIdentifier echo; historyEntryIdentifier opcional; revision pós-operação. Erro de schema inválido usa requestIdentifier quando recuperável, senão null no transporte. Não expor stack trace/secrets a MCP. Expected revision obrigatório também em history.undo/redo. Request dedup por session+requestIdentifier e fingerprint do envelope; retry idêntico retorna mesmo resultado sem novo commit; reutilização com payload diferente rejeita INVALID_INPUT. Dedup limitada com política explícita; após eviction cliente não presume retry idempotente; pode consultar estado.

## Patches e histórico
v0.1 usar patches discriminados (addObjectWithGeometry, replaceObjectTransform) contendo before/after, IDs e affected resources; aplicar/inverter em funções puras e validar. Create/open lifecycle não entra em Undo. Document close/open limpa stacks apenas após decisão sobre dirty. Undo aplica inverse patch do topo, move entrada a redo, incrementa revision, mantém identidade dos recursos restaurados; redo reaplica forward. Topologia futura usa delta ou snapshot parcial + remap; paint usa tiles touched; sem snapshots integrais por pointermove. Guardar byte cost e limitar history (hipótese 64 MiB, medir e revisar); se operação exceder orçamento, informar e exigir decisão antes de aplicar sem Undo; nunca descartar silenciosamente. Não persistir stacks no formato v0.1. Teste: create cube rev1, transform rev2, undo rev3, redo rev4; conteúdo de rev1 e rev3 idêntico apesar de revisões distintas.

## Preview
tool.begin faz preflight e fixa source snapshot + document revision + session + tool + target + token opaco; tool.update recebe parâmetros absolutos, atualiza resultado efêmero e previewRevision crescente; cancelar sem mutation. Commit reexecuta/valida resultado definitivo no writer, token só utilizável pelo dono e uma vez, stale rejeitado sem alteração. Preview v0.1 para object.transform; preview geometry/measurements via DTO. Não criar undo a cada gesto. Cancel/close/revoke descarta tokens e libera recursos. No-op commit não cria history. Jobs assíncronos recebem immutable snapshot+source revisions e cancel; commit confere revision/preconditions. Worker não toca documento.

## ChangeSet
Evento pós-commit imutável e ordenado: eventIdentifier, requestIdentifier, documentIdentifier, previousRevision, documentRevision, changedObjectIdentifiers, changedGeometryIdentifiers, categories (objectAdded, transformChanged, geometryChanged, materialChanged, selectionChanged, resourceChanged, documentOpened, documentClosed, saved, historyChanged), remaps opcional, diagnostics. v0.1 emite categorias utilizadas, não criar eventos vazios. Document mutation event só pós-commit, session event separado e sem incremento autoral. UI consulta read model atualizado; renderer invalida pelo category/resource revision, não reexecuta kernel inteiro. Subscriber falha loga diagnóstico e pode resync via query; sem replay de efeito externo. Eventos não são barramento genérico para esconder dependências.

## Erros canônicos
INVALID_INPUT, UNKNOWN_COMMAND, UNSUPPORTED_SCHEMA_VERSION, NOT_AVAILABLE, NOT_FOUND, STALE_REVISION, LOCKED, UNSUPPORTED_TOPOLOGY, NEEDS_CONFIRMATION, PERMISSION_DENIED, CANCELLED, RESOURCE_LIMIT, CONFLICT, INVALID_DOCUMENT, IO_ERROR, INTERNAL_ERROR. Diagnostic: code, severity (info/warning/error), message, relatedIdentifiers, optional fieldPath e remediationCommandIdentifier. Nunca depender apenas de texto ou cor; schema errors apontam campo; conflito e stale trazem revisão corrente sem segredos. Unexpected exception boundary converte INTERNAL_ERROR, registra debug local, sem partial mutation. Validation strict sem repair; external repair separado e explicitado.

## Aceite
Contract tests de descriptor/schema, positive/negative, expectedRevision, wrong document/session, permissions, lock, no-op, retry, cancel, undo/redo, event count/order, subscriber failure, adapter parity, snapshot determinism. Qualquer divergência de contrato exige decisão do orquestrador antes de alterar schemas.
