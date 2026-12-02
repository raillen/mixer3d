<script lang="ts">
  import { getAvailability, type EditorController, type EditorUiState } from "./editor-controller";

  const { controller, uiState }: { controller: EditorController; uiState: EditorUiState } =
    $props();

  let cubeName = $state("Cubo");
  let cubeNameError = $state("");

  const availability = $derived(getAvailability(uiState));

  function handleCreateCube(event: SubmitEvent): void {
    event.preventDefault();
    const trimmed = cubeName.trim();
    if (trimmed.length === 0 || trimmed.length > 128) {
      cubeNameError = "Nome obrigatório, de 1 a 128 caracteres.";
      return;
    }
    cubeNameError = "";
    controller.createCube(trimmed);
  }
</script>

<section aria-labelledby="outliner-heading">
  <h2 id="outliner-heading">Objetos (outliner)</h2>
  <form onsubmit={handleCreateCube}>
    <p class="field">
      <label for="cube-name">Nome do novo cubo</label>
      <input
        id="cube-name"
        bind:value={cubeName}
        maxlength={128}
        required
        disabled={!availability.createCube.enabled}
        aria-invalid={cubeNameError.length > 0}
        aria-describedby={cubeNameError.length > 0 ? "cube-name-error" : undefined}
      />
      {#if cubeNameError.length > 0}
        <span id="cube-name-error" class="error">{cubeNameError}</span>
      {/if}
    </p>
    <button type="submit" disabled={!availability.createCube.enabled}>Criar cubo</button>
    <p class="hint">Cubo 1×1×1 na origem; ajuste pelo transform numérico.</p>
  </form>
  {#if uiState.objects.length === 0}
    <p>Nenhum objeto no projeto.</p>
  {:else}
    <ul class="outliner">
      {#each uiState.objects as object (object.identifier)}
        {@const selected = uiState.selection.objectIdentifiers.includes(object.identifier)}
        <li>
          <button
            type="button"
            class="outliner-item"
            class:selected
            aria-pressed={selected}
            onclick={() => {
              controller.selectObject(object.identifier);
            }}
          >
            {object.name}
            {#if selected}<span class="marker">— selecionado</span>{/if}
            {#if object.locked}<span class="marker">— bloqueado</span>{/if}
            {#if !object.visible}<span class="marker">— oculto</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
    <button
      type="button"
      onclick={() => {
        controller.clearSelection();
      }}
      disabled={uiState.selection.objectIdentifiers.length === 0 || uiState.busy}
    >
      Limpar seleção
    </button>
  {/if}
</section>

<style>
  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0 0 0.5rem;
  }

  .error {
    color: #8a1f1f;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .hint {
    margin: 0.5rem 0 1rem;
    color: #5c564c;
    font-size: 0.875rem;
  }

  .outliner {
    list-style: none;
    margin: 0 0 0.75rem;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .outliner-item {
    width: 100%;
    text-align: left;
  }

  .outliner-item.selected {
    border-width: 2px;
    background: #e4e9f2;
    font-weight: 700;
  }

  .marker {
    font-weight: 400;
    color: #3d3932;
  }
</style>
