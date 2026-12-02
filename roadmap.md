# Roadmap — autoridade de planejamento e status

Baseline de 2026-12-02: documentação inicial e governança de engenharia publicadas; runtime ainda não iniciado. Todos os itens de versão abaixo estão planned. Atualizar após cada grande implementação, com evidência e dependências. Entregas verticais, cada feature incluindo comandos, MCP/CLI, preview, testes e docs. P0 fundação, P1 central, P2 expansão, P3 avançado.

| Versão | Entrega | Gate demonstrável | Status |
|---|---|---|---|
| v0.1 P0 | Stack, document, dispatcher, schema, history, CLI/MCP stdio, fixture, storage inicial, UI semântica | criar cubo por comando/UI, salvar/reabrir, undo/redo, validar e inspecionar via MCP; segurança local | planned |
| v0.2 P0 | Viewport, primitives, selection, transform, clay, medidas | mesma alteração via UI/CLI/MCP, preview/cancel, keyboard | planned |
| v0.3 P1 | Reference Studio ortho, calibration, cards, ajuda contextual | importar blueprint, calibrar, reabrir local, comandos e labels | planned |
| v0.4 P1 | Half-edge ops, feedback, smart snap, Geometry Doctor | caixa/espada editável, extrude/inset/merge, erros localizáveis, undo | planned |
| v0.5 P1 | Shape-first, trace, revolve/sweep, profiles | traçar espada/copo; perfil inválido reportado | planned |
| v0.6 P1 | UV + material PBR, xAtlas, UV Health | checker e unwrap, selection sync, GLB | planned |
| v0.7 P1 | Paint 2D/3D, layers, projection ortho | caixa de madeira texturizada, stroke undo, export | planned |
| v0.8 P1 | Timeline, object clips, pivots, rigid animation | porta animada, GLB clip validado | planned |
| v0.9 P2 | Rig inicial, manual/assisted, weights, pose test | personagem CharsCraft importado, rig preservado, pose e clip | planned |
| v1.0 | Consolidar PWA/offline, tutorials, acessibilidade, performance e segurança | quatro assets (espada, caixa, prop animado, personagem), testes reais e documentação | planned |
| v1.1 P2 | Perspective Match, vectorização, multi-view projection | fachada calibrada/projetada | planned |
| v1.2 P2 | IK, procedural motion, onion skin/trails, reference timeline | walk cycle validado | planned |
| v1.3 P3 | sections, thickness, companion avançado, clearance | inspeção não destrutiva | planned |
| v1.4 P3 | CraftSuite contracts, incremental rig e bibliotecas partilhadas | importar/reexportar assets com atributos | planned |

Bridge live é spike desde v0.1, liberar somente com segurança e compatibilidade comprovadas. Primeiro protótipo de half-edge compara alternativas. Gate de versão: catálogo atual, testes de paridade, security, migrations, visual/a11y quando aplicável, performance medida e backlog explícito. Complexidade maior: topologia, paint projection, UV, rigging; moderada: persistência, comandos, interface; menor: clay, tool cards, viewport básica. Ordem pode mudar por evidência, mas command-first nunca é adiado.

## Próxima fatia v0.1
- [ ] Spike stack/licenças e topologia; regras de lint/format/typecheck; estrutura mínima.
- [ ] Modelo Document e Session, identificadores e revisões; funções de domínio orientadas a dados.
- [ ] Registry, dispatcher, schema, histórico e erros; comandos/queries primitivos.
- [ ] CLI e MCP stdio; fixtures headless, paridade, autorização e replay.
- [ ] Persistência mínima e reabertura; preview/cancel, primeiro cubo testável.
- [ ] UI mínima acessível e smoke; benchmark inicial e evidência.
- [ ] Atualizar docs, catálogo, roadmap e changelog antes do aceite.

## Estados e atualização
planned = especificado; in-progress = trabalho iniciado; blocked = impedimento explícito; implemented = código entregue, gates pendentes; verified = critérios executados e aceitos. Cada mudança grande registra data, versão/feature, estado, evidência (commit/teste), pendências e próximo passo. Não criar roadmap paralelo. Sem release tag antes de aceite.

## Marco documental concluído — 2026-12-02
- Governança de engenharia e DOD: AGENTS.md, agent.md, padrões de código e política documental publicados.
- Workforce: 20 agentes, 60 skills (6 completos), proveniência MIT, catálogo e guia de uso. Importação documental; execução e adaptação de scripts ainda not run.
- Próxima etapa permanece v0.1; nenhuma feature de runtime marcada como implementada ou verificada.

## Contratos e orquestração — 2026-12-02
- Contratos de fronteiras, dados, dispatcher, persistência, automação, experiência e domínios futuros em [docs/10-contracts](docs/10-contracts/README.md).
- Schema v0.1 com 18 ações propostas e envelopes JSON; ainda sem runtime.
- DAG de 14 tarefas, 24 gates e primeiro pacote MIX-001 em [docs/11-orchestration](docs/11-orchestration/README.md). Próxima tarefa: MIX-001, spike e scaffold. Sem aceite de execução.
- [Lacunas documentais](docs/11-orchestration/documentation-backlog.md) a resolver antes de delegar cada etapa. Stack/versões e half-edge dependem de spike; licença própria pendente.

## Prontidão documental da fundação — 2026-12-02
- Publicados schema de DocumentData v1, semântica de lifecycle e 3 golden fixtures (cubo, 11 casos de documento, replay de 23 passos).
- 14 pacotes de implementação publicados em [tasks](docs/11-orchestration/tasks/README.md). Apenas MIX-001 ready; os outros 13 são drafts bloqueados até revisão e aceite das dependências. Nenhum status de runtime mudou.
- Próximo passo operacional: usuário delega MIX-001; orquestrador revisa commit/PR e evidências antes de liberar MIX-002. Licença própria e versões/compatibilidade reais permanecem pendentes.
