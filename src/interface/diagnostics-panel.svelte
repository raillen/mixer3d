<script lang="ts">
  import type { CommandRegistry } from "../application/commands/command-registry";
  import type { EditorController, EditorUiState } from "./editor-controller";

  const {
    controller,
    uiState,
    registry,
  }: {
    controller: EditorController;
    uiState: EditorUiState;
    registry: CommandRegistry;
  } = $props();

  const availableCommands = $derived(registry.listAvailable());
</script>

<section aria-labelledby="diagnostics-heading">
  <h2 id="diagnostics-heading">Status e diagnósticos</h2>
  <p role="status" aria-live="polite" class="status">{uiState.statusMessage}</p>
  {#if uiState.diagnostics.length > 0}
    <ul class="diagnostics">
      {#each uiState.diagnostics as diagnostic, index (index)}
        <li>
          <div class="diagnostic-body">
            <strong>[{diagnostic.severity}] {diagnostic.code}</strong>
            — {diagnostic.message}
            {#if diagnostic.fieldPath !== undefined && diagnostic.fieldPath.length > 0}
              <code>({diagnostic.fieldPath})</code>
            {/if}
            {#if diagnostic.relatedIdentifiers.length > 0}
              <span class="related">
                · alvos: <code>{diagnostic.relatedIdentifiers.join(", ")}</code>
              </span>
            {/if}
            {#if diagnostic.remediationCommandIdentifier !== undefined}
              <span class="remediation">
                · ação sugerida: <code>{diagnostic.remediationCommandIdentifier}</code>
              </span>
            {/if}
          </div>
          {#if diagnostic.relatedIdentifiers.length > 0 || diagnostic.remediationCommandIdentifier !== undefined}
            <div class="diagnostic-actions">
              {#if diagnostic.relatedIdentifiers.length > 0}
                <button
                  type="button"
                  disabled={uiState.busy}
                  onclick={() => {
                    controller.frameIdentifiers(diagnostic.relatedIdentifiers);
                  }}
                >
                  Enquadrar alvo
                </button>
              {/if}
              {#if diagnostic.remediationCommandIdentifier !== undefined}
                <button
                  type="button"
                  disabled={uiState.busy}
                  onclick={() => {
                    controller.remediateDiagnostic(diagnostic);
                  }}
                >
                  Corrigir
                </button>
              {/if}
            </div>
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
    gap: 0.5rem;
  }

  .diagnostic-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin-top: 0.375rem;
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
