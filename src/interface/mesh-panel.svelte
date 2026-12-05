<script lang="ts">
  import type { SubObjectDomain } from "../editor/sessions/spatial-session";
  import { getAvailability, type EditorController, type EditorUiState } from "./editor-controller";
  import type {
    AnglePresetDegreesView,
    SnapModeView,
    WorkplanePresetView,
  } from "./editor-read-model";
  import { findOpenBoundaryEdgeLoops } from "./sub-object-projection";

  const { controller, uiState }: { controller: EditorController; uiState: EditorUiState } =
    $props();

  const SUB_OBJECT_MODES: readonly { id: SubObjectDomain; label: string }[] = [
    { id: "object", label: "Objeto" },
    { id: "face", label: "Face" },
    { id: "edge", label: "Aresta" },
    { id: "vertex", label: "Vértice" },
  ];

  const SNAP_MODES: readonly { id: SnapModeView; label: string }[] = [
    { id: "vertex", label: "Vértice" },
    { id: "midpoint", label: "Ponto médio" },
    { id: "edge", label: "Aresta" },
    { id: "faceCenter", label: "Centro de face" },
    { id: "grid", label: "Grade" },
  ];

  const ANGLE_PRESETS: readonly AnglePresetDegreesView[] = [5, 15, 30, 45, 90];

  const activeObject = $derived(
    uiState.objects.find(
      (object) => object.identifier === uiState.selection.activeObjectIdentifier,
    ) ?? null,
  );
  const topology = $derived(uiState.activeMeshTopology);
  const availability = $derived(getAvailability(uiState));

  const selectedFaceIds = $derived(
    uiState.subObjectDomain === "face" ? uiState.selectedSubElementIdentifiers : [],
  );
  const selectedEdgeIds = $derived(
    uiState.subObjectDomain === "edge" ? uiState.selectedSubElementIdentifiers : [],
  );
  const selectedVertexIds = $derived(
    uiState.subObjectDomain === "vertex" ? uiState.selectedSubElementIdentifiers : [],
  );

  let extrudeDistanceText = $state("0.5");
  let insetOffsetText = $state("0.1");
  let insetMode: "region" | "individual" = $state("region");
  let bevelWidthText = $state("0.1");
  let bevelSegmentsText = $state("1");
  let loopCutRatioText = $state("0.5");
  let bridgeLoop1Ids: string[] = $state([]);
  let bridgeLoop2Ids: string[] = $state([]);
  let bridgeTwistText = $state("0");
  let mergeMode: "center" | "first" | "last" | "byDistance" = $state("center");
  let mergeToleranceText = $state("0.001");
  let removeDegenerateFaces = $state(false);

  let gridStepText = $derived(String(uiState.snap.gridStep));
  let workplaneOriginText = $state("0, 0, 0");
  let workplaneNormalText = $state("0, 1, 0");
  let actionError: string | null = $state(null);

  $effect(() => {
    if (topology?.sourceKind !== "editableMesh") {
      bridgeLoop1Ids = [];
      bridgeLoop2Ids = [];
      return;
    }
    const validEdges = new Set(
      topology.edges.map((edge) => edge.identifier).filter((id): id is string => id !== null),
    );
    bridgeLoop1Ids = bridgeLoop1Ids.filter((id) => validEdges.has(id));
    bridgeLoop2Ids = bridgeLoop2Ids.filter((id) => validEdges.has(id));
  });

  function parseFinite(text: string): number | null {
    const trimmed = text.trim();
    const parsed = Number(trimmed);
    return trimmed.length > 0 && Number.isFinite(parsed) ? parsed : null;
  }

  function parseVector3Text(text: string): readonly [number, number, number] | null {
    const parts = text.split(",").map((part) => parseFinite(part));
    if (parts.length !== 3) {
      return null;
    }
    const [x, y, z] = parts;
    if (
      x === null ||
      y === null ||
      z === null ||
      x === undefined ||
      y === undefined ||
      z === undefined
    ) {
      return null;
    }
    return [x, y, z];
  }

  function handleExtrude(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    const distance = parseFinite(extrudeDistanceText);
    if (distance === null) {
      actionError = "Distância de extrusão deve ser um número finito.";
      return;
    }
    actionError = null;
    controller.extrudeFaces(activeObject.identifier, selectedFaceIds, distance);
  }

  function handleInset(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    const offset = parseFinite(insetOffsetText);
    if (offset === null) {
      actionError = "Offset de inset deve ser um número finito positivo.";
      return;
    }
    actionError = null;
    controller.insetFaces(activeObject.identifier, selectedFaceIds, offset, insetMode);
  }

  function handleBevel(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    const width = parseFinite(bevelWidthText);
    const segments = parseFinite(bevelSegmentsText);
    if (width === null || width <= 0) {
      actionError = "Largura de bevel deve ser um número positivo.";
      return;
    }
    if (segments === null || !Number.isInteger(segments) || segments < 1 || segments > 4) {
      actionError = "Segmentos de bevel devem ser um inteiro entre 1 e 4.";
      return;
    }
    actionError = null;
    controller.bevelEdges(activeObject.identifier, selectedEdgeIds, width, segments);
  }

  function handleLoopCut(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    const targetEdge = selectedEdgeIds[0] ?? "";
    if (targetEdge.length === 0) {
      actionError = "Selecione uma aresta para aplicar Loop Cut.";
      return;
    }
    const ratio = parseFinite(loopCutRatioText);
    if (ratio === null || ratio <= 0 || ratio >= 1) {
      actionError = "Proporção de Loop Cut deve estar entre 0 e 1 (ex.: 0.5).";
      return;
    }
    actionError = null;
    controller.loopCut(activeObject.identifier, targetEdge, ratio);
  }

  function detectOpenBoundaryLoops(): void {
    if (topology?.sourceKind !== "editableMesh") {
      return;
    }
    const components = findOpenBoundaryEdgeLoops(topology.edges);
    if (components.length === 0) {
      actionError = "A malha não possui bordas abertas para conectar.";
      return;
    }
    if (components.length < 2) {
      actionError = `Encontrada(s) ${components.length} borda(s); Bridge exige 2 laços abertos.`;
      return;
    }
    actionError = null;
    bridgeLoop1Ids = [...(components[0] ?? [])];
    bridgeLoop2Ids = [...(components[1] ?? [])];
  }

  function handleBridge(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    if (bridgeLoop1Ids.length < 3 || bridgeLoop2Ids.length < 3) {
      actionError = "Defina dois laços de borda com pelo menos 3 arestas cada.";
      return;
    }
    const twist = parseFinite(bridgeTwistText);
    if (twist === null || !Number.isInteger(twist)) {
      actionError = "Twist de Bridge deve ser um inteiro.";
      return;
    }
    actionError = null;
    controller.bridge(activeObject.identifier, bridgeLoop1Ids, bridgeLoop2Ids, twist);
  }

  function handleMerge(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    const tolerance = mergeMode === "byDistance" ? parseFinite(mergeToleranceText) : undefined;
    if (mergeMode === "byDistance" && tolerance === null) {
      actionError = "Tolerância deve ser um número finito positivo.";
      return;
    }
    actionError = null;
    controller.mergeVertices(
      activeObject.identifier,
      selectedVertexIds,
      mergeMode,
      tolerance ?? undefined,
      removeDegenerateFaces,
    );
  }

  function handleDeleteFaces(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    actionError = null;
    controller.deleteElements(activeObject.identifier, "face", selectedFaceIds);
  }

  function handleDeleteVertices(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    actionError = null;
    controller.deleteElements(activeObject.identifier, "vertex", selectedVertexIds);
  }

  function handleSplitFirstFace(): void {
    if (activeObject === null || !availability.editMesh.enabled) {
      return;
    }
    const targetFace = selectedFaceIds[0] ?? topology?.faces[0]?.identifier ?? "";
    if (targetFace.length === 0) {
      actionError = "Nenhuma face selecionada para dividir.";
      return;
    }
    actionError = null;
    controller.splitFace(activeObject.identifier, targetFace, 0, 2);
  }

  function toggleSnapMode(mode: SnapModeView): void {
    const current = uiState.snap.modes;
    const next = current.includes(mode)
      ? current.filter((candidate) => candidate !== mode)
      : [...current, mode];
    controller.configureSnap({ modes: next });
  }

  function applyGridStep(): void {
    const step = parseFinite(gridStepText);
    if (step === null || step <= 0) {
      actionError = "Passo da grade deve ser positivo.";
      return;
    }
    actionError = null;
    controller.configureSnap({ gridStep: step });
  }

  function applyCustomWorkplane(): void {
    const origin = parseVector3Text(workplaneOriginText);
    const normal = parseVector3Text(workplaneNormalText);
    if (origin === null || normal === null) {
      actionError = "Origem e normal devem estar no formato x, y, z.";
      return;
    }
    actionError = null;
    controller.setWorkplane({ preset: "custom", origin, normal });
  }
</script>

<section aria-labelledby="mesh-heading">
  <h2 id="mesh-heading">Malha editável e topologia</h2>
  {#if activeObject === null || topology === null}
    <p class="hint">Selecione um objeto para inspecionar ou editar topologia.</p>
  {:else}
    <dl class="meta">
      <dt>Representação</dt>
      <dd>{topology.sourceKind === "editableMesh" ? "Malha editável (half-edge)" : "Primitiva"}</dd>
      <dt>Laços de borda</dt>
      <dd>
        {topology.boundaryLoopCount === 0
          ? "Fechada (0 bordas)"
          : `${topology.boundaryLoopCount} borda(s) aberta(s)`}
      </dd>
    </dl>

    <div class="actions-row">
      <button
        type="button"
        disabled={!availability.convertToEditableMesh.enabled}
        onclick={() => {
          controller.convertToEditableMesh(activeObject.identifier);
        }}
      >
        Converter para malha editável
      </button>
      <button
        type="button"
        disabled={!availability.validateGeometry.enabled}
        onclick={() => {
          controller.validateGeometry(activeObject.identifier);
        }}
      >
        Diagnosticar malha
      </button>
    </div>

    {#if topology.sourceKind === "editableMesh"}
      <div class="operator-group">
        <p class="field-label" id="subobject-mode-label">Modo de seleção</p>
        <div class="actions-row" role="group" aria-labelledby="subobject-mode-label">
          {#each SUB_OBJECT_MODES as mode (mode.id)}
            <button
              type="button"
              aria-pressed={uiState.subObjectDomain === mode.id}
              onclick={() => {
                controller.setSubObjectDomain(mode.id);
              }}
            >
              {mode.label}
            </button>
          {/each}
        </div>
      </div>

      <details open={uiState.subObjectDomain === "face"}>
        <summary>Faces ({topology.faces.length}) — {selectedFaceIds.length} selecionada(s)</summary>
        <ul class="element-list">
          {#each topology.faces as face (face.identifier ?? face.index)}
            {#if face.identifier !== null}
              {@const faceId = face.identifier}
              <li>
                <label class="checkbox-label">
                  <input
                    type="checkbox"
                    checked={selectedFaceIds.includes(faceId)}
                    onchange={() => {
                      controller.toggleSubObjectElement("face", faceId);
                    }}
                  />
                  <span>
                    Face {face.index + 1} ({face.vertexIndices.length} lados)
                    {#if face.isBoundaryAdjacent}· borda{/if}
                  </span>
                </label>
              </li>
            {/if}
          {/each}
        </ul>
      </details>

      <details open={uiState.subObjectDomain === "edge"}>
        <summary>
          Arestas ({topology.edges.length}) — {selectedEdgeIds.length} selecionada(s)
        </summary>
        <ul class="element-list">
          {#each topology.edges as edge (edge.identifier ?? edge.index)}
            {#if edge.identifier !== null}
              {@const edgeId = edge.identifier}
              <li>
                <label class="checkbox-label">
                  <input
                    type="checkbox"
                    checked={selectedEdgeIds.includes(edgeId)}
                    onchange={() => {
                      controller.toggleSubObjectElement("edge", edgeId);
                    }}
                  />
                  <span>
                    Aresta {edge.index + 1} (v{edge.vertexIndices[0] + 1}–v{edge.vertexIndices[1] +
                      1})
                    {#if edge.isBoundary}· borda{/if}
                  </span>
                </label>
              </li>
            {/if}
          {/each}
        </ul>
      </details>

      <details open={uiState.subObjectDomain === "vertex"}>
        <summary>
          Vértices ({topology.vertices.length}) — {selectedVertexIds.length} selecionado(s)
        </summary>
        <ul class="element-list">
          {#each topology.vertices as vertex (vertex.identifier ?? vertex.index)}
            {#if vertex.identifier !== null}
              {@const vertexId = vertex.identifier}
              <li>
                <label class="checkbox-label">
                  <input
                    type="checkbox"
                    checked={selectedVertexIds.includes(vertexId)}
                    onchange={() => {
                      controller.toggleSubObjectElement("vertex", vertexId);
                    }}
                  />
                  <span>
                    Vértice {vertex.index + 1} [{vertex.position
                      .map((n) => Math.round(n * 100) / 100)
                      .join(", ")}]
                  </span>
                </label>
              </li>
            {/if}
          {/each}
        </ul>
      </details>

      <div class="operator-group">
        <p class="field">
          <label for="mesh-extrude-distance">Distância de extrusão</label>
          <input
            id="mesh-extrude-distance"
            type="text"
            inputmode="decimal"
            bind:value={extrudeDistanceText}
            disabled={!availability.editMesh.enabled}
          />
        </p>
        <div class="actions-row">
          <button type="button" disabled={!availability.editMesh.enabled} onclick={handleExtrude}>
            Extrudir faces
          </button>
          <button
            type="button"
            disabled={!availability.editMesh.enabled}
            onclick={handleSplitFirstFace}
          >
            Dividir face
          </button>
        </div>
      </div>

      <div class="operator-group">
        <p class="field">
          <label for="mesh-inset-offset">Offset de inset</label>
          <input
            id="mesh-inset-offset"
            type="text"
            inputmode="decimal"
            bind:value={insetOffsetText}
            disabled={!availability.editMesh.enabled}
          />
        </p>
        <p class="field">
          <label for="mesh-inset-mode">Modo de inset</label>
          <select
            id="mesh-inset-mode"
            bind:value={insetMode}
            disabled={!availability.editMesh.enabled}
          >
            <option value="region">Região contígua</option>
            <option value="individual">Por face individual</option>
          </select>
        </p>
        <div class="actions-row">
          <button type="button" disabled={!availability.editMesh.enabled} onclick={handleInset}>
            Inset faces
          </button>
        </div>
      </div>

      <div class="operator-group">
        <p class="field">
          <label for="mesh-bevel-width">Largura do chanfro (Bevel)</label>
          <input
            id="mesh-bevel-width"
            type="text"
            inputmode="decimal"
            bind:value={bevelWidthText}
            disabled={!availability.editMesh.enabled}
          />
        </p>
        <p class="field">
          <label for="mesh-bevel-segments">Segmentos do chanfro (1–4)</label>
          <input
            id="mesh-bevel-segments"
            type="text"
            inputmode="numeric"
            bind:value={bevelSegmentsText}
            disabled={!availability.editMesh.enabled}
          />
        </p>
        <div class="actions-row">
          <button type="button" disabled={!availability.editMesh.enabled} onclick={handleBevel}>
            Aplicar Bevel
          </button>
        </div>
      </div>

      <div class="operator-group">
        <p class="field">
          <label for="mesh-loopcut-ratio">Proporção do Loop Cut (0–1)</label>
          <input
            id="mesh-loopcut-ratio"
            type="text"
            inputmode="decimal"
            bind:value={loopCutRatioText}
            disabled={!availability.editMesh.enabled}
          />
        </p>
        <div class="actions-row">
          <button type="button" disabled={!availability.editMesh.enabled} onclick={handleLoopCut}>
            Aplicar Loop Cut
          </button>
        </div>
      </div>

      <div class="operator-group">
        <p class="hint">
          Bridge: Laço 1 ({bridgeLoop1Ids.length} aresta(s)) · Laço 2 ({bridgeLoop2Ids.length}
          aresta(s))
        </p>
        <div class="actions-row">
          <button
            type="button"
            disabled={!availability.editMesh.enabled}
            onclick={() => {
              bridgeLoop1Ids = [...selectedEdgeIds];
            }}
          >
            Fixar Laço 1
          </button>
          <button
            type="button"
            disabled={!availability.editMesh.enabled}
            onclick={() => {
              bridgeLoop2Ids = [...selectedEdgeIds];
            }}
          >
            Fixar Laço 2
          </button>
          <button
            type="button"
            disabled={!availability.editMesh.enabled}
            onclick={detectOpenBoundaryLoops}
          >
            Detectar bordas abertas
          </button>
        </div>
        <p class="field">
          <label for="mesh-bridge-twist">Twist de Bridge</label>
          <input
            id="mesh-bridge-twist"
            type="text"
            inputmode="numeric"
            bind:value={bridgeTwistText}
            disabled={!availability.editMesh.enabled}
          />
        </p>
        <div class="actions-row">
          <button type="button" disabled={!availability.editMesh.enabled} onclick={handleBridge}>
            Criar ponte (Bridge)
          </button>
        </div>
      </div>

      <div class="operator-group">
        <p class="field">
          <label for="mesh-merge-mode">Modo de mesclagem</label>
          <select
            id="mesh-merge-mode"
            bind:value={mergeMode}
            disabled={!availability.editMesh.enabled}
          >
            <option value="center">Centro</option>
            <option value="first">Primeiro selecionado</option>
            <option value="last">Último selecionado</option>
            <option value="byDistance">Por distância</option>
          </select>
        </p>
        {#if mergeMode === "byDistance"}
          <p class="field">
            <label for="mesh-merge-tolerance">Tolerância de distância</label>
            <input
              id="mesh-merge-tolerance"
              type="text"
              inputmode="decimal"
              bind:value={mergeToleranceText}
              disabled={!availability.editMesh.enabled}
            />
          </p>
        {/if}
        <label class="checkbox-label" for="mesh-merge-remove-degenerates">
          <input
            id="mesh-merge-remove-degenerates"
            type="checkbox"
            bind:checked={removeDegenerateFaces}
            disabled={!availability.editMesh.enabled}
          />
          <span>Remover faces degeneradas explicitamente</span>
        </label>
        <div class="actions-row">
          <button type="button" disabled={!availability.editMesh.enabled} onclick={handleMerge}>
            Mesclar vértices
          </button>
          <button
            type="button"
            disabled={!availability.editMesh.enabled}
            onclick={handleDeleteFaces}
          >
            Excluir faces selecionadas
          </button>
          <button
            type="button"
            disabled={!availability.editMesh.enabled}
            onclick={handleDeleteVertices}
          >
            Excluir vértices selecionados
          </button>
        </div>
      </div>
    {/if}

    {#if actionError !== null}
      <p class="error" role="alert">{actionError}</p>
    {/if}
  {/if}

  <details class="operator-group">
    <summary>Snap e Plano de Trabalho</summary>
    <label class="checkbox-label" for="snap-enabled-toggle">
      <input
        id="snap-enabled-toggle"
        type="checkbox"
        checked={uiState.snap.enabled}
        disabled={uiState.busy}
        onchange={(event) => {
          controller.configureSnap({ enabled: event.currentTarget.checked });
        }}
      />
      <span>Snap ativo</span>
    </label>
    <p class="field">
      <label for="snap-grid-step">Passo da grade</label>
      <input id="snap-grid-step" type="text" inputmode="decimal" bind:value={gridStepText} />
    </p>
    <div class="actions-row">
      <button type="button" disabled={uiState.busy} onclick={applyGridStep}>
        Aplicar passo da grade
      </button>
    </div>
    <p class="field">
      <label for="snap-angle-step">Passo angular (graus)</label>
      <select
        id="snap-angle-step"
        value={String(uiState.snap.angleStepDegrees)}
        disabled={uiState.busy}
        onchange={(event) => {
          const parsed = Number(event.currentTarget.value);
          const match = ANGLE_PRESETS.find((preset) => preset === parsed);
          if (match !== undefined) {
            controller.configureSnap({ angleStepDegrees: match });
          }
        }}
      >
        {#each ANGLE_PRESETS as angle (angle)}
          <option value={String(angle)}>{angle}°</option>
        {/each}
      </select>
    </p>
    <fieldset class="snap-modes">
      <legend>Alvos de snap</legend>
      {#each SNAP_MODES as mode (mode.id)}
        <label class="checkbox-label">
          <input
            type="checkbox"
            checked={uiState.snap.modes.includes(mode.id)}
            disabled={uiState.busy}
            onchange={() => {
              toggleSnapMode(mode.id);
            }}
          />
          <span>{mode.label}</span>
        </label>
      {/each}
    </fieldset>
    <p class="field">
      <label for="workplane-preset">Plano de trabalho</label>
      <select
        id="workplane-preset"
        value={uiState.workplane.preset}
        disabled={uiState.busy}
        onchange={(event) => {
          const value = event.currentTarget.value as WorkplanePresetView;
          if (value !== "custom") {
            controller.setWorkplane({ preset: value });
          }
        }}
      >
        <option value="worldXZ">World XZ (Chão)</option>
        <option value="worldXY">World XY (Frontal)</option>
        <option value="worldYZ">World YZ (Lateral)</option>
        <option value="custom">Customizado</option>
      </select>
    </p>
    <p class="field">
      <label for="workplane-origin">Origem do plano (x, y, z)</label>
      <input id="workplane-origin" type="text" bind:value={workplaneOriginText} />
    </p>
    <p class="field">
      <label for="workplane-normal">Normal do plano (x, y, z)</label>
      <input id="workplane-normal" type="text" bind:value={workplaneNormalText} />
    </p>
    <div class="actions-row">
      <button type="button" disabled={uiState.busy} onclick={applyCustomWorkplane}>
        Aplicar plano customizado
      </button>
    </div>
  </details>
</section>

<style>
  .hint {
    margin: 0;
    color: #5c564c;
    font-size: 0.875rem;
  }

  .meta {
    margin: 0 0 0.75rem;
    font-size: 0.875rem;
  }

  .meta dt {
    font-weight: 600;
    margin-top: 0.25rem;
  }

  .meta dd {
    margin: 0.125rem 0 0;
  }

  .actions-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }

  .actions-row button[aria-pressed="true"] {
    border-width: 2px;
    background: #e4e9f2;
    font-weight: 700;
    text-decoration: underline;
  }

  .field-label {
    margin: 0 0 0.375rem;
    font-weight: 600;
    font-size: 0.875rem;
  }

  details {
    margin-bottom: 0.75rem;
  }

  summary {
    cursor: pointer;
    font-weight: 600;
    min-height: 2.75rem;
    display: flex;
    align-items: center;
  }

  .element-list {
    list-style: none;
    padding: 0;
    margin: 0.25rem 0 0;
    max-height: 11rem;
    overflow-y: auto;
    border: 1px solid #c9c2b4;
    border-radius: 0.375rem;
    padding-inline: 0.5rem;
  }

  .checkbox-label {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 2.75rem;
    font-size: 0.875rem;
    cursor: pointer;
  }

  .checkbox-label input[type="checkbox"] {
    width: 1.25rem;
    height: 1.25rem;
    min-height: 1.25rem;
    flex: 0 0 auto;
    margin: 0;
  }

  .operator-group {
    border-top: 1px solid #c9c2b4;
    padding-top: 0.625rem;
    margin-top: 0.625rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    margin: 0 0 0.5rem;
  }

  .snap-modes {
    border: 1px solid #c9c2b4;
    border-radius: 0.375rem;
    margin: 0 0 0.5rem;
    padding: 0.375rem 0.625rem;
  }

  .error {
    color: #8a1f1f;
    font-size: 0.875rem;
    font-weight: 600;
    margin: 0.5rem 0 0;
  }
</style>
