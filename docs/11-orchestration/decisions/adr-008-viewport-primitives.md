# ADR-008 — Primitivas paramétricas, sessão de view e controles de viewport (v0.2)

- **Status:** accepted pelo proprietário (2026-12-04), com revisão independente **NOT RUN** (desvio autorizado; ver MIX-017).
- **Data:** 2026-12-04
- **Task:** [MIX-017](../tasks/MIX-017.md)
- **Baseline:** `f17e0df`

## Contexto

A v0.2 exige primitivas, viewport navegável, seleção, transform por gizmo, clay e medidas, com a mesma alteração por UI, CLI e MCP. O modelo v1 só conhecia o cubo, e o viewport era estático.

## Decisões

1. **Receitas novas dentro de `schemaVersion: 1`.** `recipe` vira união discriminada por `kind`: cube (inalterado, `dimensions`), plane, sphere, cylinder, cone, torus, capsule, cada um com parâmetros próprios. Não há release publicada (0 tags, `private: true`), então não há leitor antigo a proteger. Isto é uma exceção à regra "versionar schema quando introduzir"; o primeiro bump fica para a malha editável (v0.4).
2. **Malha em laços de faces.** `evaluatePrimitive` devolve quads/n-gons CCW, entrada da futura malha half-edge. Sphere, cylinder, cone, capsule e torus saem de uma única revolução em +Y. Limite de 64 segmentos.
3. **View é sessão.** `view.set`, `view.frame`, `view.get`: câmera (position, target, projection), shading (solid, clay, wireframe) e ferramenta. Sem revision, sem Undo, não persistida no `.mixer3d`. A UI despacha `view.set` ao fim do gesto, nunca por frame.
4. **`object.measure`** informa tamanho local, caixa world alinhada aos eixos e distância entre origens, com `quality` e `method`.
5. **`OrbitControls` e `TransformControls`** do Three.js 0.187 (já instalado) para navegação e gizmo. O renderer só emite intenções; o controller despacha `tool.begin/update/commit/cancel`, um update por frame no máximo.
6. **Atalhos de uma tecla só com o canvas focado** (WCAG 2.1.4); todos têm botão equivalente.
7. **Clique repetido no mesmo ponto (≤ 4 px) cicla entre os objetos sobrepostos**, começando pelo mais próximo na ordem de profundidade. Shift/Ctrl mantém o significado de adicionar/remover e não cicla. O renderer só informa se o clique repetiu; a escolha é função pura em `pick-policy.ts`.

## Alternativas rejeitadas

- Uma caixa `dimensions` única para todo tipo: plano e toro não cabem nela sem campo ignorado.
- Bump para `schemaVersion: 2` agora: exigiria migração sem nenhum arquivo publicado.
- Controles de câmera e gizmo próprios: mais código para o mesmo comportamento.

## Consequências

- Um build v0.1 abrindo um arquivo com esfera responde `INVALID_DOCUMENT`, não `UNSUPPORTED_SCHEMA_VERSION`.
- Ctrl+roda sobre o canvas aproxima a cena em vez do zoom do navegador; Ctrl+`+`/`-` continua funcionando.
- Bundle browser: 757,24 kB → 843,16 kB minificado (200,23 → 222,04 kB gzip).

## Proveniência

Navegação e atalhos tomam o Petunia3D como referência de **comportamento**, a partir da documentação (`docs/manual/viewport.md`, `docs/tools/*.md`, `docs/shortcuts/cheatsheet.md`). O Petunia3D é GPL-3.0-or-later: nenhum código ou asset foi copiado e o código-fonte não foi consultado.
