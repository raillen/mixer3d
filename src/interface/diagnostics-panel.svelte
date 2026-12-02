<script lang="ts">
  import type { CommandRegistry } from "../application/commands/command-registry";
  import type { EditorUiState } from "./editor-controller";

  const { uiState, registry }: { uiState: EditorUiState; registry: CommandRegistry } = $props();

  const availableCommands = $derived(registry.listAvailable());
</script>

<section aria-labelledby="diagnostics-heading">
  <h2 id="diagnostics-heading">Status e diagnósticos</h2>
  <p role="status" aria-live="polite" class="status">{uiState.statusMessage}</p>
  {#if uiState.diagnostics.length > 0}
    <ul class="diagnostics">
      {#each uiState.diagnostics as diagnostic, index (index)}
        <li>
          <strong>[{diagnostic.severity}] {diagnostic.code}</strong>
          — {diagnostic.message}
          {#if diagnostic.fieldPath !== undefined}
            <code>({diagnostic.fieldPath})</code>
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <p class="hint">Sem diagnósticos.</p>
  {/if}
  <details>
    <summary>Comandos disponíveis ({availableCommands.length})</summary>
    <ul class="commands">
      {#each availableCommands as command (command.descriptor.identifier)}
        <li><code>{command.descriptor.identifier}</code> — {command.descriptor.title}</li>
      {/each}
    </ul>
  </details>
</section>

<style>
  .status {
    font-weight: 600;
    margin: 0 0 0.75rem;
  }

  .hint {
    color: #5c564c;
    font-size: 0.875rem;
    margin: 0 0 0.75rem;
  }

  .diagnostics {
    margin: 0 0 0.75rem;
    padding-left: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .commands {
    margin: 0.5rem 0 0;
    padding-left: 1.25rem;
    font-size: 0.875rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  summary {
    cursor: pointer;
    font-weight: 600;
    min-height: 2.75rem;
    display: flex;
    align-items: center;
  }
</style>
