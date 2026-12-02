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

## 2026-12-02 — bootstrap técnico (MIX-001)
### Added
- Scaffold TypeScript strict + Vite 8/Svelte 5 + Three.js 0.187/WebGL 2, com entradas separadas `src/entries/browser.ts` e `src/entries/node.ts`, lockfile npm e shell mínimo acessível sem features falsas.
- Smoke browser que cria um `WebGLRenderer`, desenha um cubo estático e libera os recursos; entrada Node headless que reporta o runtime sem DOM/WebGL.
- Guard de build que rejeita builtins Node, `@modelcontextprotocol/*` e `src/entries/node.ts` no bundle browser, com teste do predicado.
- Configs `tsconfig.base/browser/node`, ESLint 10 + typescript-eslint (regras type-aware `strictTypeChecked`/`stylisticTypeChecked`) + eslint-plugin-svelte, Prettier 3, Vitest 5 e [ADR-001](docs/11-orchestration/decisions/adr-001-technical-foundation.md).
- Dependências diretas fixadas: Svelte 5.59.2, Three.js 0.187.0, Vite 8.4.1, TypeScript 6.0.3, Vitest 5.1.2, ESLint 10.16.0, Prettier 3.10.1; Node `>=24` (testado em 24.23.0 e 26.13.0) e npm 11.20.0.
### Changed
- README, arquitetura/stack, índices de documentação, backlog e roadmap refletem o bootstrap real; v0.1 passa a in-progress, sem aceite e sem declarar features de edição.
### Verification
- `npm ci` exit 0 (178 pacotes) e `npm run check` exit 0: `svelte-check` 0 erros/0 warnings, ESLint 0 warnings, Prettier check, 2 arquivos/3 testes, build com 116 módulos.
- `node src/entries/node.ts` exit 0 sem DOM/WebGL; Chrome 156 headless (SwiftShader) renderizou WebGL 2 e o DOM confirmou `Three.js r187`; screenshot em [evidence](docs/11-orchestration/evidence/mix-001-browser-smoke.png); `npm audit` 0 vulnerabilidades.
- Build emite aviso de chunk >500 kB (568,46 kB JS; 146,57 kB gzip) por causa do renderer Three.js; nenhuma meta de performance foi fixada.
- Não executado: GPU/hardware real, Playwright/axe e SDK MCP. CI não publicado nem executado: o token disponível não tem escopo `workflow` e o GitHub rejeita `.github/workflows/`; a definição pretendida está preservada no ADR-001. Aceite do orquestrador pendente; MIX-002 não iniciado.

## 2026-12-02 — matemática e primitiva cube (MIX-002)
### Added
- `src/engine/mathematics`: `Vector3` e `Quaternion` com validação tipada (`INVALID_INPUT` com `path`), limite de coordenada 1e6, escala/dimensões estritamente positivas, tolerância de quaternion unitário 1e-6, normalização local de `q` (fonte intacta), equivalência `q`/`−q` e normalização de `-0`.
- `Bounds`, `ObjectTransform` e transformação `T × R × S` (`transformPoint`/`transformBounds`); bounds derivados podem exceder o limite de entrada sem truncamento.
- `src/engine/geometry/cube.ts`: receita `{ kind: "cube", dimensions }` e avaliação com 8 vértices, 12 arestas, 6 quads, 12 triângulos, normais planas outward, winding CCW e bounds local; independente de Three.js/DOM e sem IDs por índice.
- 51 novos testes unitários consumindo o golden fixture `cube-mathematics.json` (posições, faces, arestas, triângulos, topologia, bounds, transformações e casos inválidos) com tolerância `|a−b| ≤ 1e-9 + 1e-9·max(|a|,|b|)`.
### Changed
- `tsconfig.node.json` inclui `src/engine` e `resolveJsonModule`; ESLint permite números em template literals para diagnósticos, sem desativar outras regras.
### Verification
- `npm run check` exit 0: `svelte-check` 0/0, ESLint sem warnings, Prettier ok, 5 arquivos/54 testes, build inalterado (116 módulos).
- Golden fixture executada contra o runtime pela primeira vez; testes de não mutação, NaN/Infinity, `-0`, `q/-q`, AABB sob rotação e bounds acima do limite de entrada aprovados.
- Não executado: renderer/Three.js para a primitiva, half-edge, Playwright/axe, GPU real e CI. Aceite do orquestrador pendente; MIX-003 não iniciado.
