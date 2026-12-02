# Protocolo de orquestração — modelo maior guia modelos menores

## Papéis
Proprietário (usuário): objetivo, escopo, licença, acesso e decisões de produto; controla execução dos agentes.
Orquestrador (ChatGPT, sob demanda): audita repositório, escreve contratos e ADRs, cria DAG e task packets, prioriza, interpreta evidências, revisa PR/diffs quando apresentados, aceita ou pede correções com base em critérios. Não há trabalho assíncrono nem monitoramento automático.
Implementer (LLM menor): lê contexto selecionado, respeita base commit e write scope, implementa apenas tarefa, roda gates, devolve relatório. Não decide arquitetura, bibliotecas críticas, mudanças de schema, permissões, formato, prioridade ou escopo unilateralmente.
Tester/Reviewer: verificar independentemente quando risco justificar. Um modelo pode exercer papéis em fases separadas; não fingir revisão independente. Usuário escolhe modelo e ferramenta; não exigir orquestrador adicional.

## Fluxo de uma tarefa
1. Orquestrador revisa HEAD e pré-requisitos; define objetivo, contratos e invariantes, inputs/outputs, write scope, out-of-scope, testes e critérios. Registra pacote Markdown com task ID e baseline commit.
2. Usuário entrega pacote ao agente escolhido. Agente lê AGENTS.md e apenas links indicados; valida baseline e relata divergência. Não carregar 60 skills inteiras. Se divergência de arquitetura, parar no ponto afetado e produzir BLOCKED com alternativas, continuar itens seguros.
3. Agente implementa menor fatia funcional. Testes primeiro para invariantes/bugs, handlers e adapters únicos; documentação no mesmo changeset. Não criar placeholders que simulam feature.
4. Agente entrega diff/commit/PR + handoff verificável. Status implemented significa código entregue, não aceite.
5. Orquestrador inspeciona diff, contratos, testes e evidências recebidas; pode rodar/revisar quando ferramentas disponíveis, registrar not run caso contrário. Findings com severidade, arquivo/linha, reprodução, contrato violado, correção mínima. Rejeitar fake test, cobertura removida, POO excessiva, duplicação, bypass MCP, problemas de autorização ou data loss.
6. Correção em pacote curto com IDs e regressões, não novo rewrite. Aceite só com todos gates aplicáveis; atualizar roadmap/changelog e liberar dependentes. Não aceitar código com falha crítica.

## DAG, concorrência e branches
Task ID MIX-NNN; cada tarefa tem dependencies, allowed write areas, acceptance, reviewer e risk. Somente tarefas cujas dependências estejam aceitas podem iniciar; spike pode gerar ADR sem implementar produto. Paralelizar somente módulos sem arquivos/contratos de escrita compartilhados; um owner por arquivo e mudança de schema. Integrar em ordem, rebase/merge conforme políticas do repositório, sem force push; conflito não se resolve sobrescrevendo mudanças. Branch sugerida task/mix-001-bootstrap; PR se usuário autorizar, não publicar sem instrução. Não editar main se regra de branch determinar PR. O baseline do pacote é HEAD no momento de delegar, não inventar commit.

## Contexto econômico para modelos menores
Context pack curto: AGENTS.md, tarefa, trechos de contrato, arquivos afetados, testes/fixtures, 1–3 skills pertinentes. Não enviar todo docs/ ou código massivo. Entradas sempre explícitas; outputs com schema e exemplos, estado anterior e posterior, casos negativos e limites. Preferir PRs pequenos verificáveis a grandes prompts “implemente tudo”. Não distribuir tarefas por número arbitrário de linhas; tamanho definido por coesão/risco. Se modelo falhar repetidamente, reduzir escopo, reproduzir teste mínimo, ou escalar decisão ao orquestrador. Não usar quantidade de tokens como qualidade; registrar custo/tempo somente quando medidos.

## Handoff obrigatório
taskIdentifier, baselineCommit, implementationCommit/PR, summary, changedFiles, commandsAddedOrChanged, architectureDecisions, tests[] (command, exit, status, artifact), diagnostics, unmetCriteria, risks, docsChanged, nextTaskRecommendation. Status pass/fail/not run/blocked por gate. Se teste falhar, não ocultar. Relatar reproduções de bugs e fixtures; visual screenshot apenas real. Não anexar secrets, tokens, paths pessoais nem projetos privados sem consentimento.

## Quando escalar
Conflito entre contratos, necessidade de nova dependência, licença, divergência de modelo de dados, algoritmo incerto, risco de corrupção, performance pior, segurança, change in public schema, UI/renderer que exige decisão, limitação de hardware ou ferramenta. Implementador pode propor alternativas, não aprovar sua própria exceção. Orquestrador registra ADR com status proposed/accepted/superseded e evidência; usuário decide quando afeta escopo ou custo. Mudanças pequenas de nomes/organização que não alteram contrato podem ser decididas localmente e relatadas.
