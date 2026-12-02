# Mixer3D

Estúdio 3D web, local-first, de modelagem, texturização e animação de assets para jogos. Inspirado na filosofia de edição assistida do Petunia3D e na experiência procedural do CraftSuite.

**Estado:** bootstrap técnico da fundação entregue em MIX-001 (build browser Vite/Svelte + Three.js/WebGL 2, entrada Node headless, TypeScript strict, lint, testes e lockfile). Nenhuma funcionalidade de edição existe ainda: Document, dispatcher, comandos, CLI, MCP e persistência não foram implementados. MIX-001 aceito para avanço com ressalvas de CI/reprodução independente; v0.1 continua in-progress. Próxima tarefa: MIX-002 (matemática e geometria pura).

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
- [Tarefa atual MIX-002](docs/11-orchestration/tasks/MIX-002.md)
- [ADR-001 — fundação técnica](docs/11-orchestration/decisions/adr-001-technical-foundation.md)
- [Contrato command-first e MCP](docs/02-automation/command-system.md)
- [Roadmap](roadmap.md)
- [Instruções para agentes](AGENTS.md) · [agent.md](agent.md)
- [Changelog](changelog.md)
- [Padrões de engenharia](docs/09-delivery/engineering-standards.md)
- [Workforce](docs/09-delivery/workforce.md)

O editor deverá funcionar sem backend obrigatório; o MCP local será um adaptador opcional do mesmo motor de comandos, destinado à automação e aos testes por agentes.
