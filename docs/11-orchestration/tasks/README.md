# Pacotes de trabalho v0.1

[MIX-001](MIX-001.md) aceito com ressalvas; [MIX-002](MIX-002.md) **accepted** (PR #2); [MIX-003](MIX-003.md) **accepted** (PR #3); [MIX-015](MIX-015.md) **accepted** (PR #4); [MIX-012](MIX-012.md) **accepted** (PR #5, ADR-002); [MIX-004](MIX-004.md) **accepted** (PR #6, ADR-003); [MIX-005](MIX-005.md) **accepted** (PR #7, ADR-004); [MIX-006](MIX-006.md) **accepted** (PR #9); [MIX-007](MIX-007.md) **accepted** (fases 1+2, PRs #8/#10, ADR-005); [MIX-008](MIX-008.md) **accepted** (PR #11); [MIX-010](MIX-010.md) **accepted** (PR #12, [revisão](../reviews/MIX-010.md)); [MIX-009](MIX-009.md) **accepted** (PR #14, ADR-006, [revisão](../reviews/MIX-009.md)); [MIX-016](MIX-016.md) **accepted** (PR #13). **Funcionalidade core v0.1 completa (F-01..F-19 + F-22).** Restam MIX-011 (integração/a11y/security/perf), MIX-013 (bridge spike), MIX-014 (gate de aceite v0.1). Os demais permanecem drafts bloqueados até o aceite das dependências.

| ID | Tarefa | Dependências | Prontidão |
|---|---|---|---|
| [MIX-001](MIX-001.md) | Bootstrap | nenhuma | accepted / ressalvas |
| [MIX-002](MIX-002.md) | Matemática e avaliação da primitiva cube | MIX-001 | accepted / merged PR #2; verificação independente APPROVED |
| [MIX-003](MIX-003.md) | Documento, sessão e canonicalização | MIX-002 | accepted / merged PR #3; revisão APPROVED |
| [MIX-004](MIX-004.md) | Registro de comandos e contratos runtime | MIX-003 | accepted / merged PR #6; revisão APPROVED |
| [MIX-005](MIX-005.md) | Writer serializado, patches e histórico | MIX-004 | accepted / merged PR #7; revisão APPROVED em 2 rodadas |
| [MIX-006](MIX-006.md) | Comandos de objeto, seleção e preview | MIX-005 | accepted / merged PR #9; revisão APPROVED em 2 rodadas |
| [MIX-007](MIX-007.md) | Codec nativo e persistência segura | MIX-005 | accepted / merged PRs #8 (fase 1) + #10 (fase 2); revisão APPROVED |
| [MIX-008](MIX-008.md) | CLI e replay determinístico | MIX-006, MIX-007 | accepted / merged PR #11; revisão APPROVED em 2 rodadas |
| [MIX-009](MIX-009.md) | MCP stdio e autorização | MIX-008 | accepted / merged PR #14; revisão APPROVED, F-16/F-17 completo |
| [MIX-010](MIX-010.md) | Editor web mínimo e adaptador Three.js | MIX-006, MIX-007 | accepted / merged PR #12; revisão APPROVED em 2 rodadas |
| [MIX-011](MIX-011.md) | Integração, segurança, acessibilidade e performance | MIX-009, MIX-010 | accepted / merged PR #16; F-20/F-23 aceitos |
| [MIX-012](MIX-012.md) | Spike de estrutura half-edge | MIX-002 | accepted / merged PR #5; ADR-002 accepted |
| [MIX-013](MIX-013.md) | Spike de bridge local interativo | MIX-009, MIX-010 | accepted / merged PR #15; F-21 êxito parcial, ADR-007 |
| [MIX-014](MIX-014.md) | Revisão e aceite da v0.1 | MIX-011, MIX-012, MIX-013 | ready / liberado 2026-12-02 (Release Verifier xhigh, F-24) |
| [MIX-015](MIX-015.md) | Cleanup LOW findings da revisão MIX-002 | MIX-002 | accepted / merged PR #4; revisão APPROVED, zero findings |
| [MIX-016](MIX-016.md) | Cleanup teste flaky bytes ZIP (digest+manifest) | MIX-007 | accepted / merged PR #13; revisão APPROVED, zero findings |

Não executar a tabela inteira como prompt. Use um pacote por agente, após liberação. A autoridade de status do produto permanece roadmap.md; este índice representa prontidão documental nesta revisão.

## v0.2

| ID | Tarefa | Dependências | Prontidão |
|---|---|---|---|
| [MIX-017](MIX-017.md) | Viewport, primitivas, seleção, transform, clay, medidas | v0.1 | implemented (review NOT RUN) |

## v0.4

| ID | Tarefa | Dependências | Prontidão |
|---|---|---|---|
| [MIX-018](MIX-018.md) | Kernel half-edge de produção (build, navegação, validação, split, roundtrip) | v0.2, ADR-002 | implemented (review NOT RUN) |
| [MIX-019](MIX-019.md) | Document v2 com malha editável (wire, validação, avaliação, conversão) | MIX-018, ADR-009 | implemented (review NOT RUN) |
| [MIX-020](MIX-020.md) | Triangulação planar, operadores `mesh.*`, Geometry Doctor e painel UI | MIX-018, MIX-019 | implemented (review NOT RUN) |
| [MIX-021](MIX-021.md) | Modelagem avançada (`bevelEdges`, `loopCut`, `bridge`), snap/workplane e sub-seleção | MIX-018, MIX-019, MIX-020 | implemented (review NOT RUN) |

