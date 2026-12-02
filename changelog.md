# Changelog

## 2026-12-02 — baseline documental
- Projeto nomeado Mixer3D; pesquisa Petunia3D/CraftSuite consolidada por domínio.
- Constituição local-first, reference-first, feedback-first e command-first.
- Contratos propostos de comandos, CLI, MCP stdio/bridge, catálogo, gates e roadmap.
- Nenhum runtime implementado, build ou teste executado nesta entrega.

## 2026-12-02 — governança de engenharia
### Changed
- AGENTS.md reforçado: clean code estrito, data-oriented design, funções antes de classes, composição e poucas abstrações, organização por domínio e command-first.
- agent.md aponta para a autoridade única; roadmap.md e changelog.md são os arquivos canônicos na raiz, com atualização obrigatória após entregas grandes.
### Docs
- Padrões de engenharia e fluxo de documentação/aceite detalhados. Histórico anterior preservado.
- Nenhuma implementação de runtime ou teste de build nesta etapa.

## 2026-12-02 — workforce do Prumo
### Added
- 20 agentes e 60 skills selecionados do Prumo, revisão fixada `f6e582903c1bb6d672b0a8785ff00d940da45cd3`, com avisos MIT, catálogo e guia de roteamento.
- 6 pacotes completos de skills fundamentais (architecture-quality, clean-code, mcp-integration, mcp-security, mcp-tooling, testing-quality); 54 perfis documentais com manifestos e links para materiais auxiliares upstream.
### Verification
- Importação documental via GitHub; scripts upstream não executados. Nenhum runtime, build ou testes funcionais implementados.

## 2026-12-02 — contratos e orquestração
### Added
- Contratos de módulos, matemática, dados, comandos/transações, storage/security, MCP/CLI/evidência e fronteiras de domínios futuros.
- 18 descriptors de comandos/queries v0.1 em JSON e schemas de envelope; não são runtime.
- Protocolo orquestrador/implementadores, DAG MIX-001–014, 24 critérios de aceite, template de tarefa, primeiro pacote MIX-001 e auditoria documental.
### Verification
- Documentação apenas; build, MCP, UI, benchmarks e testes funcionais ainda not run.

## 2026-12-02 — fixtures e pacotes de execução
### Added
- Schema de documento v1, regras de lifecycle/dedup/preview e golden fixtures de matemática, documentos e replay de 23 operações.
- Drafts MIX-002–014 com gates, context packs, write scope e dependências. MIX-001 continua a única tarefa pronta para delegação.
### Verification
- Corpus geométrico validado por produto vetorial e pares de edges durante autoria. Nenhum teste de runtime/CI/SDK executado nesta etapa.
