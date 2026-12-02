# Workforce — agentes e skills do Prumo no Mixer3D

## Proveniência e limites
Fonte [poppyTM/prumo](https://github.com/poppyTM/prumo/tree/f6e582903c1bb6d672b0a8785ff00d940da45cd3/src/prumo/resources/workforce), commit `f6e582903c1bb6d672b0a8785ff00d940da45cd3`. MIT: avisos preservados em [agents/PRUMO-LICENSE.txt](../../agents/PRUMO-LICENSE.txt) e [skills/PRUMO-LICENSE.txt](../../skills/PRUMO-LICENSE.txt). A licença do código próprio do Mixer3D ainda não foi decidida. O conteúdo importado é material de apoio, não orquestrador ativo ou integração de runtime. Não presumir ferramentas Prumo instaladas, executar scripts automaticamente ou enviar dados externos. O AGENTS.md e os contratos canônicos do Mixer3D prevalecem sobre upstream; quando divergirem, registrar decisão. Carregar apenas o papel e as skills necessários para o contexto atual.

## Inventário
- 20 agentes: AGENT.md + manifest.json originais, [índice](../../agents/README.md).
- 60 skills: SKILL.md + manifest.json originais, [índice](../../skills/README.md).
- 6 pacotes completos: architecture-quality, clean-code, mcp-integration, mcp-security, mcp-tooling, testing-quality. Scripts preservados como referência, não executados nem homologados.
- 54 perfis documentais: arquivos auxiliares podem faltar; acessar a origem fixada pelo índice. Não declarar instalação nativa/operacional do Prumo.
- Dependências obrigatórias dos 20 agentes selecionados: todas as skills requeridas possuem o documento e manifesto local. Skills opcionais e alguns handoffs de origem podem não estar incluídos; delegar manualmente a papel equivalente, ou buscar upstream apenas quando necessário.

## Roteamento por tarefa
| Tarefa | Responsabilidade principal | Skills úteis |
|---|---|---|
| Descoberta e planejamento | explorer → architect | prumo-navigation, lean-progressive-context, architecture-quality, clean-code |
| Core de dados e topologia | engine-engineer + implementer | game-engine-architecture, editor-tooling, scene-graph, lang-typescript, applied-mathematics-dsp |
| Shaders e viewport | renderer-engineer | rendering-3d, rendering-2d, shaders, lang-glsl, performance-web |
| Ferramentas e histórico | editor-engineer | editor-tooling, input-handling, clean-code, state-management |
| Referências/forma/rig | scientific-computing-agent + editor-engineer | computational-physics, applied-mathematics-dsp, asset-reference-research, visual-reference-research |
| UI e aprendizado | ux-architect + frontend-engineer + design-system-engineer | ux-architecture, cognitive-clarity, design-tokens, ui-implementation, wireframing |
| Acessibilidade | accessibility-reviewer | accessibility, keyboard-accessibility, contrast, screen-reader, focus-management, motion-accessibility, zoom-reflow |
| MCP/CLI | architect + implementer + tester | mcp-integration, mcp-tooling, mcp-security, api-contract-testing |
| Dados locais e segurança | security-architect + security-reviewer | secure-coding, threat-modeling, filesystem-security, untrusted-project-security, serialization |
| Performance | performance-agent | performance-web, performance-native, benchmarking, memory-management, concurrency-quality |
| Teste e regressão | tester + debugger | testing-quality, playwright-ui, visual-regression, api-contract-testing |
| Revisão independente | reviewer + quality-reviewer | code-review, clean-code, architecture-quality, security-review |
| Documentação e release | documentation-maintainer + release-verifier | documentation, documentation-for-llms, dependency-management, release-engineering |

## Workflow
Explorer entrega mapa mínimo do código e requisitos, architect fecha contratos e alternativas; implementer/especialista executa fatia; tester verifica comandos, fixtures e gates; reviewer avalia sem inventar evidência; documentation-maintainer atualiza docs/roadmap/changelog e release-verifier consolida. Não criar múltiplos agentes para tarefa trivial. Revisão independente proporcional ao risco, segurança para filesystem/MCP/import, acessibilidade para interface, performance somente com medidas. Cada handoff inclui objetivo, contratos, arquivos, evidência real, riscos, status e próximo passo. Agentes não modificam simultaneamente os mesmos módulos sem coordenação. Se a ferramenta não suporta multiagente, um agente assume papéis em fases explícitas. Nenhum manifesto amplia permissões ou substitui consentimento.

## Atualização de recursos
Fixar revisão de origem, comparar diffs, verificar MIT/avisos e integridade, atualizar índices e manifesto de importação. Não alterar upstream silenciosamente; customizações do Mixer3D ficam nos docs e AGENTS.md. Auditoria de scripts e compatibilidade é pré-requisito para uso automatizado.
