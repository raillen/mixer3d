# Feedback Engine, percepção espacial e Geometry Doctor

Inspirado nos contratos VSP/MF/SEL do Petunia3D (fontes em ../references.md). O renderer consome feedback produzido pelo domínio, não recalcula a operação. OperationFeedback: operationIdentifier, transactionIdentifier, sourceRevision, previewRevision, targets, operationFrame, pivot, previewGeometryHandle, ghostSource, primaryMeasurement, secondaryMeasurements, markers, diagnostics, quality, canCommit. Intenção → preview → precisão/diagnóstico → commit/cancel. Uma medida principal e até duas secundárias no perfil assistido por padrão; extras sob demanda. Labels perto da âncora, evitando oclusão, histerese de layout, overlays informativos click-through.

| Operação | Feedback |
|---|---|
| Move/Rotate/Scale | ghost, vetor/arco, eixo/pivô, valores, bounds e locks |
| Extrude | laterais e tampa, direção/distância, degeneração |
| Inset/Bevel | contornos, largura, segmentos, limites e colapso |
| Loop Cut/Knife/Bridge | caminho, pares, twist, ambiguidades/poles |
| Boolean | operandos, operação, interseção e resultado, sólido inválido |
| Mirror | plano, cópia ghost, pares e seam |
| Shape Builder/Loft | regiões, contornos abertos, casca |
| Smooth/Decimate/Bend | região, influência, antes/depois, perdas |
| UV/Paint/Rig | cobertura, pincel/weights, bloqueios e diagnósticos |
Estados semanticamente distintos; halo escuro sob traços claros; ativo > operação > hover > seleção inativa > guias > grade. Preview tracejado, sólidos confirmados, labels e formas. Nenhuma correção silenciosa.

## Smart selection e inferência
Prioridade alça elegível → vértice → aresta → face → objeto; distância em pixels, profundidade e filtros; cycling determinístico, seleção ordenada deduplicada e ativo separado. X-ray visual não ativa Select Through. Drag protegido: clicar geometria seleciona; gizmo/comando inicia transformação; caixa em vazio ou tool explícita. Snap: pontos, midpoint, intersection, face center, edge, parallel/perpendicular/axis/angle, face, grid fraca; hard increment separado. BVH e índices espaciais, distância screen-space, tolerância configurável/histerese. Lock momentâneo ou toggle acessível; guias só quando relevantes. Workplane ortonormal (origin/right/up/normal) de sessão distinto do perfil persistido; alinhar face/eixo/referência. Angle presets 5/15/30/45/90° a validar.

## Spatial Assistance
Perfis Essential (limpo), Assisted (default), Analytical (cotas/seções), Organic opcional; preferências manuais prevalecem, não alterar keymap/câmera. Clay Soft/Form/Technical/MatCap: luz camera-relative/world-fixed, rim/fill, silhouette/feature edges, cavity opcional, inspect light. Modo técnico não muda material. Sombra/AO não prova contato.
Volume Frame: medir evaluated geometry por default, source separado; World AABB, ObjectLocal, Custom, View e Structural. Extensão por eixo u = max(dot(p,u))-min(dot(p,u)); não confundir bounds após rotação com tamanho real; unidades genéricas não viram cm. ExactForRepresentation/Approximate(method)/Unavailable/Stale. Scale-to-dimension é mutação distinta de medir ou editar parâmetro, bloquear zero. PCA area-weighted opcional, estabilizar simetrias por frame local; PCA não garante OBB mínimo.
Companion View: sugerir câmera auxiliar ortográfica quando movimento quase paralelo à câmera (dot product), sem autoabrir por default, foco/câmera principal intactos; compartilhar recursos, render passivo throttled. Section Inspector: clipping visual ≠ interseção real plano-triângulo ≠ corte autoral. Contornos podem ser abertos/holes; caps sintéticas não selecionáveis; espessura direcional raycast é aproximação, não mínimo garantido. Clearance/contact/overlap/axis delta distintos; BVH broad/narrow phase, early exit, caches por revisão; avaliar transformações e não prometer complexidade log em pior caso.

## Geometry Doctor
Checks localizáveis via IDs, severidade por operação/target, mensagem simples, enquadrar/selecionar, preview de correção e Undo. Duplicados spatial hash; degenerados área/índices; non-manifold/abertas loops half-edge; normais winding; interseções BVH; UV overlaps interseção 2D e densidade/distortion; textures ausentes; weights soma/influências; tri count e export. Bordas abertas, UV espelhada e interpenetrações intencionais são warnings contextuais. Validar invariantes não repara; import repair separado; correção explícita e relatório. Checks pesados sob demanda, qualidade e revisão, results stale descartados. Diagnóstico e medidas também via queries/MCP e modelo acessível.

## Implementado na v0.4 — sub-seleção, snap espacial, workplane e remediação explícita (MIX-021)
- **Sessão espacial isolada (`SpatialSessionState`):** configuração de snap (`enabled`, `modes`, `gridStep`, presets angulares `5/15/30/45/90°`, `distanceTolerance`) e `WorkplaneFrame` ortonormal (`worldXZ`, `worldXY`, `worldYZ`, `custom`) vivem na sessão via `snap.get`, `snap.configure` e `workplane.set`, nunca alterando `revision` nem histórico autoral.
- **Picking e overlay de sub-objeto:** alternância entre `object`, `face`, `edge` e `vertex` em `mesh-panel.svelte` e `EditorController`; `pickAt` mapeia `faceIndex` e `point` de raycast Three.js (`sub-object-projection.ts`) para IDs estáveis; `scene-sync.ts` renderiza overlay dedicado (polígonos, segmentos e pontos) e orienta o `GridHelper` segundo a base do plano de trabalho, enquanto o gizmo adota os passos de snap configurados.
- **Remediação explícita do Geometry Doctor:** `diagnostics-panel.svelte` oferece **"Enquadrar alvo"** (`frameIdentifiers`) e **"Corrigir"** (`remediateDiagnostic`) quando há `remediationCommandIdentifier`, despachando o comando autoral correspondente (`object.convertToEditableMesh`, `mesh.mergeVertices`, `mesh.splitFace` ou `mesh.deleteElements`) com **1 Undo**, sem reparo automático silencioso.

