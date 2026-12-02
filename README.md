# Mixer3D

Estúdio 3D web, local-first, de modelagem, texturização e animação de assets para jogos. Inspirado na filosofia de edição assistida do Petunia3D e na experiência procedural do CraftSuite.

**Estado:** funcionalidade core v0.1 completa. MIX-001 (bootstrap) aceito com ressalvas de CI; MIX-002 (kernel matemático/cube), MIX-003 (Document/Session, [doc](docs/01-engine/document.md)), MIX-015 (cleanup), MIX-012 (spike half-edge, ADR-002), MIX-004 (registry + validação, [doc](docs/02-automation/command-system.md), ADR-003), MIX-005 (writer/histórico/dedup, ADR-004), MIX-006 (selection/preview), MIX-007 (codec ZIP + save/open, [doc](docs/07-platform/local-first.md), ADR-005), MIX-008 (CLI + replay, `npm run mixer`), MIX-010 (editor web + renderer Three + browser storage, [doc](docs/03-experience/interface-accessibility-learning.md)), MIX-009 (MCP stdio + paridade real client, [doc](docs/02-automation/mcp.md), ADR-006, `npm run agent:mcp`) e MIX-016 (cleanup teste) **accepted e merged** via PRs #2–#14 com revisões independentes APPROVED. **Full 23-step replay passa sem overrides via dispatcher, CLI E MCP real client (paridade três drivers); browser render real + axe 0 violations; F-01 a F-19 + F-22 aceitos.** Restam MIX-011 (integração/a11y/security/perf), MIX-013 (bridge spike) e MIX-014 (gate de aceite v0.1). v0.1 continua in-progress até o gate.

## Requisitos e comandos

Node.js `>=24` e npm 11. A instalação reproduzível usa o lockfile:

```bash
npm ci
npm run dev        # servidor de desenvolvimento
npm run check      # typecheck + lint + format:check + test + build
npm run preview    # serve o dist após o build
node src/entries/node.ts
```

- [Documentação completa](docs/README.md)
- [Constituição de engenharia](docs/00-product/constitution.md)
- [Revisão MIX-001](docs/11-orchestration/reviews/MIX-001.md)
- [Tarefa MIX-002](docs/11-orchestration/tasks/MIX-002.md) · [API matemática](docs/10-contracts/foundation-mathematics-api.md)
- [ADR-001 — fundação técnica](docs/11-orchestration/decisions/adr-001-technical-foundation.md)
- [Contrato command-first e MCP](docs/02-automation/command-system.md)
- [Roadmap](roadmap.md)
- [Instruções para agentes](AGENTS.md) · [agent.md](agent.md)
- [Changelog](changelog.md)
- [Padrões de engenharia](docs/09-delivery/engineering-standards.md)
- [Workforce](docs/09-delivery/workforce.md)

O editor deverá funcionar sem backend obrigatório; o MCP local será um adaptador opcional do mesmo motor de comandos, destinado à automação e aos testes por agentes.
