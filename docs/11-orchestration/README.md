# Orquestração do Mixer3D

O usuário atua como proprietário do projeto e decide escopo, licença e mudanças relevantes. ChatGPT atua como orquestrador sob demanda em conversas: planeja, escreve/atualiza contratos, divide tarefas, avalia evidência e revisa resultados quando fornecidos. Não monitora execução em background e não controla agentes externos automaticamente. Modelos menores são implementadores de tarefas fechadas; Prumo fornece perfis/skills, não um runtime obrigatório.

- [Protocolo de orquestração](orchestration-protocol.md)
- [DAG da fundação](foundation-tasks.md)
- [Critérios de aceitação](foundation-acceptance.md)
- [Template de pacote de tarefa](task-packet-template.md)
- [Catálogo dos 14 pacotes de trabalho](tasks/README.md) — MIX-001 implementado, aguardando revisão; demais drafts condicionados a aceite
- [Primeira tarefa pronta para delegar](tasks/MIX-001.md)
- [ADR-001 — fundação técnica e versões](decisions/adr-001-technical-foundation.md)
- [Auditoria e lacunas da documentação](documentation-backlog.md)

O roadmap.md na raiz continua autoridade de status de produto. O DAG é decomposição de execução, não uma segunda tabela de versões. IDs de tarefas são estáveis. Atualizar roadmap/changelog após grandes entregas e registrar evidências no handoff. Nenhuma feature é verified apenas porque seu código existe.

## Próxima tarefa liberada
[MIX-001 revisada](reviews/MIX-001.md), com aceite para avanço e ressalvas de CI. [MIX-002](tasks/MIX-002.md) é a única tarefa pronta para execução.
