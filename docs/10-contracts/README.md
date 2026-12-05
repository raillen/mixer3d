# Contratos de implementação

Status: contratos da v0.1 implementados e aceitos (MIX-001–013; F-01..F-23); schemas/semantics/surface ≡ runtime (paridade três drivers verificada). Esta pasta especifica fronteiras e dados; o refinamento concreto prevalece sobre exemplos conceituais anteriores. As regras do AGENTS.md e as decisões aprovadas prevalecem. Conflitos devem virar ADR, nunca ser resolvidos silenciosamente pelo implementador.

## Ordem de leitura
| Contrato | Autoridade |
|---|---|
| [Fronteiras e composição](module-boundaries.md) | Dependências, ownership, layout, pontos de entrada |
| [API matemática foundation](foundation-mathematics-api.md) | Contrato executável implementado e aceito (MIX-002, F-03) |
| [Documento e matemática](document-and-mathematics.md) | Identidades, revisões, unidades, tipos de estado |
| [Schema do documento v1](document-v1.schema.json) | Entrada autoral v1 (subset foundation), autoridade estrutural de arquivos v1 |
| [Schema do documento v2](document-v2.schema.json) | Forma canônica atual: primitiva + malha editável; leitura aceita v1/v2 |
| [Semântica executável](foundation-semantics.md) | Lifecycle, dirty, dedup, tokens, edge cases |
| [Golden fixtures](fixtures/README.md) | Corpus de referência matemática, documentos e replay |
| [Dispatcher e transações](dispatcher-and-transactions.md) | Execução, patch, histórico, eventos e erros |
| [Schemas foundation](foundation-commands.json) | Catálogo de inputs/outputs v0.1 implementado (autoridade runtime), machine-readable |
| [Schema de envelopes](command-envelope.schema.json) | Requests e respostas JSON |
| [Persistência e segurança](storage-and-security.md) | Formato inicial, recovery, permissões, import |
| [Automação e evidências](automation-and-evidence.md) | MCP/CLI, harness, replay e gates |
| [Modelagem, viewport e feedback](geometry-viewport.md) | Contratos transversais e extensões v0.2–v0.5 |
| [Superfícies e referências](reference-surface.md) | Dados e APIs v0.3–v0.7 |
| [Rig e animação](rig-animation.md) | Dados e operações v0.8+ |
| [Interface e aprendizagem](interaction-learning.md) | Interação semântica, componentes, a11y e tutorial |
| [Validação e entrega](../11-orchestration/foundation-acceptance.md) | Gates de v0.1 |
| [DAG v0.1](../11-orchestration/foundation-tasks.md) | Tarefas, dependências, evidência |

Os contratos v0.1 são suficientemente específicos para orientar o spike e as fatias iniciais; a versão de dependências (ADR-001), a escolha topológica (ADR-002) e a execução real (F-01..F-23 aceitos) estão resolvidas, mas os orçamentos de desempenho ainda são gates pendentes de medição em GPU real. Os capítulos posteriores são fronteiras estáveis propostas, não schemas congelados de cada ferramenta. A documentação de cada versão deve evoluir para inputs/outputs exatos e fixtures antes de delegar sua implementação. Não instalar todas as bibliotecas antecipadamente.
