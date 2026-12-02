# Mixer3D — instruções obrigatórias aos agentes

## Autoridade e escopo
- Leia docs/README.md e docs/00-product/constitution.md antes de qualquer mudança.
- Consulte a documentação do domínio, o catálogo de comandos, os critérios de aceitação e o roadmap.
- O projeto começa em fase documental; exemplos de API são especificações, não código disponível.
- Não copiar código do Petunia3D (GPL) ou de terceiros sem decisão explícita de licença e proveniência.
- Não inventar resultados, testes, screenshots, benchmarks ou funcionalidades.
- Não ampliar escopo para CAD, DCC generalista, cloud ou colaboração sem decisão registrada.

## Engenharia
- TypeScript strict, Svelte/Vite, Three.js/WebGL 2; fixar versões após prova de compatibilidade.
- Nomes descritivos e completos; sem abreviações próprias (exceto termos convencionais como UV, GPU, ID, MCP).
- Funções e métodos pequenos, uma responsabilidade; extrair por coesão, não por tamanho arbitrário.
- Comentários apenas para motivos, invariantes, decisões difíceis e limitações; não narrar código óbvio.
- Separar dados e comportamento quando apropriado; preferir funções puras no domínio.
- Evitar arquivos monolíticos, duplicação, abstrações especulativas, any indiscriminado e dependências sem justificativa.
- UI não modifica documento; renderer não é autoridade; workers não fazem commit.
- Uma fonte de verdade por domínio; IDs estáveis; recursos derivados invalidáveis; testes headless obrigatórios.

## Command-first — bloqueador de aceitação
- Toda funcionalidade acionável semanticamente deve possuir comando ou consulta registrada, com schema de entrada/saída, descrição, exemplos, autorização, pré-condições e diagnóstico.
- Botão, menu, atalho, gesto, CLI e MCP devem convergir no mesmo dispatcher. Não duplicar lógica.
- Eventos físicos frequentes (pointermove, render ticks) não são comandos persistentes: alimentam sessões de preview. Ações semânticas de navegação, seleção e configuração também são invocáveis, mas não poluem Undo autoral.
- Comandos de documento são transacionais, com validação, revisão, rollback, Undo/Redo; uma interação = uma entrada.
- Consultas são sem efeitos colaterais; comandos e consultas são descobertos pelo registro.
- Expor cada comando elegível via MCP ou dispatcher genérico, com schema descobrível e testes de paridade. Operações privilegiadas exigem consentimento; não expor shell/eval ou filesystem irrestrito.
- Acrescentar fixture reproduzível, teste de erro, cancelamento, revisão obsoleta e Undo quando aplicável.
- Cada nova feature tem teste por comando sem depender de cliques; testar UI e gestos separadamente, e MCP end-to-end.

## Experiência
- Reference-first, shape-first, feedback-first e progressive disclosure.
- Toda operação fornece prévia quando aplicável, estado, medidas, mensagens acionáveis e confirmação/cancelamento.
- Ferramentas explicam finalidade, seleção exigida, atalho e alternativas.
- Não corrigir ou mudar câmera, seleção, UV ou rig silenciosamente.
- Estados não dependem só de cor. Teclado, clique-mover-clique, foco, escalas, alto contraste e reduced motion fazem parte da entrega.
- Não remover acessibilidade para otimizar FPS; reduzir efeitos opcionais primeiro.

## Fluxo por tarefa
1. Identificar requisito e lacuna; ler docs e código relevante; declarar escopo.
2. Definir contrato do comando/consulta, testes e invariantes antes de implementar.
3. Implementar a menor fatia vertical funcional; ligar UI e MCP ao mesmo contrato.
4. Rodar typecheck, lint, unitários, integração, testes de paridade e build conforme disponíveis.
5. Para UI, validar foco/teclado e captura visual; para GPU, testar hardware real quando possível.
6. Registrar comandos executados, resultados pass/fail/not run/blocked, limitações e próximos passos.
7. Atualizar documentação, catálogo, roadmap e changelog no mesmo trabalho.
8. Revisar diff, recursos GPU, segurança de arquivos, determinismo e mudanças desnecessárias.

## Handoff
Relate intenção, arquivos, comandos novos/alterados, evidência de testes, riscos, decisões e pendências. Não declarar concluída uma feature sem seus gates. Não confundir teste MCP headless com teste visual ou acessibilidade real.

Fontes: docs/09-delivery/quality-and-agents.md e docs/02-automation/.
