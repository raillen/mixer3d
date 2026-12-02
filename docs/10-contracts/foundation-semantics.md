# Semântica executável complementar da v0.1

Status: implementado e aceito (MIX-002–009), enforced por testes (640 casos). Resolve ambiguidades de edge cases; schema de envelope e catálogo continuam autoridade estrutural. Gate: MIX-002 a MIX-009 (aceitos). Qualquer mudança exige revisão do orquestrador.

## Document lifecycle e dirty
Novo documento sem checkpoint persistido é dirty=true, revision=0; criação não entra em Undo. Open valida/stage bytes, digest e versão antes de trocar o documento ativo. Se houver documento ativo, expectedRevision e documentIdentifier capturam a origem, confirmation do host é necessária para dirty; revalidar no commit, não segurar lock enquanto aguarda I/O/consentimento. Open mesmo documento mantém ID do arquivo, revision salva, nova documentSessionIdentifier; limpa seleção, tokens e history. Mesmo documento ativo e outro cliente não significam permissão implícita. Save usa snapshot e expectedRevision; ao concluir confirmed registra digest/revision salvos, dirty é comparação do conteúdo atual com digest salvo. downloadInitiated não confirma persistência nem limpa dirty. Nenhum stack/history/token/permissão em archive.

## Scope, erros e dedup
Distinguir client connection (identidade autenticada estável) de document session (geração substituída em create/open). Dedup por cliente autenticado e requestIdentifier, com fingerprint canônico do envelope, antes de rejeitar staleRevision de retry exato. Checar autorização atual ANTES de devolver cache; se revogado, negar e não divulgar output anterior. Entrada cacheada associada à geração de documento resultante; replay só enquanto essa geração for ativa, senão rejeitar STALE_REVISION/CONFLICT, sem reexecutar ação externa. Lifecycle create/open exato pode retornar cache da geração que criou, não recriar. Não reutilizar requestIdentifier entre gerações. Reutilização de ID com payload diferente: INVALID_INPUT. Não prometer dedup entre reinícios ou após eviction. Fixar limite de cache no ADR de MIX-005; nunca armazenar bytes de arquivos ou secrets; revalidação do host para recursos. Queries não precisam ser deduplicadas, mas IDs de request devem ser únicos entre novas ações; transport retry policy explícita. Permission denial não precisa divulgar revision/IDs; documentRevision null permitido no envelope. Rejeitar unknown command/version antes de handler; discriminar erro estrutural INVALID_INPUT vs documento carregado INVALID_DOCUMENT vs versão futura UNSUPPORTED_SCHEMA_VERSION.

## Regras por ação
| Ação | Pré-condição | Pós-condição |
|---|---|---|
| project.create | grants create/write; se substituir, target+revision+dirty decision | nova session, revision 0, dirty true, vazio |
| project.open | grants open/readGranted/write; resource opaco; documento anterior protegido | loaded document e revision, dirty false, history vazio |
| project.save | grants read/save/writeGranted; target e revision | confirmed checkpoint ou downloadInitiated; sem incremento |
| object.createPrimitive | target/revision, valid cube recipe e TRS | exclusive geometry, root object, visible true, locked false, sem auto-select, +1 revision e Undo |
| object.transform | object existente/unlocked, target/revision, valid TRS absoluto | patch before/after, +1 revision salvo no-op |
| selection.set | grant session.control/read, IDs existentes e únicos, active válido | seleção na ordem fornecida; zero mudança autoral |
| history.undo/redo | target/revision, stack não vazio | move entrada, +1 revision, sanitize selection |
| tool.begin | grant session.control/write, target/revision, object unlocked, sem outro preview ativo do mesmo cliente | token opaco, fixed snapshot, previewRevision=0, sem authoring |
| tool.update | token do cliente, geração e source revision atuais | previewRevision incrementa se parâmetros mudarem; noChange se idêntico |
| tool.cancel | token válido do cliente, mesmo se source revision stale | descarte, sem autoral |
| tool.commit | token válido, target/revision, source revision e locks atuais | aplica operação via dispatcher uma vez, consome token em sucesso/noChange |
| queries | read autorizado e target quando relevante | sem mutation, ordem determinística, diagnostics |

Token inexistente/consumido: NOT_FOUND; token de outro cliente: PERMISSION_DENIED sem divulgar detalhes. Begin concorrente no mesmo cliente: CONFLICT (cancel explicitamente). Commit stale: STALE_REVISION, token pode ser cancelado; não aplicar alterações. Lock recheck obrigatório. No-op comparar TRS valores canônicos exatos, quaternion q/-q equivalência (normalize hemisphere apenas para comparação, não alterar arquivo silenciosamente). Não usar tolerância de apresentação para suprimir alteração intencional. Para quaternion de norma próxima de 1, não normalizar silenciosamente documento: validação e política de avaliação devem ser explícitas, avaliar rotação normalizando localmente sem mutar fonte. NaN/Infinity de chamadas diretas rejeitados. Validação do output e do candidato ocorre antes de publicar estado/patch; se handler propõe output inválido, INTERNAL_ERROR e rollback, nenhum ChangeSet. Side effects externos têm resultado próprio e não fingem rollback universal.

## Eventos/histórico
History patches na fundação: addObjectWithGeometry guarda objeto/recurso completos e inverse remove, replaceObjectTransform guarda before/after; preconditions conferem identidade e snapshot. Undo create remove IDs e limpa selection inválida, redo restaura IDs sem re-selecionar automaticamente. ChangeSet único por commit autoral, previousRevision/currentRevision, affected IDs e categorias; session changes separados, incluindo sanitize selection; lifecycle event documentOpened após substituição. Save event não avança revision. Rejected/noChange sem evento autoral. Subscriber falho não desfaz commit. History size e dedup limitados; não descartar entrada sem aviso/decisão prévia. Fixture compara canonical content, não revision como igualdade de conteúdo.
