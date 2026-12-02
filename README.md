# Mixer3D

Estúdio 3D web, local-first, de modelagem, texturização e animação de assets para jogos. Inspirado na filosofia de edição assistida do Petunia3D e na experiência procedural do CraftSuite.

**Estado:** **v0.1 VERIFIED-WITH-CAVEATS** (gate MIX-014, Release Verifier Qwen4-Max XHigh; F-01 a F-24 aceitos, todos os gates aplicáveis reproduzidos independentemente). Fundação: kernel matemático/cube, Document/Session, registry/dispatcher/histórico, selection/preview, codec ZIP/save-open, CLI `npm run mixer`, editor web + renderer Three + browser storage, MCP stdio `npm run agent:mcp` ([doc](docs/02-automation/mcp.md)), spike bridge loopback (ADR-007), evidência integração/security/a11y/perf ([doc](docs/09-delivery/v0.1-evidence.md)) — merged via PRs #2–#16. **Full 23-step replay passa via dispatcher, CLI E MCP real client (paridade três drivers); browser render real + axe 0 violations; 640 testes.** Escopo honesto: fatia foundation (cube/transform/undo/save-open/CLI/MCP/UI mínima), não editor completo; bridge NÃO integrado. **Caveats human-needed (não alegados pass):** GPU real, NVDA/Orca, WCAG certification, Firefox/WebKit, CI publication (blocked), licença de projeto pendente. **NÃO é release público** (0 tags, private:true). Próximo: v0.2 (viewport/primitivas/selection/transform/clay/medidas).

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
