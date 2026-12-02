# Roadmap integrado

Todos os itens estão planejados; não há runtime ainda. Entregas verticais, cada feature incluindo comandos, MCP/CLI, preview, testes e docs. P0 fundação, P1 central, P2 expansão, P3 avançado.

| Versão | Entrega | Gate demonstrável |
|---|---|---|
| v0.1 P0 | Stack, document, dispatcher, schema, history, CLI/MCP stdio, fixture, storage inicial, UI semântica | criar cubo por comando/UI, salvar/reabrir, undo/redo, validar e inspecionar via MCP; segurança local |
| v0.2 P0 | Viewport, primitives, selection, transform, clay, medidas | mesma alteração via UI/CLI/MCP, preview/cancel, keyboard |
| v0.3 P1 | Reference Studio ortho, calibration, cards, ajuda contextual | importar blueprint, calibrar, reabrir local, comandos e labels |
| v0.4 P1 | Half-edge ops, feedback, smart snap, Geometry Doctor | caixa/espada editável, extrude/inset/merge, erros localizáveis, undo |
| v0.5 P1 | Shape-first, trace, revolve/sweep, profiles | traçar espada/copo; perfil inválido reportado |
| v0.6 P1 | UV + material PBR, xAtlas, UV Health | checker e unwrap, selection sync, GLB |
| v0.7 P1 | Paint 2D/3D, layers, projection ortho | caixa de madeira texturizada, stroke undo, export |
| v0.8 P1 | Timeline, object clips, pivots, rigid animation | porta animada, GLB clip validado |
| v0.9 P2 | Rig inicial, manual/assisted, weights, pose test | personagem CharsCraft importado, rig preservado, pose e clip |
| v1.0 | Consolidar PWA/offline, tutorials, acessibilidade, performance e segurança | quatro assets (espada, caixa, prop animado, personagem), testes reais e documentação |
| v1.1 P2 | Perspective Match, vectorização, multi-view projection | fachada calibrada/projetada |
| v1.2 P2 | IK, procedural motion, onion skin/trails, reference timeline | walk cycle validado |
| v1.3 P3 | sections, thickness, companion avançado, clearance | inspeção não destrutiva |
| v1.4 P3 | CraftSuite contracts, incremental rig e bibliotecas partilhadas | importar/reexportar assets com atributos |

Bridge live é spike desde v0.1, liberar somente com segurança e compatibilidade comprovadas. Primeiro protótipo de half-edge compara alternativas. Gate de versão: catálogo atual, testes de paridade, security, migrations, visual/a11y quando aplicável, performance medida e backlog explícito. Complexidade maior: topologia, paint projection, UV, rigging; moderada: persistência, comandos, interface; menor: clay, tool cards, viewport básica. Ordem pode mudar por evidência, mas command-first nunca é adiado.
