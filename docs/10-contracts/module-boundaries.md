# Arquitetura lógica, composição e dependências

## Decisão de forma
Um único projeto TypeScript com entrypoints browser e Node separados. Não monorepo, microserviço, ECS, framework DI ou POO cerimonial. Dados canônicos não dependem de Three.js, Svelte, DOM, Node ou MCP; operações puras recebem dados e retornam resultados. O host monta dependências concretas explicitamente em uma função de composição. Uso de classes de bibliotecas isolado em adapters. Criar somente módulos usados pela fatia atual.

```mermaid
flowchart TD
 B[Browser entry] --> I[Interface / Editor / Experience]
 N[Node entry] --> A[Automation CLI/MCP]
 I --> C[Application: registry dispatcher history]
 A --> C
 C --> E[Engine data and pure operations]
 C --> P[Ports: clock ID storage jobs]
 B --> R[Three renderer]
 R --> E
 R --> C
 B --> W[Browser adapters]
 N --> S[Node adapters]
 W --> P
 S --> P
```
Setas indicam dependência de código, não mutação. Renderer lê DTOs e dados de leitura; não invoca mutação arbitrária. Ports são tipos mínimos exigidos pelo consumidor, não um framework. Editor/Experience pode chamar o dispatcher e queries; não existe segunda fonte de estado. Engine não conhece os ports de plataforma.

## Matriz de imports permitidos
| Módulo | Pode importar | Proibido |
|---|---|---|
| engine | subdomínios puros, matemática compartilhada, libs puras selecionadas | application, browser, Node, Three, UI, automation |
| application | engine; contratos mínimos de I/O próprios | UI, Three, adapters concretos |
| editor | application, engine tipos/read-only | adapter concreto, mutar Document |
| experience | application, engine tipos/consultas, editor contratos | mutar estado de autoria ou criar dispatcher próprio |
| rendering | engine tipos e read models application, Three | escrever Document, regras de edição, MCP |
| infrastructure | engine/application contratos, APIs específicas do host | UI, acesso direto ao escritor de documento |
| automation | application/engine contratos, SDK MCP/Node somente no entry Node | Three/DOM, duplicar lógica, bypass de auth |
| interface | editor/experience/application, rendering, componentes Svelte | acesso direto a storage/document mutável, SDK MCP |
| composition | módulos do host | importado por módulos de domínio |
Testar grafo de imports e bundle: código Node não entra no browser; scripts de teste não entram no bundle. Evitar barrels globais e ciclos. Exceções exigem ADR. Relações internas: document conhece recursos por IDs, não renderer; geometry não conhece document; validation de documento usa validadores puros por domínio; animation avalia skeleton/geometry sem modificar o base.

Exceção registrada ([ADR-003](../11-orchestration/decisions/adr-003-runtime-json-schema-validation.md)): `src/application` importa os dados JSON canônicos de `docs/10-contracts/` como autoridade única de schema do dispatcher; nenhuma outra pasta de docs é fonte de runtime.

## Layout inicial orientativo (não criar stubs)
```text
src/
  engine/
    mathematics/
    document/
    geometry/
    validation/
  application/
    commands/
    queries/
    transactions/
    history/
    events/
  editor/
  experience/
  rendering/
  infrastructure/
    storage/
    workers/
  interface/
  automation/
    cli/
    mcp/
  entries/
    browser.ts
    node.ts
tests/
  unit/
  contracts/
  fixtures/
  integration/
  e2e/
```
v0.1 implementa apenas primitive recipe cube, transform, query e storage mínimo; topologia half-edge é spike, não decisão de layout de arrays. Geometry editable e demais subdomínios entram nas versões previstas. Nome de arquivos pelo caso de uso (create-primitive.ts, validate-document.ts), sem abreviações inventadas. Separar dados persistentes, função pura e handler por necessidade; não criar 5 arquivos por função.

## Portas iniciais
```ts
type Identifier = string;
interface RuntimeDependencies {
    createIdentifier: () => Identifier;
    currentTimestamp: () => number;
    storage: ProjectStorage;
}
interface ProjectStorage {
    read: (resourceIdentifier: string) => Promise<Uint8Array>;
    write: (resourceIdentifier: string, content: Uint8Array) => Promise<void>;
}
```
Resource identifier é uma capacidade opaca autorizada pelo host, não path fornecido diretamente pelo LLM. Read/write errors viram diagnósticos; atomic replace é contrato do adapter para arquivo existente (onde não suportado, criar novo e informar). A interface proposta de write deve ser refinada para resultados de save, confirmação e recovery descritos em storage-and-security.md; não confundir exemplo mínimo com garantia de atomicidade em qualquer plataforma. Clock e IDs injetáveis permitem fixtures determinísticas. Não usar relógio para revisão de concorrência.

## Lifecycle
Host inicia registry e sessão; abre/cria documento explicitamente. Uma sessão ativa possui um document writer serializado. Node headless pode manter sessão no processo para replay; CLI invocação isolada não preserva histórico entre processos sem projeto/checkpoint explícito. Browser renderer criado após canvas e descartado ao fechar host; switching workspace não recria todo document. UI subscribe aos ChangeSets tipados; remove subscriptions no destroy. Jobs têm request/revision/cancel. Ao fechar documento, cancelar previews e jobs, exigir decisão sobre dirty, liberar caches e handles.
