# Pesquisa de origem e reaproveitamento

## Petunia3D
A inspeção da árvore de WASDst/petunia3d identificou 18 crates no workspace e 3.439 entradas na árvore no momento da análise, incluindo docs e assets. README histórico descrevia Slint, mas Cargo, AGENTS e src/main.rs indicavam Qt Widgets/CXX-Qt + OpenGL 3.3. Capítulos de UX mais antigos têm referências a Slint: aproveitar contratos, não toolkit. Não houve execução do nativo.

| Original | Mixer3D |
|---|---|
| core, mesh, commands, project | domínio TypeScript, half-edge, dispatcher, documento |
| application, editor | serviços, sessão, queries, tool controller |
| render | adaptador Three.js |
| module-model/paint/uv/assets | módulos próprios por domínio |
| config | preferências, temas, atalhos |
| ui-cxxqt | Svelte |
| mcp/cli | adaptadores locais de primeira classe |
| plugins Lua, ffi, xtask | adiar plugins/FFI; scripts e CI |
Arquivos inspecionados: crates/mesh/src/half_edge.rs (twins, loops, manifold), crates/core/src/command.rs (contrato, revisão, erros), tool_session.rs (drag protegido, latched e entrada numérica), crates/project/src/rig.rs, animation.rs, format.rs (ZIP versionado). Documentação normativa: ver referências.

## CraftSuite
| Projeto | Three.js declarado na inspeção | Reaproveitamento candidato |
|---|---|---|
| PolyCraft | 0.128.0 | formas paramétricas, perfis, composição modular, materiais |
| Flora Gen | 0.128.0 | texturas PBR, ruído, transparências, LOD |
| PropCraft | ^0.170.0 | comandos, parâmetros, geração modular e bridge |
| CharsCraft | ^0.187.0 | rigging, skinning, animação, tecido, decals, shaders |
Versões e APIs não uniformes. Adaptar color space, shaders, exportadores e testes; não importar cegamente. Auditar licença/proveniência por módulo. Contrato comum GLB + receita JSON + recursos; GLB não preserva necessariamente quads/receitas/shaders. Corrigir problemas de clipping e pesos por diagnóstico, não prometer que rigging existente está pronto.

## Referências ergonômicas
Blockbench: editor web low-poly e workflow de textura/animação; Wings 3D: edição poligonal contextual; SketchUp: Push/Pull e inferências; Blender: BMesh, timeline e UV; ArmorPaint: pintura projetada e camadas; PureRef: referência livre; fSpy: calibração fotográfica. Three.js Editor: comandos e viewport. Estudar comportamento e artigos, não copiar UI/código sem licença.

## Síntese das lacunas
Nativo já especifica gramática regional, reference sets, trace/projection, seleção contextual, spatial perception, preview transacional, UV Health, rig assistido, caches e gates. Mixer3D amplia aprendizagem offline, busca por intenção, vetorização assistida, Geometry Doctor, diagnóstico de animação, paridade headless/MCP e persistência web. Não confundir propostas documentais com implementações verificadas.
