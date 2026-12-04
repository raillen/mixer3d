<script lang="ts">
  import { getAvailability, type EditorController, type EditorUiState } from "./editor-controller";
  import type { TransformView } from "./editor-read-model";

  const { controller, uiState }: { controller: EditorController; uiState: EditorUiState } =
    $props();

  interface FieldDefinition {
    readonly id: string;
    readonly label: string;
  }

  const TRANSLATION_FIELDS: readonly FieldDefinition[] = [
    { id: "transform-translation-x", label: "Translação X" },
    { id: "transform-translation-y", label: "Translação Y" },
    { id: "transform-translation-z", label: "Translação Z" },
  ];
  const ROTATION_FIELDS: readonly FieldDefinition[] = [
    { id: "transform-rotation-x", label: "Rotação X" },
    { id: "transform-rotation-y", label: "Rotação Y" },
    { id: "transform-rotation-z", label: "Rotação Z" },
    { id: "transform-rotation-w", label: "Rotação W" },
  ];
  const SCALE_FIELDS: readonly FieldDefinition[] = [
    { id: "transform-scale-x", label: "Escala X" },
    { id: "transform-scale-y", label: "Escala Y" },
    { id: "transform-scale-z", label: "Escala Z" },
  ];

  const activeObject = $derived(
    uiState.objects.find(
      (object) => object.identifier === uiState.selection.activeObjectIdentifier,
    ) ?? null,
  );
  const availability = $derived(getAvailability(uiState));

  function authoredValues(object: typeof activeObject): string[] {
    if (object === null) {
      return Array.from({ length: 10 }, () => "0");
    }
    return [
      ...object.transform.translation,
      ...object.transform.rotation,
      ...object.transform.scale,
    ].map(String);
  }

  let draftValues: string[] = $state(authoredValues(null));
  let fieldErrors: (string | null)[] = $state(Array.from({ length: 10 }, () => null));
  let draftKey = "";

  // Draft separado do valor autoral: re-sync só quando o objeto ativo ou a revisão muda.
  $effect(() => {
    const key = activeObject === null ? "none" : `${activeObject.identifier}:${uiState.revision}`;
    if (key !== draftKey) {
      draftKey = key;
      draftValues = authoredValues(activeObject);
      fieldErrors = Array.from({ length: 10 }, () => null);
    }
  });

  function resetDrafts(): void {
    draftValues = authoredValues(activeObject);
    fieldErrors = Array.from({ length: 10 }, () => null);
  }

  function handleFieldKeydown(event: KeyboardEvent, index: number): void {
    if (event.key === "Escape") {
      event.preventDefault();
      draftValues[index] = authoredValues(activeObject)[index] ?? "0";
      fieldErrors[index] = null;
    }
  }

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    if (activeObject === null || !availability.applyTransform.enabled) {
      return;
    }
    const numbers: number[] = [];
    let firstInvalid: number | null = null;
    for (const [index, text] of draftValues.entries()) {
      const trimmed = text.trim();
      const parsed = Number(trimmed);
      if (trimmed.length === 0 || !Number.isFinite(parsed)) {
        fieldErrors[index] = "Valor numérico finito obrigatório.";
        firstInvalid ??= index;
      } else {
        fieldErrors[index] = null;
        numbers.push(parsed);
      }
    }
    if (firstInvalid !== null) {
      return;
    }
    // Limites de autoria e norma do quaternion são autoridade do dispatcher/engine;
    // rejeição vira diagnóstico visível, sem duplicar regra de negócio na UI.
    const transform: TransformView = {
      translation: [numbers[0] ?? 0, numbers[1] ?? 0, numbers[2] ?? 0],
      rotation: [numbers[3] ?? 0, numbers[4] ?? 0, numbers[5] ?? 0, numbers[6] ?? 1],
      scale: [numbers[7] ?? 1, numbers[8] ?? 1, numbers[9] ?? 1],
    };
    controller.applyTransform(activeObject.identifier, transform);
  }

  function round(value: number): number {
    return Math.round(value * 1000) / 1000;
  }

  function formatSize(size: readonly number[]): string {
    return size.map(round).join(" × ");
  }

  function formatBounds(bounds: {
    minimum: readonly number[];
    maximum: readonly number[];
  }): string {
    return `[${bounds.minimum.join(", ")}] … [${bounds.maximum.join(", ")}]`;
  }
</script>

<section aria-labelledby="transform-heading">
  <h2 id="transform-heading">Transform numérico</h2>
  {#if activeObject === null}
    <p>{availability.applyTransform.reason}</p>
  {:else}
    <p class="hint">
      Objeto ativo: <strong>{activeObject.name}</strong>. Rotação é o quaternion unitário [x, y, z,
      w]; identidade [0, 0, 0, 1]. Enter aplica; Escape restaura o campo.
    </p>
    <form onsubmit={handleSubmit}>
      <fieldset>
        <legend>Translação</legend>
        {#each TRANSLATION_FIELDS as field, index (field.id)}
          <p class="field">
            <label for={field.id}>{field.label}</label>
            <input
              id={field.id}
              type="text"
              inputmode="decimal"
              bind:value={draftValues[index]}
              onkeydown={(event) => {
                handleFieldKeydown(event, index);
              }}
              aria-invalid={fieldErrors[index] !== null}
              aria-describedby={fieldErrors[index] !== null ? `${field.id}-error` : undefined}
            />
            {#if fieldErrors[index] !== null}
              <span id="{field.id}-error" class="error">{fieldErrors[index]}</span>
            {/if}
          </p>
        {/each}
      </fieldset>
      <fieldset>
        <legend>Rotação (quaternion)</legend>
        {#each ROTATION_FIELDS as field, index (field.id)}
          <p class="field">
            <label for={field.id}>{field.label}</label>
            <input
              id={field.id}
              type="text"
              inputmode="decimal"
              bind:value={draftValues[index + 3]}
              onkeydown={(event) => {
                handleFieldKeydown(event, index + 3);
              }}
              aria-invalid={fieldErrors[index + 3] !== null}
              aria-describedby={fieldErrors[index + 3] !== null ? `${field.id}-error` : undefined}
            />
            {#if fieldErrors[index + 3] !== null}
              <span id="{field.id}-error" class="error">{fieldErrors[index + 3]}</span>
            {/if}
          </p>
        {/each}
      </fieldset>
      <fieldset>
        <legend>Escala</legend>
        {#each SCALE_FIELDS as field, index (field.id)}
          <p class="field">
            <label for={field.id}>{field.label}</label>
            <input
              id={field.id}
              type="text"
              inputmode="decimal"
              bind:value={draftValues[index + 7]}
              onkeydown={(event) => {
                handleFieldKeydown(event, index + 7);
              }}
              aria-invalid={fieldErrors[index + 7] !== null}
              aria-describedby={fieldErrors[index + 7] !== null ? `${field.id}-error` : undefined}
            />
            {#if fieldErrors[index + 7] !== null}
              <span id="{field.id}-error" class="error">{fieldErrors[index + 7]}</span>
            {/if}
          </p>
        {/each}
      </fieldset>
      <div class="transform-actions">
        <button type="submit" disabled={!availability.applyTransform.enabled}>
          Aplicar transform
        </button>
        <button type="button" onclick={resetDrafts}>Restaurar valores</button>
      </div>
    </form>
    <dl class="core-readout">
      <dt>Bounds world (núcleo)</dt>
      <dd>{formatBounds(activeObject.worldBounds)}</dd>
      <dt>Topologia avaliada</dt>
      <dd>
        {activeObject.topology.vertexCount} vértices · {activeObject.topology.edgeCount} arestas ·
        {activeObject.topology.faceCount} faces · {activeObject.topology.triangleCount} triângulos
      </dd>
    </dl>
  {/if}
  {#if uiState.measurement !== null}
    <h3>Medidas</h3>
    <dl>
      <dt>Tamanho local ({uiState.measurement.units})</dt>
      <dd>{formatSize(uiState.measurement.localSize)}</dd>
      <dt>Caixa world alinhada aos eixos</dt>
      <dd>{formatSize(uiState.measurement.worldSize)}</dd>
      {#if uiState.measurement.separation !== null}
        <dt>Distância entre origens (ativo → outro)</dt>
        <dd>
          {round(uiState.measurement.separation.distance)}
          (Δ {uiState.measurement.separation.delta.map(round).join(", ")})
        </dd>
      {/if}
    </dl>
    <p class="hint">Exatas para a representação poligonal avaliada.</p>
  {/if}
</section>

<style>
  .hint {
    margin: 0 0 0.75rem;
    color: #5c564c;
    font-size: 0.875rem;
  }

  fieldset {
    border: 1px solid #c9c2b4;
    border-radius: 0.375rem;
    margin: 0 0 0.75rem;
    padding: 0.5rem 0.75rem;
  }

  legend {
    font-weight: 600;
    padding: 0 0.25rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    margin: 0 0 0.5rem;
  }

  .error {
    color: #8a1f1f;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .transform-actions {
    display: flex;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .core-readout {
    margin: 0.75rem 0 0;
    font-size: 0.875rem;
  }

  .core-readout dt {
    font-weight: 600;
    margin-top: 0.375rem;
  }

  .core-readout dd {
    margin: 0.125rem 0 0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    overflow-wrap: anywhere;
  }
</style>
