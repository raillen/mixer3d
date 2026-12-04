# Mixer3D — base documental

Baseline: 2026-12-02. Pesquisa consolidada de três análises: Petunia3D Web, motor híbrido e edição assistida. O nome oficial do projeto é Mixer3D. Este índice descreve a base documental de pesquisa (estado inicial: APIs/versões/metas/algoritmos propostos necessitavam validação). **Atualização 2026-12-02: a fatia foundation v0.1 está implementada e aceita (F-01..F-23 verified-with-caveats; ver [roadmap](../roadmap.md) e [matriz de aceitação](11-orchestration/foundation-acceptance.md)); capítulos v0.2+ permanecem propostos.**

## Ordem de leitura
| Domínio | Documento |
|---|---|
| Produto | [Visão, escopo e constituição](00-product/constitution.md) |
| Pesquisa | [Auditoria Petunia3D e CraftSuite](00-product/research.md) |
| Arquitetura | [Motor, stack, documento e fronteiras](01-engine/architecture.md) |
| Geometria | [Kernel, ferramentas e operações](01-engine/geometry.md) |
| Documento | [Document, sessão e canonicalização](01-engine/document.md) |
| Automação | [Command Engine](02-automation/command-system.md) |
| Automação | [MCP, CLI, bridge e agentes](02-automation/mcp.md) |
| Automação | [Catálogo inicial de comandos](02-automation/command-catalog.md) |
| Experiência | [Interface, acessibilidade e aprendizagem](03-experience/interface-accessibility-learning.md) |
| Experiência | [Feedback, percepção espacial e diagnóstico](03-experience/feedback-spatial.md) |
| Referências | [Reference Studio, traçado e projeção](04-reference/reference-studio.md) |
| Superfícies | [Materiais, UV e pintura](05-surface/materials-uv-paint.md) |
| Movimento | [Animação e Smart Rig](06-animation/animation-rig.md) |
| Local-first | [Persistência, offline, segurança e formatos](07-platform/local-first.md) |
| Performance | [Jobs, caches, memória e orçamento](08-performance/performance.md) |
| Entrega | [Roadmap e critérios de aceite](../roadmap.md) |
| Entrega | [Qualidade, agentes e governança](09-delivery/quality-and-agents.md) |
| Engenharia | [Padrões de código e organização](09-delivery/engineering-standards.md) |
| Workforce | [Agentes e skills](09-delivery/workforce.md) |
| Histórico | [Changelog](../changelog.md) |
| Contratos | [Arquitetura e contratos implementáveis](10-contracts/README.md) |
| Orquestração | [DAG, pacotes e protocolo](11-orchestration/README.md) |
| Decisão | [ADR-001 — bootstrap técnico](11-orchestration/decisions/adr-001-technical-foundation.md) |
| Decisão | [ADR-002 — representação half-edge](11-orchestration/decisions/adr-002-half-edge-representation.md) |
| Decisão | [ADR-003 — validação runtime de schema](11-orchestration/decisions/adr-003-runtime-json-schema-validation.md) |
| Decisão | [ADR-004 — limites de histórico/dedup/request](11-orchestration/decisions/adr-004-history-dedup-transport-limits.md) |
| Decisão | [ADR-005 — codec ZIP nativo (fflate)](11-orchestration/decisions/adr-005-zip-dependency.md) |
| Decisão | [ADR-006 — SDK MCP e servidor stdio local](11-orchestration/decisions/adr-006-mcp-sdk-stdio-architecture.md) |
| Decisão | [ADR-007 — bridge loopback local (spike)](11-orchestration/decisions/adr-007-local-bridge-loopback-spike.md) |
| Decisão | [ADR-008 — primitivas e viewport v0.2](11-orchestration/decisions/adr-008-viewport-primitives.md) |
| Lacunas | [Auditoria documental](11-orchestration/documentation-backlog.md) |
| Fontes | [Referências técnicas e proveniência](references.md) |

Regras transversais: UI, CLI, MCP, testes e atalhos usam um único dispatcher; documentos, sessão e render são separados. Consulte [AGENTS.md](../AGENTS.md). Não introduzir novos sistemas sem necessidade demonstrada.
