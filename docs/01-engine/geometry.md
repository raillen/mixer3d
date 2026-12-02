# Kernel geométrico

## Dados
Half-edge: vertex (posição, outgoing), face (loop, material), half-edge (origin,twin,next,previous,face), edge (pares/boundary), face corner (UV, normal custom, cor, atributos). IDs duráveis; arrays densos e mapas ID→slot. TypedArrays em volumes maiores, Float64 para operações sensíveis quando necessário e Float32 para GPU. Permitir malhas abertas; validar topologia por operação. Nunca igualar pontos somente por posição ao importar (seams/hard edges podem duplicar vértices GPU). Triangular n-gons com projeção planar validada e Earcut; rejeitar ou diagnosticar contornos autointersectantes, não planares e holes não suportados. Mapear triângulo → face e canto. Normais por face/corner, hard edges e smoothing groups.

## Ferramentas
- Primitivas: plano, cubo, esfera, cilindro, cone, toro, cápsula; dimensões, segmentos, subdivisions.
- Objeto/componente: Move, Rotate, Scale, pivot/origin, duplicate, hierarchy, join/separate, seleção contextual e filtros.
- Topologia: Extrude, Inset, Merge, Dissolve, Delete, Fill, Bridge, Bevel, Loop Cut, Knife, triangulate, recalc normals, weld.
- Shape-first: linha, polilinha, círculo, retângulo, polígono, Bézier, workplane, Shape Builder, Push/Pull, extrude, revolve/lathe, sweep, loft. Detectar contornos abertos e regiões inválidas antes de gerar.
- Modificadores limitados e não destrutivos: Mirror, Array, Solidify, Subdivision, Bend, Twist, Taper. Aplicar explicitamente e remapear dependências. Boolean union/difference/intersection por Manifold; pré-condições de sólidos; preservar provenance/material/UV quando possível; NeedsReview caso contrário.
- Otimização: Limited Dissolve, meshoptimizer decimation, LOD, cleanup; proteger silhueta, seams, normais, material e skin; avisar sobre perdas. Sem sculpt massivo.

## Algoritmos e testes
Extrude região: identificar boundary orientada, duplicar vértices conforme estratégia, gerar laterais/caps, preservar atributos, validar, retornar remap. Inset: offsets no plano, detectar colapso/inversão; não prometer solução robusta em qualquer concavidade. Bevel: limites por adjacência, largura e segmentos; detectar autointerseção. Loop Cut: atravessar quads, parar em poles/bordas com preview. Bridge: parear loops e twist; contagem incompatível deve ser explícita. Boolean: snapshot, converter sólidos, worker, importar resultado, revisar triangulação e remap. Knife: segment/triangle intersections + splits, validação. Recompute normals e tangentes sob demanda.

## Validação
validateInvariants não corrige. RepairExternalMesh com política strict/tolerant/migration e relatório. Cleanup é comando explícito, preview/undo. Verificar valores finitos, índices válidos, loops, twin symmetry, faces degeneradas, orientações, orphan, seam/pin, UV e atributos. Non-manifold e abertas não são sempre erros; compatibilidade depende da ferramenta. Nunca esconder bugs por autocorreção. Testar cubo, plano, n-gon côncavo, buraco, componente desconectado, malha inválida, costuras, escalas extremas e Undo/Redo.

## Transformação
Mundo/local/normal/view/custom; pivot persistente é origem local; centro de transformação é sessão; cursor 3D é referência separada. Freeze frame inicial durante gesto. Pai+filho e componentes compartilhados não recebem dupla transformação. Mudar origem preserva pose corrente quando viável; animações dependentes exigem aviso. Não confundir AABB world com tamanho físico.
