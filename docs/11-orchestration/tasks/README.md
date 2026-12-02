# Pacotes de trabalho v0.1

[MIX-001](MIX-001.md) e [MIX-002](MIX-002.md) foram implementados e aguardam revisão do orquestrador. **Desvio registrado:** MIX-002 foi liberado por autorização direta do proprietário em 2026-12-02, antes do aceite formal de MIX-001; ambos precisam de revisão e o aceite não está implícito. Os demais são drafts com escopo e gates antecipados, não execução autorizada.

| ID | Tarefa | Dependências | Prontidão |
|---|---|---|---|
| [MIX-001](MIX-001.md) | Bootstrap | nenhuma | implemented / aguardando revisão |
| [MIX-002](MIX-002.md) | Matemática e avaliação da primitiva cube | MIX-001 | implemented / aguardando revisão |
| [MIX-003](MIX-003.md) | Documento, sessão e canonicalização | MIX-002 | draft / blocked |
| [MIX-004](MIX-004.md) | Registro de comandos e contratos runtime | MIX-003 | draft / blocked |
| [MIX-005](MIX-005.md) | Writer serializado, patches e histórico | MIX-004 | draft / blocked |
| [MIX-006](MIX-006.md) | Comandos de objeto, seleção e preview | MIX-005 | draft / blocked |
| [MIX-007](MIX-007.md) | Codec nativo e persistência segura | MIX-005 | draft / blocked |
| [MIX-008](MIX-008.md) | CLI e replay determinístico | MIX-006, MIX-007 | draft / blocked |
| [MIX-009](MIX-009.md) | MCP stdio e autorização | MIX-008 | draft / blocked |
| [MIX-010](MIX-010.md) | Editor web mínimo e adaptador Three.js | MIX-006, MIX-007 | draft / blocked |
| [MIX-011](MIX-011.md) | Integração, segurança, acessibilidade e performance | MIX-009, MIX-010 | draft / blocked |
| [MIX-012](MIX-012.md) | Spike de estrutura half-edge | MIX-002 | draft / blocked |
| [MIX-013](MIX-013.md) | Spike de bridge local interativo | MIX-009, MIX-010 | draft / blocked |
| [MIX-014](MIX-014.md) | Revisão e aceite da v0.1 | MIX-011, MIX-012, MIX-013 | draft / blocked |

Não executar a tabela inteira como prompt. Use um pacote por agente, após liberação. A autoridade de status do produto permanece roadmap.md; este índice representa prontidão documental nesta revisão.
