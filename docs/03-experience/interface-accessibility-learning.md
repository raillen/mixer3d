# Interface, acessibilidade e aprendizagem

## Gramática espacial estável
Header global (arquivo, undo, workspaces, preferências); Tool Rail (ferramentas persistentes); Work Surface (3D, 2D, UV, split); Structure (o que existe); Properties (contexto); Context Bar (confirm/cancel, valor, gesture); Drawer (assets, referências, timeline). Ações pontuais em menus/palette/contexto, não duplicar permanentemente. Painéis recolhíveis, redimensionáveis, maximização, persistência por workspace. Modelagem Draw/Poly; Texturização Paint/UV (UV split ~55/45 em desktop largo, responsivo); Animação Motion/Pose/Rig, timeline inferior. Tela inicial com projetos recentes, recuperar, modelos/exercícios e novo projeto, sem conta.

## Design system
Neutro, claro padrão, escuro e alto contraste, tipografia sem serifa, Lucide, tokens e densidade configurável. Acento opcional, conteúdo recebe atenção. Fonte funcional inicial 13–14 CSS px a validar (não microtexto). Estados default, hover, pressed, focus, selected, active, armed, live, disabled, warning/error/success; cor + forma/traço/rótulo. Hover não é seleção. Contorno/halo sobre fundos variados; foco independente. Tooltips ricos: nome, atalho, descrição, gesto, pré-condição e link de ajuda. Ação indisponível explica motivo e correção; críticas não apenas em tooltip. Status contínuo, mensagens inline, toast para eventos transitórios, Problems persistente, diálogo somente quando necessário. Overlay stack: modal prende foco, Escape fecha topo, restaura invocador, popover não modal não bloqueia Tab; click-away nunca confirma destruição.

NumericField: click edição, scrub horizontal opcional, Shift fine, entrada relativa/expressões via parser seguro (não eval), Enter commit Esc cancel. Scroll não altera valores sem foco/gesto explícito. Slider e campo compartilham valor; uma interação = uma entrada Undo. Listas longas virtualizadas sem perder semântica/foco. Wheel sobre painel rola, viewport zoom, timeline navega segundo keymap.

## Acessibilidade
WCAG 2.2 AA como meta aplicável, não conformidade certificada. HTML nativo, labels, roles, focus visible, contraste textual/controles, alvo mínimo 24 CSS px com exceções normativas e preferir 44 quando possível; zoom 100–200%/reflow nos painéis, atalhos configuráveis, nomes permanentes, paletas alternativas, tamanho de gizmos/handles e hit area independente, reduced motion, modo foco, input IME, pen pressure opcional. Nenhuma operação essencial depende só de drag: click-move-click, campos, setas, palette, reordenação por botões. Pintura livre pode exigir trajetória; oferecer pontos/linhas/fill e alternativas quando aplicável, sem alegar equivalência universal.

Navegação regional F6/Shift+F6 ou atalho alternativo devido ao browser: Header → Tools → Surface → Structure → Properties → Drawer → Context. Tab padrão sem armadilha, modal focus trap somente quando modal. Não capturar atalhos enquanto escrevendo em campos; permitir remapeamento.

Canvas não tem semântica suficiente. Modelo paralelo AccessibleViewportState (seleção, entidade, ferramenta, eixo/frame, medida, unidade/qualidade, ação disponível, erros). DOM lists/tree, campos e queries para selecionar/editar sem picking; aria-live limitado por gesto e eventos significativos; assertive só crítico; consultar valores on demand. Testar NVDA/Firefox/Chromium e Orca/Linux quando possível. Não prometer modelagem totalmente não visual sem testes.

## Learning Engine (extensão proposta)
Tool card por descriptor: nome PT/EN, sinônimos, antes/depois, breve descrição, pré-condição, passo a passo, atalho, dicas, erro comum, alternativa acessível. Ajuda contextual não altera ferramenta nem documento. Busca por intenção offline (Fuse.js/MiniSearch + sinônimos e ranking contextual): “fazer buraco” → boolean/inset conforme contexto; “arredondar quina” → bevel; “juntar pontos” → merge; “fazer andar” → motion. Sem LLM obrigatório. Glossário, exemplos, demos estáticas/animadas opt-in, tooltip expansível. Tutorials com fixtures e predicates sobre eventos do dispatcher, não checklist manual; modo exercício isolado, reset, skip, replay, retomar. Exercícios caixa de madeira, espada trace, copo revolve, casa Push/Pull, fachada foto, árvore, porta animada, personagem e quadrúpede. Recursos próprios/licenciados offline. Medir conclusão, retries, tempo, compreensão e carga cognitiva com iniciantes; não presumir benefício universal.

## Implementação v0.1 — shell web mínimo (MIX-010)

Status: **implementado** na branch `task/mix-010-browser-editor` (baseline `4f32dcb`); gates executados abaixo. `verified` depende de aceite do orquestrador. Esta seção descreve o runtime real; as seções acima continuam sendo o contrato/proposta das versões futuras.

### Módulos e fluxo de dados
- `src/entries/browser.ts` — composition root: `createFoundationStorageRegistry(storage, hash)` + `createCommandDispatcher` com o cliente local `browser-owner` (capabilities de owner; grants de arquivo mediados por picker com gesto do usuário, nunca do payload). O MESMO hash alimenta registry e dispatcher (dirty content-based, P2-F01). Confirmações síncronas do host (`confirmDirtyReplacement`, `confirmHistoryOverflow`) via `window.confirm` nativo — cancelamento e restauração de foco garantidos pelo browser.
- `src/interface/editor-controller.ts` — TODA ação semântica (criar/abrir/salvar, cubo, seleção, transform, undo/redo) passa pelo mesmo dispatcher do CLI/MCP via `dispatch`/`dispatchAsync`, com envelope `schemaVersion 1`, `requestIdentifier` único e `documentIdentifier`/`expectedRevision` capturados do read model. Leituras via queries registradas (`project.getSummary`, `object.list`, `object.inspect`, `selection.get`, `history.get`); o controller nunca lê o writer diretamente nem muta Document. Estado de UI é projeção descartável com `subscribe`; availability por ação com motivo explícito.
- `src/interface/editor-read-model.ts` — parsing tipado defensivo dos outputs `JsonObject` das queries.
- Componentes Svelte 5: `application-shell.svelte` (header, viewport, layout, atalhos), `outliner-panel.svelte`, `transform-panel.svelte`, `diagnostics-panel.svelte` (status `aria-live` + Problems + discovery real via `registry.listAvailable()`), `project-dialog.svelte` (`<dialog>` nativo).
- `src/rendering/`: `render-scene-model.ts` (DTO de leitura), `scene-sync.ts` (cache Document→Three), `render-scheduler.ts` (render-on-demand), `viewport-renderer.ts` (WebGL 2, resize, context loss, disposal). O bootstrap `compatibility-scene.ts` foi substituído/removido.
- `src/infrastructure/storage/browser-project-storage.ts` + `browser-sha256.ts` — adapters browser (abaixo).

### Renderer derivado (nunca fonte autoral)
- Geometria vem de `evaluateCube` (núcleo): triângulos de `triangleIndices` expandidos non-indexed com normais planas de `faces`; `BoxGeometry` NÃO é usado como fonte. Posições/normais/transform correspondem ao core (testes unitários comparando vértices world via `transformPoint`).
- Cache de cena por `documentIdentifier+revision` (open pode carregar revision igual com conteúdo diferente); geometrias por receita com refcount; seleção troca APENAS material; mudança de transform atualiza in place. Recursos GPU descartáveis: `dispose()` real em geometrias/materiais/renderer, verificado por eventos `dispose` nos testes; sem recriação por mudança irrelevante.
- Render-on-demand: um único RAF por rajada de requests; nenhum RAF contínuo idle (teste unitário do scheduler + medição e2e do contador de RAF em idle). `preserveDrawingBuffer` habilita readback/screenshot real (custo assumido, documentado no código).
- Viewport estática com auto-fit derivado dos bounds; SEM navegação por ponteiro/picking/gizmos (fora de escopo). Context loss mantém o Document intacto e rebuilda no restore.

### Storage browser e hash
- File System Access API quando suportada: picker de save/open, write via `createWritable`+`close` → durabilidade `persistent` (confirmada; sem promessa universal de fsync/atomicidade — o close é gerenciado pelo browser).
- Fallback EXPLÍCITO: save via download → `downloadInitiated` ≠ confirmed (não registra checkpoint, não limpa dirty; a UI diz “gravação NÃO confirmada”); open via `<input type="file">`. Cancelamento de picker não despacha comando.
- `resourceIdentifier` opaco (UUID) concedido pelo host; caps de `ARCHIVE_MAX_BYTES` antes/depois da leitura; erros sem paths sensíveis; nome de download sanitizado.
- **Hash (decisão D-M10-1 do orquestrador):** `Sha256Port` permanece SÍNCRONA (codec + `contentDirty` do dispatcher). WebCrypto é async-only e incompatível; a porta compartilhada NÃO foi alterada. Adapter `browser-sha256.ts` usa `js-sha256@1.1.0` (MIT, zero transitivos, pin exato) via subpath ESM puro — a condição `node` do entry principal trocaria por `node:crypto`, então o subpath garante o MESMO código em Node e browser. Testes diferenciais vs `node:crypto` (vetores FIPS, boundaries 0/1/55/56/64/127/128, random seeded até 1 MiB, bytes canônicos de documento). Nota de desvio da expectativa “WebCrypto” do ADR-005 registrada pelo orquestrador no main.

### Acessibilidade implementada (F-19)
- HTML semântico (header/nav/main/section/figure/dialog), labels `for`/`id` em todos os inputs, erros inline com `aria-describedby`/`aria-invalid`.
- Teclado: Tab natural sem armadilhas; atalhos Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y / Ctrl+S (não capturados durante digitação em campos nem com dialog aberto); Enter aplica o transform; Escape restaura o draft do campo; dialog nativo com focus trap, Escape e restauração de foco ao invocador (verificado em e2e).
- Foco visível forte (`outline: 3px` + offset), alvos ≥ 44 CSS px, status anunciado via `role="status"`/`aria-live="polite"`, diagnósticos com severidade+código+texto (nunca só cor), seleção no outliner com marcador textual “— selecionado” + `aria-pressed`.
- Draft numérico separado do valor autoral; validação de finitude na UI e autoridade de limites/norma no dispatcher (rejeição vira diagnóstico visível, sem duplicar regra de negócio).
- Zoom/reflow: layout em coluna única ≤ 64rem, unidades rem, sem overflow horizontal a 480px (verificado); `prefers-reduced-motion` respeitado (reset global; nenhuma animação essencial existe).
- Viewport exposta como `role="img"` com descrição derivada (contagem, seleção, bounds do núcleo); operação completa sem picking via outliner+campos.
- **axe-core** (MPL-2.0, dev-only, exceção D-M10-2; nunca no bundle): 0 violações (quaisquer severidades) em 4 estados reais — inicial, dialog aberto, editor com cubo selecionado, editor com diagnósticos. Evidência: `tests/accessibility/artifacts/axe-*.json`. Assertivas manuais complementares em `tests/e2e/editor.spec.ts`.

### Limitações honestas
- Viewport estática: sem orbit/pan/zoom de câmera, picking, gizmos ou snap. Rotação exposta como quaternion [x,y,z,w] (sem conversão Euler).
- Outliner limitado a 500 objetos (página máxima do schema) com diagnóstico de truncamento; sem paginação de UI.
- Save FSA não exercitado em browser real com UI de picker (headless força o fallback); o caminho FSA é coberto por testes unitários com handles fake. Sem OPFS/autosave/recovery/multiple-tabs/PWA.
- Screen reader real (NVDA/Orca) e Lighthouse NÃO executados; conformidade WCAG não certificada.
- `index.html` (título/descrição do bootstrap) e roadmap/changelog são do lead/orquestrador, não atualizados nesta tarefa.

### Evidência (comandos reais executados na worktree)
- `npm run check` **exit 0**: typecheck (engine+svelte+node), lint 0, format, **539 testes vitest** (491 preservados byte-idênticos + 48 novos), build com guarda `mixer3d-reject-server-only-modules`.
- `npm run test:e2e` (Playwright, Chromium headless shell 159.0.8154.6 + SwiftShader): **6 passed** — cube render real com asserção de pixels, transform numérico, undo/redo por botão e teclado, idle sem RAF contínuo, save/open roundtrip via dispatcher (downloadInitiated não confirma; open restaura revision 2/conteúdo/dirty), cancelamentos + restauração de foco, teclado/foco/labels/reflow/reduced-motion, axe 0 violações.
- Screenshots REAIS: `tests/visual/artifacts/mix010-cube.png`, `mix010-cube-translated.png`, `mix010-editor-full.png`.
- Bundle vs baseline `4f32dcb` (rebuild limpo): JS **568,46→757,19 kB** (gzip **146,57→200,20 kB**), delta **+188,73 kB / +53,63 kB gzip**; CSS 1,16→4,45 kB. Storage/codec/fflate/js-sha256/controller/shell entraram no grafo browser (Three.js já estava). `dist` grep: `node:*` 0, `@modelcontextprotocol` 0, `axe-core` 0, `playwright` 0.
- `npm audit` **0 vulnerabilidades**. Licenças do delta do lockfile: js-sha256 **MIT**; @playwright/test/playwright/playwright-core **Apache-2.0**; axe-core/@axe-core/playwright **MPL-2.0** (dev-only, D-M10-2); nenhum GPL/AGPL adicionado.

## Implementação v0.2 — viewport interativo (MIX-017)

Fluxo: ponteiro/teclado → `rendering/viewport-renderer.ts` (intenções) → `interface/editor-controller.ts` → dispatcher. O renderer não escreve no Document.

| Ação | Ponteiro | Teclado (canvas focado) | Botão |
|---|---|---|---|
| Selecionar | clique; Shift/Ctrl adiciona | outliner (Enter, Shift+Enter) | item do outliner |
| Orbitar | botão do meio ou Alt+arrasto | Ctrl/Shift+setas | Frente, Direita, Topo |
| Pan | Shift+botão do meio, botão direito | setas | — |
| Zoom | roda | `+` / `-` | + e − |
| Ferramenta | — | W, G, R, S | Selecionar, Mover, Girar, Escalar |
| Vistas, projeção | — | 1, 3, 7; 5 | Frente, Direita, Topo; Perspectiva/Ortográfica |
| Enquadrar | — | F (seleção), Home (tudo) | Enquadrar |
| Transform | gizmo; Ctrl usa passos 0,1 / 15° / 0,1 | transform numérico | — |
| Cancelar preview | — | Esc | — |

Selecionado tem contorno; o ativo tem contorno branco e eixos (não depende só de cor), e o outliner diz "selecionado, ativo". Sem WebGL 2, criação, seleção e transform continuam pelos painéis. A frase "Viewport estática" da v0.1 acima deixa de valer.

Limites: gizmo e picking não têm equivalente próprio no leitor de tela além dos painéis; NVDA/Orca e toque not run.

