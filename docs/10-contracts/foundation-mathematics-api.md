# MIX-002 — contrato concreto da API matemática e de avaliação

Status: implementado e aceito em MIX-002 (2026-12-02, F-03, revisão independente APPROVED). Complementa document-and-mathematics.md e fixtures/cube-mathematics.json. Não alterar o formato de autoria nem criar um kernel half-edge neste pacote.

## Fronteiras e arquivos
- src/engine/mathematics: tipos, validação, rotação quaternion e TRS, bounds. Nomes de arquivos coesos e imports explícitos.
- src/engine/geometry: CubeRecipe, dados de geometria avaliada e evaluateCube. O resultado não é malha editável nem recurso persistente. IDs autorais pertencem ao Document/host posterior.
- tests/unit: testes puros e consumo do golden fixture. Não modificar o smoke Three.js existente; este é separado.
- Não importar Three, Svelte, DOM, Node, application ou bibliotecas novas em engine. Sem classes próprias. Usar number double para cálculos e arrays readonly simples nesta fatia; não criar ECS nem buffers prematuramente.

## Contrato TypeScript
Os nomes de arquivos podem variar por coesão, mas estes símbolos e formatos são a interface pública esperada. Manter uma definição canônica por tipo; futuros Document/dispatcher importam os tipos em vez de duplicá-los.
```ts
export type Vector3 = readonly [number, number, number];
export type Quaternion = readonly [number, number, number, number];

export interface ObjectTransform {
    readonly translation: Vector3;
    readonly rotation: Quaternion;
    readonly scale: Vector3;
}
export interface Bounds3 {
    readonly minimum: Vector3;
    readonly maximum: Vector3;
}
export interface CubeRecipe {
    readonly kind: "cube";
    readonly dimensions: Vector3;
}
export interface CubeFace {
    readonly vertexIndices: readonly [number, number, number, number];
    readonly normal: Vector3;
}
export interface EvaluatedCube {
    readonly vertices: readonly Vector3[];
    readonly faces: readonly CubeFace[];
    readonly edges: readonly (readonly [number, number])[];
    readonly triangleIndices: readonly number[];
    readonly topology: {
        readonly vertexCount: number;
        readonly edgeCount: number;
        readonly faceCount: number;
        readonly triangleCount: number;
    };
    readonly localBounds: Bounds3;
}
export type MathematicsResult<Value> =
    | { readonly success: true; readonly value: Value }
    | { readonly success: false; readonly code: "INVALID_INPUT"; readonly fieldPath: string; readonly message: string };
```
Resultado discriminado, sem throw para input previsivelmente inválido. Não criar classe Result/factory/hierarquia; usar um tipo simples compartilhado ou nome equivalente aprovado. Validação não altera inputs; valores retornados não devem compartilhar arrays mutáveis com inputs/caches.
```ts
validateVector3(value: unknown): value is Vector3
validateQuaternion(value: unknown): value is Quaternion
validateObjectTransform(value: unknown): value is ObjectTransform
transformPoint(point: Vector3, transform: ObjectTransform): MathematicsResult<Vector3>
evaluateCube(recipe: CubeRecipe): MathematicsResult<EvaluatedCube>
calculateWorldBounds(cube: EvaluatedCube, transform: ObjectTransform): MathematicsResult<Bounds3>
```
Validações puras; Vector3 verifica shape e finitude, limites de entrada autoral são aplicados no contexto correto (translation/dimensions/scale). Quaternion valida shape, componentes [-1,1] e abs(norm - 1) <= 1e-6. Transform e recipe validam campos próprios; rejeitar invalid values também em chamada direta com dados externos. Bounds usa todos os 8 corners, não apenas minimum/maximum rotacionados. calculateWorldBounds recebe geometria avaliada válida ou rejeita entrada vazia/não finita, sem alterar localBounds. Não expor funções matemáticas internas como commands; os comandos semânticos serão implementados em MIX-006.

## Algoritmo e precisão
1. Cube centrado: halfDimensions = dimensions/2; usar os oito sinais/loops do golden fixture na ordem documentada. Faces outward, edges únicas não orientadas, triangles [a,b,c,a,c,d] para cada quad CCW. Normais locais unitárias por face. topology deriva de arrays; não confundir índices de corner/GPU com IDs autorais.
2. TRS: scale componente a componente, rotate via unit quaternion (normalizar temporariamente uma cópia para avaliação dentro da tolerância), translation por último. Vetor coluna, ordem T×R×S. q e -q mesma rotação. Não converter para Euler ou acumular transforms. Não alterar quaternion armazenado, não arredondar output.
3. Bounds: min/max por eixo de todos os corners transformados. Inputs de autoria até 1e6 por componente, dimensões/escala >0; bounds derivados podem ultrapassar 1e6. Não aplicar limite autoral em Vector3 derivado.
4. Rejeitar não finitos e halfDimension que se torna zero por underflow (dimensão positiva no JSON não garante geometria representável). Para o subset inicial não introduzir epsilon mínimo arbitrário. Bounds pode colapsar por precisão de IEEE754 em escala extrema; não alegar espessura/volume exato nesses casos; registrar limitação, não falsificar resultado. GPU float32 fica fora do escopo.
5. Não modificar fixture para fazer teste passar. Usar tolerâncias abs/rel 1e-9 para exemplos; testar finitude em memória com NaN/Infinity, -0 canonicalization pertence a MIX-003.

## Gates novos
- Criar tsconfig.engine.json estendendo base: lib ES2022, types [], noEmit, erasableSyntaxOnly, include src/engine/**/*.ts; acrescentar ao typecheck existente, sem remover svelte-check/Node. Configurar parser ESLint somente se necessário, sem enfraquecer regras. Usar imports relativos .ts compatíveis com Node >=24 native type stripping; permitir allowImportingTsExtensions com noEmit se necessário e testar em ambos hosts. Typecheck sem DOM/Node não substitui regra de imports: verificar ausência de dependências proibidas no core via lint ou teste de arquitetura focado.
- Teste headless do módulo real (Node >=24) sem renderer, DOM ou SDK. Preservar testes bootstrap. Rodar npm ci, npm run check e teste focado.
- Golden fixture: 8 vertices, 12 edges, 6 faces, 12 tris, winding/outward normals, 4 cenários de bounds, 4 invalidCases e casos adicionais em memória. Testar invariantes de adjacência, índices no range, não mutação, q/-q, rotação não trivial, norm tolerance boundary, underflow extremo e bounds > input limit.
- Não introduzir dependência de matemática nesta tarefa: operações pequenas têm referência independente suficiente. Dependência futura exige ADR e revisão.

## Implementação (MIX-002)

Arquivos: `src/engine/mathematics/{vector3,quaternion,bounds,transform,result,value-guards}.ts`, `src/engine/geometry/{cube,world-bounds}.ts`. Todos os símbolos do contrato existem com os formatos acima; `tryRotateVector` é helper interno exportado apenas para o próprio engine. Testes: `tests/unit/{mathematics,cube,cube-fixture,engine-imports,engine-node}.test.ts`, helper `fixture-tolerance.ts` e smoke `tests/headless/engine-smoke.ts`.

Revisão corretiva aplicada (`MIX-002-F01` e `MIX-002-F02`):

- `evaluateCube` clona `faces` (array, objetos de face, `vertexIndices` e `normal`) a cada chamada para impedir compartilhamento de referências mutáveis.
- `transformPoint` e `tryRotateVector` validam resultados intermediários (escala, produto vetorial, delta de rotação) e finais contra overflow/NaN (`INVALID_INPUT`), e `calculateWorldBounds` valida que `minimum`/`maximum` finais sejam finitos sem impor limites arbitrários a valores derivados representáveis.
- Resolução da divergência documental: a canonicalização de `-0` pertence à MIX-003 (serialização autoral), não ao núcleo matemático. `fixtures/cube-mathematics.json` é mantido inalterado e o caso permanece fora do kernel MIX-002.

Cleanup MIX-015 (2026-12-02): `rotateVector` removido por dead code (R2-F01, zero call sites); `calculateWorldBounds` guarda a fronteira com `isRecord(cube)` e `Array.isArray(cube.vertices)`, retornando `INVALID_INPUT` com `fieldPath` `cube.vertices` sem throw para cube null/estruturalmente malformado (R2-F02). Política de finitude/overflow e comportamento para geometria válida inalterados. Regressão: `tests/unit/world-bounds-regression.test.ts`. A lista normativa de APIs acima não muda: `rotateVector` nunca integrou o contrato.
