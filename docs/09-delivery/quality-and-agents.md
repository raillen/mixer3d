# Qualidade, governança e agentes

## Clean code e decisões
Regras normativas: [AGENTS.md](../../AGENTS.md) e [engineering-standards.md](engineering-standards.md). Preferir DOD, tipos/records e funções, composição em vez de classes/herança. Toda implementação atualiza o capítulo canônico; grandes entregas atualizam [roadmap.md](../../roadmap.md) e [changelog.md](../../changelog.md). Consulte [workforce](workforce.md) para papéis e skills.
Nomes completos, funções coesas/pequenas, dados separados de comportamento, comentários de intenção apenas, TypeScript strict, sem dependências especulativas. Single writer, IDs estáveis, fronteiras de adapters. ADRs datados com contexto, alternativas, decisão, consequências, status e evidência; atualizar docs no PR. Sem alegar conformidade por existir especificação. Licenças: Petunia3D declara GPL-3.0-or-later na análise; PropCraft declara MIT; verificar cada fonte e biblioteca antes de reutilizar. Reimplementação independente é direção proposta, licença Mixer3D pendente. Não copiar código/imagens protegidas sem autorização.

## Gates
- Typecheck/lint/build, unitários matemáticos e invariantes (Vitest/fast-check).
- Contratos comando/query: schemas, erro/no-op, revision, auth, undo/redo, cancel, batch atomicity e paridade.
- Persistência/migrations/import hostile, bounds, zip bomb, resource quotas, external URLs e segurança bridge.
- MCP end-to-end real: discovery, execute, query, resource, errors, permission, cancel/reconnect, stale result. CLI/headless fixtures sem GPU.
- UI Playwright: keymap, gesture, keyboard, focus restore, mouse/pen, resize, split, hidden states, no accidental scroll edits.
- Visual: golden PNG por renderer/version, overlays, materials, shader, color/contrast; tolerância e revisão humana. Não substitui teste geométrico.
- A11y axe-core + screen reader real, high contrast, scale, reduced motion, alternative gestures; WCAG AA objetivo, não certificação.
- Performance benchmark corpus, p95, memória, idle, context loss, hardware modesto. Sem promessas não medidas.
- Usability: novatos e experientes; tarefas caixa, alinhar braços, espada, UV, rig/loop, recuperação. Comparar Essential/Assisted/Analytical, completion, time, error, retries, comfort; amostra pequena não universaliza.

## Workflow de agentes
Explorer identifica fontes e lacunas, Architect define contratos/ADR, Implementer entrega fatia, Tester usa fixtures e MCP, Reviewer inspeciona diff e invariantes, Accessibility/Performance/Security validam gates, Docs atualiza catálogo, Release consolida evidência. Papéis são responsabilidades, não agentes obrigatórios. Handoff com escopo, commit, arquivos, comandos, inputs reproduzíveis, testes pass/fail/not run/blocked, screenshots reais, métricas e pendências. Test agent pode replay comandos sem acessar arquivos fora de escopo. Custos/tokens e tempo de benchmark se medidos, sem inventar. Manter AGENTS curto e documentação por domínio. Não iniciar automação externa ou enviar conteúdo sem autorização.

## Definition of Done por feature
Registro + schema + descriptor semântico + handler + canExecute + preview quando aplicável + errors + tests + Undo quando autoral + UI acessível quando exposta + MCP/CLI parity + docs + evidence. Teste de comando não substitui aceitação visual. Ações de preferência/sessão não exigem Undo autoral. Não há código implementado neste baseline.
