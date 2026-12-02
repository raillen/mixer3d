# Mixer3D

Estúdio 3D web, local-first, de modelagem, texturização e animação de assets para jogos. Inspirado na filosofia de edição assistida do Petunia3D e na experiência procedural do CraftSuite.

**Estado:** v0.1 funcionalmente completa + evidência de integração; F-01 a F-23 aceitos. MIX-001–010, MIX-012, MIX-015, MIX-016 (fundação: kernel matemático/cube, Document/Session, registry/dispatcher/histórico, selection/preview, codec ZIP/save-open, CLI `npm run mixer`, editor web + renderer Three + browser storage, MCP stdio `npm run agent:mcp`), MIX-013 (spike bridge loopback, ADR-007) e MIX-011 (evidência integração/security/a11y/perf, [doc](docs/09-delivery/v0.1-evidence.md)) **accepted e merged** via PRs #2–#16 com revisões independentes APPROVED. **Full 23-step replay passa via dispatcher, CLI E MCP real client (paridade três drivers); browser render real + axe 0 violations; perf medido honesto (SwiftShader); bridge spike F-21 defesas provadas.** Resta MIX-014 (gate de aceite v0.1, F-24 release readiness, Release Verifier). v0.1 continua in-progress até o gate; GPU real/screen-reader/CI publication human-needed.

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
