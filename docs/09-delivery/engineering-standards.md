# Padrões de engenharia — Clean code e data-oriented design

Contrato complementar ao [AGENTS.md](../../AGENTS.md). Regras normativas; exemplos abaixo são conceituais, não código existente.

## Preferência arquitetural
O caminho simples é dados → funções → resultado. Modelar dados necessários antes de escolher estruturas, verificar padrões de leitura/escrita, invariantes, ownership, representação serializável e custo. Separar operações de domínio de UI, browser, Three.js, armazenamento, CLI e MCP. Usar um dispatcher, não inventar um framework de eventos ou camada de CRUD genérica. Composição > herança; não forçar classes para tipar records. Evitar DDD cerimonial, Clean Architecture de oito camadas, repository pattern para dados em memória, ECS precoce, decorators mágicos, factories para funções puras, classes utilitárias estáticas e interfaces sem necessidade de contrato.

```ts
// Preferido: contrato explícito, função de domínio independente.
interface VertexPosition {
    readonly horizontal: number;
    readonly vertical: number;
    readonly depth: number;
}

function translateVertex(
    position: VertexPosition,
    displacement: VertexPosition
): VertexPosition {
    return {
        horizontal: position.horizontal + displacement.horizontal,
        vertical: position.vertical + displacement.vertical,
        depth: position.depth + displacement.depth
    };
}
```
Em geometria de verdade, x/y/z são convenções matemáticas válidas; não substituir convenções consolidadas por nomes enganosos. Para grandes malhas, evitar criar objeto por vértice por frame; use buffers densos e loops medidos. Exemplo de fronteira: DocumentSnapshot → geometry operation → MeshPatch + diagnostics → dispatcher commit; Three.js recebe buffers derivados. Classes de WebGL/SDK podem ser usadas por composição; nunca propagar classes de biblioteca para o estado autoral.

## Layout e responsabilidades
- engine: tipos canônicos, matemática, geometria, materiais, texturas, UV, skeleton, animation, validation.
- application: registry, commands, queries, transactions, history, jobs e coordenação de efeitos.
- editor: ferramentas, seleção e sessões.
- experience: referências, feedback, spatial, diagnostics, learning, accessibility.
- rendering: adapters Three, viewport, shaders e overlays.
- infrastructure: storage, workers, import/export e adapters de plataforma.
- interface: Svelte, componentes, workspaces e stores derivados.
- automation: MCP, CLI e bridge; não duplicam lógica.
- tests: fixtures, contracts, unit, integration, e2e, visual, accessibility, performance.
Não criar diretórios vazios. Dentro do domínio, preferir arquivos nomeados pela função real (extrude-faces.ts, validate-mesh.ts, mesh-storage.ts), não index.ts genérico carregado de lógica. Evitar pastas por tipo técnico global (todos os models/services/controllers separados) quando ocultam a feature. Dependências apontam para contratos estáveis; evitar ciclos e importação de infra no domínio. Não extrair pacote sem consumidores reais ou boundary justificada.

## Checklist de revisão de código
Naming em inglês: nomes de arquivos kebab-case, funções/variáveis camelCase, tipos PascalCase, constantes conforme convenção definida; acrônimos técnicos consolidados são permitidos (UV, GPU, ID, MCP, API), abreviações arbitrárias proibidas. Nomes booleanos is/has/can/should; ações verbo + alvo, queries get/list/inspect/validate sem efeito. Evitar getData, doStuff, process, manager, helper sem contexto. Nomes de handler refletem comando; não alterar API externa apenas por estilo.
Funções com uma responsabilidade, entradas explícitas, retornos tipados, guard clauses, evitar aninhamento >3 níveis, >4 argumentos preferir objeto nomeado se melhorar clareza. Gatilhos de revisão, não metas mecânicas: >40 linhas de função, >300 de arquivo, complexidade ciclomática >10. Justificar exceções naturais (tabela, shader, algoritmo compacto) e dividir por coesão; não criar wrappers inúteis. Usar regras ESLint/Prettier/TypeScript existentes quando implantadas, sem desabilitar globalmente. Strict/noImplicitAny/noUncheckedIndexedAccess quando compatível; validate unknown, discriminated unions, exhaustive checks, evitar non-null assertions e type assertions injustificados. Unidades, coordenadas, winding, precisão, normalização e tolerâncias explícitas. Constantes nomeadas e configuráveis onde significativo. Erros tipados com contexto, sem catch vazio, fallback ou default silencioso.
Comentários mínimos, apenas invariantes, escolhas, fórmulas e limites; TODO deve ter referência/critério de remoção, não deixar funcionalidade falsa ou stub sem status. Não introduzir dead code, duplicação de fonte autoral, dependências não utilizadas, mocks que ocultam falhas ou testes frágeis dependentes de ordem.

## Performance e ownership
Preferir estruturas simples para dados frios, SoA/TypedArrays em hot path após perfil, não abstrações polimórficas por elemento. Não copiar grandes buffers a cada render; snapshot/patch explícito, pool somente quando medido; worker recebe cópia/snapshot transferível, nunca detach do documento ativo. Lifecycle de recursos GPU/CPU explícito. Evitar closure/alocação em loops críticos quando perf indicar. Determinismo por fixture seeded; tempo, random e I/O injetados como entradas quando necessários. Testar finite values, topologia, roundtrip, stale result e cancel. Não sacrificar legibilidade sem benchmark.

## Registro documental por implementação
Cada alteração atualiza o capítulo canônico correspondente: objetivo, fluxo, dados e ownership, comandos/schema e exemplo, invariantes, erros, acessibilidade/feedback, custo/limitações, testes e status. Pequenas correções podem atualizar seção existente; não criar arquivo por commit. Mudança de arquitetura ou dependência crítica exige ADR (data, contexto, alternativas, decisão, consequências, evidência, status). Mudança de comportamento exige exemplo reproduzível. Documentação de código e documentação de uso não substituem uma à outra. Para grande implementação atualizar roadmap.md e changelog.md, preservando histórico.
