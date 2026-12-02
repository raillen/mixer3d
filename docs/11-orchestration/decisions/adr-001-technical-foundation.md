# ADR-001 — Fundação técnica: runtime, pacotes e separação browser/Node

- **Status:** accepted com ressalvas — baseline de stack aceita para avanço; CI/reprodução independente pendentes
- **Data:** 2026-12-02
- **Task:** [MIX-001](../tasks/MIX-001.md)
- **Baseline:** `2d71b3904f053e8b961a443350ded492a14cc1d3`
- **Branch:** `task/mix-001-bootstrap` (commit registrado no handoff)
- **Evidência visual:** [screenshot real do smoke browser](../evidence/mix-001-browser-smoke.png)

## Contexto

A documentação anterior propunha TypeScript strict, Svelte 5 + Vite, Three.js/WebGL 2 e
ferramentas de qualidade, mas nenhuma versão havia sido resolvida, nenhum lockfile existia e
nenhum build/teste real tinha sido executado. MIX-001 pede um scaffold mínimo com entradas
browser e Node distintas, compatibilidade verificada e sem implementar motor geométrico, Document,
dispatcher, MCP ou funcionalidades de edição.

As forças relevantes são: instalação limpa reproduzível; bundle browser sem código Node/MCP;
entrada Node executável sem DOM/WebGL; TypeScript estrito sem `any` ou supressões; superfície de
dependências pequena; versões reais compatíveis entre si; e documentação honesta sobre o que foi
executado e o que permanece pendente.

## Alternativas consideradas

| Tema | Alternativas | Decisão e motivo |
|---|---|---|
| Gerenciador de pacotes | npm 11.20.0; pnpm 12.16.1 | **npm**. Vem com o Node, `npm ci` é reproduzível a partir do lockfile e não exige ferramenta global adicional. pnpm está instalado na máquina, mas não demonstrou ganho necessário neste tamanho; adotá-lo exigiria documentar/instalar o gerenciador em CI e no onboarding. |
| TypeScript | 7.0.2 (latest); 6.0.3 | **6.0.3**. `typescript-eslint@8.74.0` declara peer `typescript >=4.8.4 <6.1.0` e `svelte-check@4.7.9` declara `^5.0.0 || ^6.0.0`. Usar 7.0.2 exigiria desabilitar lint de tipos ou conviver com peers inválidos. Reavaliar quando as duas ferramentas suportarem 7.x. |
| Bundler/framework | Vite 8 + Svelte 5; SvelteKit | **Vite 8.4.1 + Svelte 5.59.2**. Não há rotas, SSR ou data loading; SvelteKit adicionaria superfície e convenções sem consumidor nesta fatia. `@sveltejs/vite-plugin-svelte@7.3.2` declara suporte a Vite 8 e Svelte >=5.46.4. |
| Testes | Vitest 5.1.2; test runner do Node; Jest | **Vitest 5.1.2**. Reutiliza a transformação do Vite, roda em Node e evita configuração paralela. O teste de entrada Node usa `child_process` real, não mock. |
| Execução do entry Node | Node nativo (`node arquivo.ts`); `tsx` | **Node nativo**. Node >=24 remove tipos sem build; isso elimina `tsx` do diff. `erasableSyntaxOnly` no `tsconfig.node.json` garante que o entry não use sintaxe que o Node não consegue remover. |
| Lint/format | ESLint 10 + typescript-eslint + eslint-plugin-svelte; Prettier 3 | **ESLint + Prettier**. A combinação cobre TS, Svelte 5 e arquivos de configuração, já era a direção documentada e tem peers declarados para as versões escolhidas. Biome/oxlint exigiriam um spike próprio e não foram avaliados. |
| SDK MCP | instalar em MIX-001; adiar | **Adiar para MIX-009**. Metadados consultados em 2026-12-02: `@modelcontextprotocol/sdk@1.32.2`, licença MIT, Node >=18, peers `zod ^3.25 || ^4.0` e `@cfworker/json-schema ^4.1.1`; não foi instalado nem exercitado. O bootstrap não implementa MCP, autenticação ou transporte; instalar agora criaria dependência não validada. O guard de build já rejeita `@modelcontextprotocol/*` no bundle browser. |
| Validação em browser | Playwright; Chrome headless direto; nenhum | **Chrome headless direto para esta evidência**. Playwright não foi instalado nesta fatia; o Chrome for Testing disponível permitiu validar WebGL 2 sem aumentar o conjunto de dependências. Um gate automatizado de browser fica para a tarefa que criar a UI de verdade. |
| CI | workflow no GitHub Actions; nenhum | **Nenhum publicado nesta entrega**. A definição foi escrita e validada como YAML, mas o único token disponível (`gh`, escopos `repo`, `gist`, `read:org`, `admin:public_key`) não tem o escopo `workflow` e o GitHub rejeita o push de `.github/workflows/`: `refusing to allow an OAuth App to create or update workflow without workflow scope`. O conteúdo pretendido está preservado abaixo; publicar exige autorização de escopo pelo usuário. |

## Decisão

### Runtime e ferramentas

- Node.js `>=24` (`engines`), testado em `v24.23.0` e `v26.13.0`; npm `11.20.0` (`packageManager`).
- TypeScript `6.0.3`, Svelte `5.59.2`, Vite `8.4.1`,
  `@sveltejs/vite-plugin-svelte` `7.3.2`, Three.js `0.187.0`, `@types/three` `0.187.0`.
- Vitest `5.1.2`, ESLint `10.16.0`, `@eslint/js` `10.0.1`,
  `typescript-eslint` `8.74.0`, `eslint-plugin-svelte` `3.24.1`, `svelte-check` `4.7.9`,
  Prettier `3.10.1`, `prettier-plugin-svelte` `4.2.0`, `@types/node` `26.6.11`.
- Todas as versões são exatas e estão no `package-lock.json`; `npm ci` é o comando de instalação
  reproduzível. Não foram usados ranges (`^`, `~`) nas dependências diretas.

### Fronteiras e entradas

- `index.html` → `src/entries/browser.ts` → `src/interface/application-shell.svelte`. O browser
  monta a UI Svelte e renderiza um smoke Three.js/WebGL 2; não existe viewport de editor, Document
  ou comando.
- `src/entries/node.ts` é executado por `node src/entries/node.ts`, imprime um relatório JSON do
  runtime e não importa módulos internos, DOM ou WebGL. O teste spawna o entry real e verifica
  `hasDocument: false` e `hasWebGl2Context: false`.
- `src/rendering/compatibility-scene.ts` é um adapter de lifecycle do renderer: cria o contexto,
  desenha um cubo estático, reage a resize e libera geometria/material/renderer no `dispose`. A UI
  consome apenas o resultado tipado (`rendered | unsupported`) e não conhece Three.js.
- `src/interface/application-shell.svelte` não declara botões, menus ou controles inoperantes. O
  texto deixa explícito que nenhuma ferramenta de edição está implementada.

### Typecheck e limites de runtime

- `tsconfig.base.json`: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters` e
  `verbatimModuleSyntax`.
- `tsconfig.browser.json`: `lib` DOM, `types: ["vite/client"]`, `moduleResolution: bundler` e
  `noEmit`. A checagem de `.svelte` é feita por `svelte-check`, que é o typechecker do framework;
  `tsc` isolado não resolve a importação de componentes `.svelte`.
- `tsconfig.node.json`: `lib: ["ES2022"]`, `types: ["node"]`, `erasableSyntaxOnly` e `noEmit`.
  O entry Node não compila DOM. `skipLibCheck` é usado somente nesse projeto porque
  `vite.config.ts` importa declarações do plugin Svelte que referenciam tipos DOM; arquivos do
  projeto continuam checados e o entry Node permanece sem `lib` DOM.
- Não há `any`, `@ts-ignore`, `@ts-nocheck`, `!` não-nulo, cast para esconder erro ou supressão de
  regra. `JSON.parse` no teste é tratado como `unknown` pelo matcher, sem propagar `any`.

### Lint de tipos

`eslint.config.js` habilita `tseslint.configs.strictTypeChecked` e
`tseslint.configs.stylisticTypeChecked` para `**/*.{ts,svelte}`, com `parserOptions.project`
apontando para os dois `tsconfig` e `extraFileExtensions: [".svelte"]`. Ou seja, o lint consome
informação de tipos e cobre também o bloco `<script lang="ts">` do componente, não apenas regras
sintáticas. `no-undef` do preset JavaScript é desligado porque o TypeScript resolve os
identificadores e porque `$state`/`$derived` são runas do compilador Svelte; a regra equivalente de
tipos permanece ativa. Nenhuma regra foi rebaixada para obter `exit 0`.

### Guarda do bundle

`vite.config.ts` registra o plugin `mixer3d-reject-server-only-modules`:

- `resolveId` (com `enforce: "pre"`) falha se o grafo resolver um builtin Node (`isBuiltin`),
  `@modelcontextprotocol/*` ou `src/entries/node.ts`.
- `generateBundle` repete a verificação sobre os módulos efetivamente incluídos no chunk, cobrindo
  uma inclusão acidental que escapasse do resolvedor.
- O teste `tests/server-only-modules.test.ts` cobre o predicado (`node:fs`, `fs`, SDK MCP, entry
  Node) e permite módulos browser (`three`, caminho relativo). A eficácia do plugin foi confirmada
  com duas probes temporárias — `import "node:fs"` e `import "./node"` — ambas falharam o build com
  a mensagem `Server-only module in browser bundle` e foram revertidas.

### Licenças e proveniência

- Dependências diretas: MIT (Svelte, Vite, plugin Svelte, Three.js, `@types/three`,
  `@types/node`, Vitest, ESLint, `@eslint/js`, typescript-eslint, eslint-plugin-svelte,
  svelte-check, Prettier, prettier-plugin-svelte); Apache-2.0 (TypeScript).
- Varredura do lockfile resolvido: 205 entradas, todas com licença declarada; 155 MIT,
  19 Apache-2.0, 12 MPL-2.0, 8 BSD-2-Clause, 7 ISC, 2 BlueOak-1.0.0, 2 BSD-3-Clause. Nenhuma
  GPL/AGPL/LGPL. As 12 entradas MPL-2.0 são variantes de `lightningcss` usadas no processamento
  de CSS em build; não foram modificadas.
- Nenhum código do Petunia3D (GPL) foi copiado. A licença do código do Mixer3D continua pendente
  de decisão do usuário; este ADR não a escolhe.

## Consequências

### Positivas

- Instalação limpa reproduzível e versões rastreáveis; nenhuma dependência especulativa de runtime
  além de `svelte` e `three`.
- O bundle browser é construído sem builtins Node/MCP e o entry Node roda sem DOM/WebGL, com
  verificação automatizada e evidência executada.
- TypeScript estrito, Svelte compilado e lint/format reais, sem desabilitar regras para obter
  sucesso.
- A separação de entradas e de `tsconfig` deixa explícito o que cada runtime pode importar, sem
  criar um monorepo ou um framework de composição.

### Negativas e limites

- O chunk browser tem 568,46 kB minificado (146,57 kB gzip) e o build emite aviso de chunk
  >500 kB, principalmente por causa do renderer Three.js. Nenhuma meta de performance foi medida
  ou fixada; otimização/code splitting fica para quando houver viewport real.
- TypeScript 7.0.2 não é usado enquanto `typescript-eslint` e `svelte-check` não o suportarem.
- A execução nativa de `.ts` exige Node >=24 e sintaxe apagável; `tsx` não está disponível como
  fallback.
- A validação WebGL 2 foi feita em Chrome 156 headless com SwiftShader (software), não em GPU real.
  Matriz de hardware/navegadores e teste de acessibilidade automatizado (axe/Playwright) não foram
  executados.
- Nenhum workflow de CI foi publicado nem executado em runner: o token disponível não tem escopo
  `workflow` (ver "CI pendente"). A reprodutibilidade em CI permanece não verificada.
- SDK MCP, storage, workers, PWA, half-edge, Tailwind, Lucide, gl-matrix, Earcut, Manifold,
  three-mesh-bvh, xAtlas, meshoptimizer, fflate, Playwright e axe-core não foram instalados.

## Evidência executada

Ambiente: Linux x64, Node `v24.23.0` e `v26.13.0`, npm `11.20.0`; data 2026-12-02.

| Comando | Resultado |
|---|---|
| `npm ci --no-audit --no-fund` | exit 0; 178 pacotes; lockfile consumido sem alterações |
| `npx -y node@24 node_modules/vitest/vitest.mjs run` e `npx -y node@24 node_modules/vite/bin/vite.js build` | exit 0; 3 testes e build de 116 módulos no mínimo declarado (Node 24.23.0), com stderr vazio no entry |
| `npm run typecheck` | exit 0; `svelte-check` 0 erros/0 warnings; `tsc -p tsconfig.node.json` sem diagnósticos |
| `npm run lint` | exit 0; ESLint sem warnings (`--max-warnings=0`) |
| `npm run format:check` | exit 0; todos os arquivos checados pelo Prettier |
| `npm test` | exit 0; 2 arquivos, 3 testes aprovados |
| `npm run build` | exit 0; 116 módulos; `index.html` 0,49 kB; CSS 1,16 kB; JS 568,46 kB (146,57 kB gzip); aviso de chunk >500 kB |
| `node src/entries/node.ts` | exit 0; JSON com `hasDocument: false` e `hasWebGl2Context: false` |
| Chrome for Testing 156.0.8078.80, headless, SwiftShader | DOM com `Three.js r187 renderizou uma cena de teste em WebGL 2.`; screenshot em [evidence/mix-001-browser-smoke.png](../evidence/mix-001-browser-smoke.png) |
| `npm audit --json` | exit 0; 0 vulnerabilidades (info/low/moderate/high/critical) |
| probes temporárias `import "node:fs"` e `import "./node"` | `npm run build` exit 1 com `Server-only module in browser bundle`; probes revertidas |

Os gates F-01 e F-02 da [matriz de aceitação](../foundation-acceptance.md) estão cobertos segundo evidência local do implementador; aceitos para avanço pelo orquestrador com ressalvas (ver revisão). O CI não foi executado. Nada neste ADR
declara v0.1 completa ou verificada.

## CI pendente

Publicar `.github/workflows/quality.yml` exige que o token de push tenha o escopo `workflow`
(`gh auth refresh -s workflow` ou um PAT com `repo` + `workflow`). Com o token atual o push falha
antes de atualizar qualquer ref. Definição pretendida, a recriar quando o escopo for concedido:

```yaml
name: quality

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run check
```

O YAML acima foi validado localmente com `yaml.safe_load` (job `quality` reconhecido) antes de ser
removido do commit.

## Pendências

1. Aceite de escopo/arquitetura registrado em [revisão MIX-001](../reviews/MIX-001.md); reprodução independente e CI pendentes.
2. Licença do código próprio (decisão do usuário).
3. Validação WebGL 2 em GPU/hardware real e matriz de navegadores.
4. Avaliação e instalação do SDK MCP em MIX-009, com teste de cliente real.
5. Execução do workflow de CI em runner GitHub.
6. Baseline de performance quando existir viewport/cena representativa; não usar o smoke atual
   como benchmark.
7. MIX-002 liberado; aguarda implementação.

## Status

Accepted com ressalvas conforme [revisão do orquestrador](../reviews/MIX-001.md). Nenhuma reexecução independente foi realizada; gates de release permanecem pendentes.
