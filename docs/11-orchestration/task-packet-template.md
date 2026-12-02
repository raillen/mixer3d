# Template — pacote de implementação

## Identidade
Task ID: MIX-NNN
Título:
Milestone:
Baseline commit:
Dependencies aceitas:
Status: ready / blocked
Responsável: implementer + especialista
Risk: low / medium / high

## Objetivo e não objetivos
Resultado verificável em uma frase.
Limites explícitos; o que não implementar, não instalar e não refatorar.

## Context pack obrigatório
- AGENTS.md
- Contratos canônicos específicos (links, seção, schema)
- Arquivos de código/teste existentes (paths reais)
- Skills selecionadas (1–3, ler SKILL.md; scripts somente auditados)
- ADRs relevantes e premissas

## Write scope
Allowed paths/modules; quais arquivos não alterar. Novos arquivos somente quando necessários. Alteração fora do escopo exige justificar/consultar orquestrador.

## Contrato
Inputs, outputs, tipos, IDs, units, ownership, preconditions, postconditions, errors, revision, undo, cancellation, permission, feedback e side effects.
Exemplo válido e inválido. Comando/query correspondente e adapters.
Se for spike, entregar comparação, evidência e recomendação; sem commit de feature final.

## Plano mínimo
1. Inspecionar e escrever fixture.
2. Implementar regra pura / handler / adapter conforme necessário.
3. Integrar por dispatcher.
4. Rodar testes e revisar diff.
5. Documentar.

## Critérios de aceite
- [ ] Invariante/cenário positivo.
- [ ] Caso negativo, sem side effects.
- [ ] Determinismo, stale, undo/cancel quando aplicável.
- [ ] Contratos/CLI/MCP, UI/a11y, segurança/performance conforme escopo.
- [ ] Lint/typecheck/build/test reais ou not run/blocked com motivo.
- [ ] Docs + catálogo + roadmap/changelog quando grande.
- [ ] Evidência de alterações e resultados.

## Handoff (preencher)
Task, base, commit/PR, arquivos, comandos, decisões, testes (comando e exit code), limitações, critérios faltantes, docs, próximos passos. Não marcar verified sem aceite do orquestrador.
