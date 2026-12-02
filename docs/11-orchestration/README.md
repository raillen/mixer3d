# Orquestração do Mixer3D

O usuário atua como proprietário do projeto e decide escopo, licença e mudanças relevantes. ChatGPT atua como orquestrador sob demanda em conversas: planeja, escreve/atualiza contratos, divide tarefas, avalia evidência e revisa resultados quando fornecidos. Não monitora execução em background e não controla agentes externos automaticamente. Modelos menores são implementadores de tarefas fechadas; Prumo fornece perfis/skills, não um runtime obrigatório.

- [Protocolo de orquestração](orchestration-protocol.md)
- [DAG da fundação](foundation-tasks.md)
- [Critérios de aceitação](foundation-acceptance.md)
- [Template de pacote de tarefa](task-packet-template.md)
- [Catálogo dos 14 pacotes de trabalho](tasks/README.md) — MIX-001 aceito com ressalvas; MIX-002 merged; MIX-003/MIX-012 liberados; demais drafts condicionados a aceite
- [Checkpoint operacional de retomada](execution-state.md)
- [ADR-001 — fundação técnica e versões](decisions/adr-001-technical-foundation.md)
- [Auditoria e lacunas da documentação](documentation-backlog.md)

O roadmap.md na raiz continua autoridade de status de produto. O DAG é decomposição de execução, não uma segunda tabela de versões. IDs de tarefas são estáveis. Atualizar roadmap/changelog após grandes entregas e registrar evidências no handoff. Nenhuma feature é verified apenas porque seu código existe.

## Próximas tarefas liberadas
[MIX-003](tasks/MIX-003.md) (Document/Session/canonicalização) e [MIX-012](tasks/MIX-012.md) (spike half-edge), baseline `ad6d0dc`, em branches/worktrees isoladas. MIX-002 merged via PR #2; verificação independente pós-merge em curso.
