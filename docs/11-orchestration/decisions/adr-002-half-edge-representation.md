# ADR-002 — Representação half-edge: implementação própria vs three-mesh-halfedge

- **Status:** accepted — orquestrador lead, 2026-12-02, após revisão independente Qwen4-Max XHigh em 2 rodadas ([reviews/MIX-012.md](../reviews/MIX-012.md)). Este spike NÃO compromete o kernel de produção com nenhuma representação e NÃO aceita feature v0.4; compromisso formal diferido para v0.4.
- **Data:** 2026-12-02
- **Task:** [MIX-012](../tasks/MIX-012.md) (F-22)
- **Baseline:** `ad6d0dc`
- **Branch:** `task/mix-012-half-edge-spike` (commit local registrado no handoff)

## Contexto

O contrato [geometry-viewport.md](../../10-contracts/geometry-viewport.md) exige para `EditableMesh`: arrays densos, IDs estáveis com remap ID↔slot, half-edges com origin/twin/next/previous/face, loops de face, corners com UV/normal/material, boundary permitido e `ElementRemap` (old→one/many/none) em mutações topológicas. O kernel não pode depender de Three.js (domínio headless para MCP/CLI/workers). A seção "Estratégia de escolha topológica" de [architecture.md](../../01-engine/architecture.md) lista `three-mesh-halfedge` como candidata com licença MIT declarada, a verificar.

MIX-012 compara uma implementação própria mínima em `experiments/half-edge/` (fora de `src/`) contra a candidata, no mesmo corpus: cube do fixture `cube-mathematics.json`, open plane 2×2, hexágono côncavo, non-manifold de aresta e de vértice, split/remap, atributos por corner e serialização.

## Alternativas consideradas

| Alternativa | Prós | Contras |
|---|---|---|
| Implementação própria data-oriented | Alinhada ao contrato (IDs estáveis, remap, corners, densa, sem Three); invariantes verificáveis; serialização validada | Manutenção própria; spike ainda sem suíte de operadores; edição copy-on-edit O(n) |
| `three-mesh-halfedge@1.0.3` (MIT) | Pronta, MIT verificada, cutFace/splitEdge funcionais no caso feliz | Defeitos de correção observados (abaixo); poluição global de `Array.prototype`; entrada Node quebrada; sem IDs estáveis de face, sem remap, sem atributos por corner, sem serialização; dependência dura de Three; publicação parada desde 2022-11-29 |
| Diferimento total para v0.4 | Zero custo agora | Deixa F-22 sem evidência; decisão de topologia sem medição |

## Verificação de licença e dependência

- `npm view three-mesh-halfedge --json` (2026-12-02): versão latest `1.0.3`, license `MIT`, repositório `LokiResearch/three-mesh-halfedge`, mantenedor único, 4 versões publicadas, última em 2022-11-29.
- Texto real verificado no pacote instalado: `node_modules/three-mesh-halfedge/LICENSE` contém a licença MIT completa, `Copyright (c) 2022 Axel Antoine`. MIT confirmada, não apenas declarada.
- Instalada como **devDependency exata** (`npm install --save-dev --save-exact three-mesh-halfedge@1.0.3`); único acréscimo em `package.json`/`package-lock.json`. `dependencies: {}`; `peerDependencies: { "three": ">= 0.123.0" }`, satisfeita pela dependência de produção já existente `three@0.187.0` — nenhuma dependência de produção nova.
- Nenhum código GPL copiado (Petunia3D permanece apenas como estudo, conforme regras). A implementação própria é original; o código da candidata foi lido para diagnóstico, não copiado.

## Achados empíricos da candidata (todos reproduzidos em teste)

Evidência em `tests/unit/half-edge-spike.test.ts` (24 testes, exit 0):

1. **Entrada Node quebrada.** O pacote não tem campo `exports`; `main` aponta para o UMD. Sob ESM nativo do Node (e externalização do vitest) o import nomeado falha: o UMD não exporta nada. O spike importa o bundle ESM por subpath explícito (`three-mesh-halfedge/build/index.esm.js`). Isso afeta diretamente os adaptadores headless MCP/CLI do Mixer3D.
2. **Poluição global.** Importar o pacote patcha `Array.prototype.clear` e `Array.prototype.remove` em todo o processo (verificado em runtime). Viola a regra de não introduzir globais mutáveis escondidos.
3. **`splitEdge` corrompe o lado twin.** Em cube fechado, o loop `next` da face do lado splitado cresce 4→5 com o vértice novo, mas o loop da face twin permanece com 4 e NÃO contém o vértice novo; 2 de 26 links `next.prev` ficam quebrados. Defeito de rewiring confirmado por execução, não só por leitura.
4. **`prevLoop()` percorre `next`.** Copy-paste verificado: a ordem de `prevLoop` é idêntica à de `nextLoop`.
5. **Identidade inadequada ao contrato.** `Vertex.id` vem de contador global de módulo (cresce entre meshes, estado escondido); `Halfedge.id` é derivado `${vertex.id}-${twin.vertex.id}` (muda quando endpoints mudam, não é único para arestas paralelas); `Face` não tem id. Não existe API de remap.
6. **Sem atributos por corner.** Halfedge não carrega UV/normal/material; atributos ficam no `BufferGeometry` e a reassociação após edição é manual.
7. **Sem serialização.** Não há `serialize`/`toJSON`; roundtrip teria que passar por `BufferGeometry` (perde n-gons e identidade).
8. **Entrada triangle-only.** `setFromGeometry` lê triângulos e solda posições por tolerância; o cube vira 12 triângulos, não 6 quads. Polygon soup exige montagem manual via `addVertex/addEdge/addFace` (usada no spike para paridade de corpus).
9. **Non-manifold divergente.** Aresta com >2 faces lança `Halfedge already has a face`; bowtie de vértice (duas bordas tocando um vértice) é aceito silenciosamente.
10. **Manutenção.** Última publicação 2022-11-29, mantenedor único, sem atividade recente observada no registro.

## Implementação própria (experiments/half-edge/)

Registro denso: `Float64Array` de posições, `Int32Array` paralelos (origin/twin/next/previous/face/edge, vertexHalfEdge, faceHalfEdge, cornerMaterial), `Float64Array` de UV por corner e arrays de IDs opacos estáveis por tipo de elemento. Slot ≠ identidade; lookups por ID derivados. Boundary explícito: half-edge com face -1 em loops fechados de borda. Build em 3 passadas (faces → twins/bordas → loops de borda) a partir de polygon soup com n-gons de primeira classe.

- **Rejeições tipadas:** `INVALID_INPUT` (não-finito, índices, face <3 corners, vértice repetido, atributos desalinhados), `NON_MANIFOLD_EDGE` (>2 faces por aresta, inclui face duplicada), `NON_MANIFOLD_VERTEX` (bowtie de borda). Validação não repara.
- **Edição:** `splitFaceBetweenCorners` (corte diagonal) produz novo registro, preserva o ID da face original na peça A, cria face/aresta/half-edges novos e devolve `ElementRemap` old→many + listas created/deleted. Atributos dos corners existentes preservados; diagonais herdam do corner de origem no mesmo vértice. Input nunca é mutado.
- **Serialização:** JSON versionado com validação de unknown na desserialização + reuso do validador estrutural; roundtrip byte-idêntico no corpus.
- **Limites conhecidos (documentados, não resolvidos no spike):** bowtie interior de vértice é aceito (navegação por vértice não cruza fans); contenção da diagonal em face côncava não é verificada; edição copy-on-edit O(n) — produção exigiria patch in-place; sem operação de delete (política "none" do remap não exercitada); sem triangulação/Earcut, sem workers/cancelamento; o gerador de IDs é injetado e o chamador deve continuar a sequência (fonte nova colide — responsabilidade do host, como no contrato).

## Medições

**Ambiente:** Node v26.13.0, npm 11.20.0, linux, AMD Ryzen 5 5600G with Radeon Graphics (12 CPUs lógicas), RAM 33.005.965.312 B (~30,7 GiB). Máquina de desenvolvimento compartilhada, sem governor fixo nem isolamento — não é runner de benchmark dedicado.

**Metodologia (skill benchmarking, seções pertinentes):** 3 warmups descartados, 7 repetições medidas, min/mediana/p90/máx, checksums consumidos para evitar eliminação de código morto, controle A/A (mesmo build medido duas vezes: drift de mediana +1,79% na série 1, −0,59% na série 2). Edição medida sobre meshes pré-construídos (10 por candidato) para isolar o custo do edit. Memória: runner dedicado com `node --expose-gc`, 3 séries × 60 meshes retidos, GC completo antes da baseline e antes da leitura. Os deltas de heap sem GC do teste vitest são instáveis entre execuções (própria: 277 KB→823 KB; biblioteca: 559 KB→80 KB) e NÃO são usados como evidência.

**Corpus de escala:** grade de quads 32×32 = 1089 vértices, 1024 quads, 2112 arestas, 4224 half-edges. Medianas (série 1; série 2 entre parênteses), em ms:

| Operação | Própria | three-mesh-halfedge | Leitura |
|---|---|---|---|
| Build | 1,53 (1,61) | 1,45 (1,36) | Biblioteca ligeiramente mais rápida (~5–18% em todas as três séries, incluindo a série independente da revisão); custo único por mesh, não relevante para a decisão |
| Navegação (todos os loops de face) | 0,067 (0,071) | 0,181 (0,228) | Própria ~2,7–3,2× mais rápida (arrays densos vs objetos+geradores) |
| Edit (split de face) | 0,206 (0,198) | 0,0042 (0,0029) | Biblioteca ~49–68× mais rápida: a própria copia o registro inteiro (copy-on-edit do spike); não é custo inerente ao layout denso |
| Serialização roundtrip | 4,53 (4,05) | not run — sem API | — |

Cube/plane/hexágono têm medianas sub-milissegundo (dominadas por ruído); registradas na saída do teste, não usadas para ranking.

**Memória (GC controlado, 3 séries, bytes retidos por build da grade 32×32):**

| Candidato | Série 1 | Série 2 | Série 3 |
|---|---|---|---|
| Própria | 350.763 | 348.835 | 348.839 |
| Biblioteca | 524.953 | 523.912 | 523.975 |

Biblioteca retém ~1,5× a memória da própria (objetos por elemento vs buffers densos). Contagem lógica exata do registro próprio (byteLength dos buffers + identificadores em UTF-16): 423.220 B; o heap físico é menor porque o V8 armazena strings de um byte de forma compacta. Variação entre séries da própria: coeficiente de variação 0,26%, spread máximo par a par 0,55% (biblioteca: CV 0,09%, spread 0,20%) — evidência estável, ao contrário dos deltas sem GC.

**Comandos executados:** `npm ci` (exit 0); `npm view three-mesh-halfedge --json` (exit 0); `npm install --save-dev --save-exact three-mesh-halfedge@1.0.3` (exit 0); `npx vitest run tests/unit/half-edge-spike.test.ts` (24 passed, exit 0); `npx vitest run tests/unit/half-edge-spike-benchmark.test.ts --reporter=verbose --silent=false` (1 passed, exit 0, duas séries); `node --expose-gc experiments/half-edge/run-memory-measurement.ts` (exit 0); `npm run check` (resultado registrado no handoff).

## Comparação requisito a requisito

| Requisito do contrato | Própria | Biblioteca |
|---|---|---|
| N-gons | Sim, soup poligonal direta | Sim via montagem manual; `setFromGeometry` só triângulos |
| Boundary | Loops fechados; bowtie de borda rejeitado | `isBoundary`/loops ok; bowtie aceito |
| IDs estáveis + remap | IDs opacos por elemento, remap old→many no split | Contador global, id derivado, face sem id, sem remap |
| Atributos por corner | UV + material por half-edge, preservados no split | Ausentes na estrutura |
| Independência de Three | Total (zero imports de Three) | Dependência dura (`Vector3`, `BufferGeometry`) |
| Serialização | Roundtrip validado | Ausente |
| Correção de edição | Invariantes verificados após split | `splitEdge` quebra loop twin e links prev |
| Licença | Original (sem terceiros) | MIT verificada no pacote |
| Manutenção | Spike interno | Parada desde 2022 |

## Consequências

- **Adotar a direção própria** alinha o futuro `EditableMesh` ao contrato (densidade, identidade, remap, corners, headless) e elimina os riscos globais/Node da candidata. Custo: manutenção própria, suíte de operadores ainda inexistente, e a edição precisa migrar de copy-on-edit para patch in-place antes de produção (o gap de ~49× no edit é dessa simplificação, não do layout).
- **Não adotar a candidata como dependência de produção**: defeitos de correção em operação central (split), poluição de protótipo global, entrada Node quebrada e lacunas de identidade/atributos/serialização exigiriam um wrapper que reimplementaria justamente o que o contrato pede — sem ganho real.
- O spike permanece em `experiments/`, fora de `src/`; nenhum código de produção importa o experimento; a devDependency pode ser removida na integração se o orquestrador preferir não carregá-la no lockfile.
- Decisão final de kernel, operadores e cronograma ficam para o planejamento v0.4, com aceite do orquestrador (F-22).

## Recomendação

**Adotar a implementação própria data-oriented como base da representação half-edge do kernel** (densa, IDs estáveis, remap, corners, independente de Three), **rejeitando `three-mesh-halfedge` como dependência de produção** pelas evidências acima. O compromisso formal do kernel e a suíte de operadores ficam **explicitamente diferidos para v0.4**; este spike não aceita feature nem altera `src/`. Status accepted pelo orquestrador em 2026-12-02 (PR #5); devDependency da biblioteca retida para reprodutibilidade da evidência.

## Pendências e limites desta evidência

- Sem medição de cancelamento/workers, sem corpus >4k faces, sem integração renderer/UI, sem operadores além de split.
- Medições em máquina compartilhada; deltas pequenos (build) dentro do ruído A/A não são declarados como vitória.
- Bowtie interior e contenção de diagonal em côncavos permanecem como limites documentados da própria.
- Gates de UI/segurança/performance de produção não se aplicam a spike; `npm run check` é o gate desta entrega.
