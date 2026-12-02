<script lang="ts">
  import { onMount } from "svelte";
  import type { EditorController } from "./editor-controller";

  const {
    controller,
    onDialogReady,
  }: {
    controller: EditorController;
    onDialogReady: (element: HTMLDialogElement) => void;
  } = $props();

  let dialogElement: HTMLDialogElement | undefined = $state();

  onMount(() => {
    if (dialogElement !== undefined) {
      onDialogReady(dialogElement);
    }
  });

  let name = $state("Projeto sem título");
  let units = $state<"meters" | "generic">("meters");
  let nameError = $state("");

  function handleSubmit(event: SubmitEvent): void {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 128) {
      nameError = "Nome obrigatório, de 1 a 128 caracteres.";
      return;
    }
    nameError = "";
    dialogElement?.close();
    controller.createProject(trimmed, units);
  }

  function handleCancel(): void {
    nameError = "";
    dialogElement?.close();
  }
</script>

<!-- dialog nativo: showModal prende o foco, Escape cancela e o foco volta ao invocador. -->
<dialog bind:this={dialogElement} aria-labelledby="new-project-title">
  <form onsubmit={handleSubmit}>
    <h2 id="new-project-title">Novo projeto</h2>
    <p class="field">
      <label for="project-name">Nome do projeto</label>
      <input
        id="project-name"
        bind:value={name}
        maxlength={128}
        required
        aria-invalid={nameError.length > 0}
        aria-describedby={nameError.length > 0 ? "project-name-error" : undefined}
      />
      {#if nameError.length > 0}
        <span id="project-name-error" class="error">{nameError}</span>
      {/if}
    </p>
    <p class="field">
      <label for="project-units">Unidades</label>
      <select id="project-units" bind:value={units}>
        <option value="meters">Metros</option>
        <option value="generic">Genéricas</option>
      </select>
    </p>
    <div class="dialog-actions">
      <button type="button" onclick={handleCancel}>Cancelar</button>
      <button type="submit">Criar projeto</button>
    </div>
  </form>
</dialog>

<style>
  dialog {
    border: 1px solid #1f1d1a;
    border-radius: 0.5rem;
    padding: 1.5rem;
    max-width: min(28rem, 90vw);
    background: #f4f1ea;
    color: #1f1d1a;
  }

  dialog::backdrop {
    background: rgb(31 29 26 / 0.5);
  }

  h2 {
    margin: 0 0 1rem;
    font-size: 1.25rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0 0 1rem;
  }

  .error {
    color: #8a1f1f;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .dialog-actions {
    display: flex;
    gap: 0.75rem;
    justify-content: flex-end;
  }
</style>
