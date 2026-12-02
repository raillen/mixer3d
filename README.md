# Mixer3D

Estúdio 3D web, local-first, de modelagem, texturização e animação de assets para jogos. Inspirado na filosofia de edição assistida do Petunia3D e na experiência procedural do CraftSuite.

**Estado:** fundação em andamento. MIX-001 entregou o bootstrap (build browser Vite/Svelte + Three.js/WebGL 2, entrada Node headless, TypeScript strict, lint, testes e lockfile); MIX-002 entregou o kernel matemático puro e a avaliação da primitiva cube (validação de vetor/quaternion/TRS, `T × R × S`, bounds local/world, 8/12/6/12 e golden fixture). Nenhuma funcionalidade de edição existe ainda: Document, dispatcher, comandos, CLI, MCP e persistência não foram implementados. O aceite do orquestrador está pendente e v0.1 continua in-progress.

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
- [ADR-001 — fundação técnica](docs/11-orchestration/decisions/adr-001-technical-foundation.md)
- [Contrato command-first e MCP](docs/02-automation/command-system.md)
- [Roadmap](roadmap.md)
- [Instruções para agentes](AGENTS.md) · [agent.md](agent.md)
- [Changelog](changelog.md)
- [Padrões de engenharia](docs/09-delivery/engineering-standards.md)
- [Workforce](docs/09-delivery/workforce.md)

O editor deverá funcionar sem backend obrigatório; o MCP local será um adaptador opcional do mesmo motor de comandos, destinado à automação e aos testes por agentes.
