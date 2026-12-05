# Catálogo inicial de comandos e consultas

Estado: 18 descriptors v0.1 implementados e aceitos (MIX-004–009); 4 descriptors v0.2 implementados (MIX-017) e 1 descriptor v0.4 (MIX-019), todos `implemented` com revisão independente NOT RUN. O catálogo runtime É `docs/10-contracts/foundation-commands.json` (autoridade única, ADR-003 G2); discovery CLI/MCP ≡ catálogo (ids exatamente iguais, verificado). Domínios futuros (v0.2+) permanecem planejados. Uma linha pode agrupar várias ações, cada identificador tem schema próprio. Inputs com IDs estáveis e revision quando aplicável; resultados com status, affected IDs, diagnostics, undo info.

| Domínio | Comandos | Consultas |
|---|---|---|
| Project | project.create, open, save, saveAs, recover, close, rename | project.getSummary, listRecent, getRecoveryStatus |
| Objects | object.createPrimitive, duplicate, delete, rename, transform, reparent, setOrigin, convertToMesh, setVisibility, setLock | object.list, inspect, getBounds |
| Selection | selection.set, add, remove, clear, cycle, selectConnected, selectSimilar, selectBoundary, setFilter | selection.get, getCandidates |
| Session | tool.activate, tool.begin, tool.update, tool.commit, tool.cancel, workspace.switch | tool.getState, getAvailability |
| Camera | camera.setView, orbit, pan, zoom, frameSelection, setProjection, companion.open, companion.close | camera.getState |
| Geometry | mesh.extrudeFaces, insetFaces, bevelEdges, mergeVertices, dissolve, deleteElements, fill, bridge, loopCut, knife, recalculateNormals, triangulate | mesh.inspect, getTopology, getElement |
| Profiles | profile.create, editPoint, close, simplify, mirror, combine, extrude, revolve, sweep, loft | profile.inspect |
| Modifiers | modifier.add, edit, reorder, remove, apply, setEnabled; boolean.execute | modifier.list, inspect |
| Cleanup | geometry.weld, removeDegenerates, limitedDissolve, simplify, generateLod | geometry.validate, measure, checkIntersection, section, checkClearance |
| Spatial | snap.configure, snap.lock, workplane.set, workplane.align, measurement.pin | snap.findCandidate, spatial.measure, spatial.inspectSection |
| References | reference.import, createSet, assignRole, align, calibrate, crop, flip, setOpacity, lock, trace, projectPhoto, bakeProjection | reference.list, inspect, getCoverage |
| Materials | material.create, assign, edit, remove, texture.import, generate, adjust, bake | material.inspect, texture.inspect |
| UV | uv.project, unwrap, pack, transform, markSeam, clearSeam, pin, unpin, stitch, relax, equalizeDensity, setSync | uv.inspect, getHealth |
| Paint | paint.createLayer, reorderLayer, setLayerVisibility, lockLayer, stroke, fill, erase, addDecal, mergeLayer, setBrush | paint.inspect, pickColor, getAvailability |
| Rig | skeleton.create, createBone, reparentBone, bind, setWeight, normalizeWeights, suggestRig, applyRig, setAutoUpdate, setDeformationEnabled, removeRig | skeleton.inspect, rig.getHealth |
| Motion | animation.createClip, addKeyframe, moveKeyframe, deleteKeyframe, setInterpolation, setPlayhead, play, pause, setLoop, applyMotion, bakeMotion | animation.inspect, evaluatePose, validateLoop |
| History | history.undo, redo | history.get |
| Preferences | preferences.setTheme, setScale, setKeymap, setReducedMotion, setAssistance, setContrast, setQuality, layout.resizePanel, layout.togglePanel | preferences.get, layout.get |
| Learning | learning.start, reset, skip, finish, help.open | learning.getProgress, help.search, help.describeTool |
| Interchange | interchange.import, export | interchange.validate, listFormats |
| Jobs | job.cancel | job.get, list |
| Evidence | evidence.capture (explicit renderer/file permissions) | evidence.list, diagnostics.list, commands.list, commands.describe |

## Implementado na v0.2 (22 descriptors no total)

| Identificador | Tipo | Entrada | Efeito |
|---|---|---|---|
| object.createPrimitive | comando autoral | `name`, `kind`, parâmetros do tipo, `transform?` | cube, plane, sphere, cylinder, cone, torus, capsule; um Undo |
| view.set | comando de sessão | `camera?`, `shading?`, `tool?` (ao menos um) | sem revision nem Undo |
| view.frame | comando de sessão | `objectIdentifiers` (vazio = todos os visíveis) | move a câmera mantendo a direção |
| view.get | consulta | — | câmera, shading, ferramenta |
| object.measure | consulta | `objectIdentifier`, `otherObjectIdentifier?` | tamanho local e world; delta e distância entre origens |

```json
{"commandIdentifier":"object.createPrimitive","schemaVersion":1,"requestIdentifier":"r1","documentIdentifier":"…","expectedRevision":0,"arguments":{"name":"Esfera","kind":"sphere","radius":0.5,"segments":16,"rings":8}}
```

Os nomes `view.*` substituem a linha `camera.*` da tabela acima para o que já existe ([ADR-008](../11-orchestration/decisions/adr-008-viewport-primitives.md)).

## Implementado na v0.4 (23 descriptors no total)

| Identificador | Tipo | Entrada | Efeito |
|---|---|---|---|
| object.convertToEditableMesh | comando autoral | `objectIdentifier` | primitiva → malha half-edge no mesmo `geometryIdentifier`; um Undo; já editável é `noChange`; locked/inexistente rejeitados |
| object.inspect | consulta (atualizada) | `objectIdentifier` | devolve `geometry` avaliada (vértices e faces com normal), topologia e bounds; `recipe` não é mais exposto |

```json
{"commandIdentifier":"object.convertToEditableMesh","schemaVersion":1,"requestIdentifier":"r2","documentIdentifier":"…","expectedRevision":3,"arguments":{"objectIdentifier":"object-001"}}
```

Output mínimo: `{objectIdentifier, geometryIdentifier}`; na conversão acrescenta
`vertexCount`/`faceCount`. Decisão e limites em
[ADR-009](../11-orchestration/decisions/adr-009-editable-mesh-document.md).

## Example fixture (illustrative)
```json
{"fixture":"cube-extrude-undo","seed":42,"steps":[{"command":"project.create","arguments":{"name":"Example"}},{"command":"object.createPrimitive","arguments":{"kind":"cube","size":[1,1,1]},"capture":"cube"},{"query":"mesh.getTopology","arguments":{"objectIdentifier":"$cube"},"assert":{"faceCount":6}},{"command":"mesh.extrudeFaces","arguments":{"objectIdentifier":"$cube","faceIdentifiers":["$topFace"],"distance":0.5}},{"query":"geometry.validate","assert":{"valid":true}},{"command":"history.undo"},{"query":"mesh.getTopology","assert":{"faceCount":6}}]}
```
Fixture runner resolves symbolic handles from prior results/queries, including topFace by normal or explicit selection query; not a current executable schema. Define actual fixtures with deterministic IDs, expected revisions, bounds and topology checks. Add tests for invalid inputs and cancel.
