# Visão e constituição do Mixer3D

## Produto
Editor 3D leve para criação de assets game-ready, diretamente no navegador, com modelagem manual e procedural, texturização e animação. Usuários novatos devem conseguir criar antes de conhecer topologia, UV ou rigging. Especialistas preservam precisão, atalhos e controle. Não é uma portabilidade literal do Petunia3D nem um clone do Blender.

Pilares: reference-first (imagens são parte da autoria); shape-first (formas e perfis antes de topologia); feedback-first (consequências visíveis); learn-by-doing (ensinar no contexto); accessibility-first; game-ready; local-first; command-first/MCP-ready.

## Regras inegociáveis
1. Toda ação semântica é invocável e testável por comando ou consulta; UI, MCP, CLI e testes usam o mesmo motor.
2. Nenhuma mutação sem intenção explícita, validação, transação e histórico quando autoral.
3. Toda operação relevante explica alvo, resultado, limite, erro, próxima ação e alternativa.
4. Previews não alteram o documento; cancelar restaura exatamente a origem.
5. Nada essencial depende apenas de cor, movimento, ponteiro ou memória de atalhos.
6. Complexidade progressiva, não capacidade amputada; assistência não muda câmera, ferramenta ou geometria sem consentimento.
7. Referências, materiais, rig e animações são recursos duráveis; renderer e caches são derivados.
8. Criação, processamento e persistência locais; nenhuma conta, IA remota ou servidor obrigatório.
9. Performance preserva integridade, acessibilidade e legibilidade.
10. Decisão, implementação, teste e aceite são estados distintos; evidência obrigatória.

## Escopo
Três workspaces: Modelagem (Draw/Poly), Texturização (Paint/UV em superfícies de primeira classe), Animação (Motion/Pose/Rig). Referências, aprendizagem, inspeção, exportação e comandos atravessam todos. Destino principal GLB; PWA offline. Estilos PBR, PS1, N64, toon, hand-painted; clay é modo de inspeção, não material exportado.

Fora da primeira versão: CAD industrial, sculpt massivo, simulação de fluidos/tecidos, render cinematográfico, path tracing, editor de níveis, multiplayer, conta/marketplace, scripting arbitrário, editor universal de nós. MCP local é obrigatório como arquitetura desde v0.1, não serviço cloud.

## Decisões
Aceitas pelo pedido: nome Mixer3D, escopo modelagem/texturização/animação web, conteúdo local, assistência visual e MCP/command-first. Propostas a validar: Svelte, versões de bibliotecas, extensão .mixer3d, metas de desempenho, licença e ordem das expansões. Não congelar detalhes sem protótipo.
