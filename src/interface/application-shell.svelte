<script lang="ts">
  import { onMount } from "svelte";
  import { readable } from "svelte/store";
  import type { CommandRegistry } from "../application/commands/command-registry";
  import { getAvailability, type EditorController } from "./editor-controller";
  import DiagnosticsPanel from "./diagnostics-panel.svelte";
  import MeshPanel from "./mesh-panel.svelte";
  import OutlinerPanel from "./outliner-panel.svelte";
  import ProjectDialog from "./project-dialog.svelte";
  import TransformPanel from "./transform-panel.svelte";
  import ViewportPanel from "./viewport-panel.svelte";

  const { controller, registry }: { controller: EditorController; registry: CommandRegistry } =
    $props();

  const ui = $derived(readable(controller.getState(), (set) => controller.subscribe(set)));

  let dialogElement: HTMLDialogElement | undefined = $state();

  const disabledReasons = $derived([
    ...new Set(
      Object.values(getAvailability($ui))
        .filter((availability) => !availability.enabled)
        .map((availability) => availability.reason),
    ),
  ]);

  function handleKeydown(event: KeyboardEvent): void {
    const target = event.target;
    const isTyping =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable);
    if (isTyping || dialogElement?.open === true || !(event.ctrlKey || event.metaKey)) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) {
        controller.redo();
      } else {
        controller.undo();
      }
    } else if (key === "y") {
      event.preventDefault();
      controller.redo();
    } else if (key === "s") {
      event.preventDefault();
      void controller.saveProject();
    }
  }

  onMount(() => {
    window.addEventListener("keydown", handleKeydown);
    return () => {
      window.removeEventListener("keydown", handleKeydown);
    };
  });
</script>

<header>
  <h1>Mixer3D</h1>
  <p class="project-line">
    {#if $ui.document !== null}
      <strong>{$ui.document.name}</strong>
      · revisão {$ui.revision} ·
      {#if $ui.document.dirty}
        <span class="dirty">não salvo</span>
      {:else}
        <span>salvo</span>
      {/if}
      {#if $ui.lastSaveDurability === "downloadInitiated"}
        <span class="dirty">— último save foi download não confirmado</span>
      {/if}
    {:else}
      Nenhum projeto aberto
    {/if}
  </p>
  <nav aria-label="Ações do projeto">
    <button
      type="button"
      onclick={() => {
        dialogElement?.showModal();
      }}
      disabled={$ui.busy}
    >
      Novo projeto…
    </button>
    <button type="button" onclick={() => void controller.openProject()} disabled={$ui.busy}>
      Abrir…
    </button>
    <button
      type="button"
      onclick={() => void controller.saveProject()}
      disabled={$ui.document === null || $ui.busy}
      aria-keyshortcuts="Control+S"
    >
      Salvar
    </button>
    <button
      type="button"
      onclick={() => {
        controller.undo();
      }}
      disabled={!$ui.history.canUndo || $ui.busy}
      aria-keyshortcuts="Control+Z"
    >
      Desfazer
    </button>
    <button
      type="button"
      onclick={() => {
        controller.redo();
      }}
      disabled={!$ui.history.canRedo || $ui.busy}
      aria-keyshortcuts="Control+Shift+Z Control+Y"
    >
      Refazer
    </button>
  </nav>
  {#if disabledReasons.length > 0}
    <ul class="hints" aria-label="Motivos de ações indisponíveis">
      {#each disabledReasons as reason (reason)}
        <li>{reason}</li>
      {/each}
    </ul>
  {/if}
</header>

<main>
  <ViewportPanel {controller} uiState={$ui} />
  <div class="panels">
    <OutlinerPanel {controller} uiState={$ui} />
    <TransformPanel {controller} uiState={$ui} />
    <MeshPanel {controller} uiState={$ui} />
    <DiagnosticsPanel {controller} uiState={$ui} {registry} />
  </div>
</main>

<ProjectDialog
  {controller}
  onDialogReady={(element: HTMLDialogElement) => {
    dialogElement = element;
  }}
/>

<footer>
  <p>
    v0.4: viewport navegável, primitivas, seleção, gizmos, clay, medidas e malha editável half-edge
    (extrude, inset, merge, delete, splitFace e Geometry Doctor) pelo mesmo dispatcher do CLI/MCP.
  </p>
</footer>

<style>
  :global(body) {
    margin: 0;
    background: #f4f1ea;
    color: #1f1d1a;
    font-family:
      system-ui,
      -apple-system,
      "Segoe UI",
      sans-serif;
    line-height: 1.5;
  }

  :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
  }

  /* Foco visível forte, independente de cor do componente (WCAG 2.4.7/2.4.13). */
  :global(:focus-visible) {
    outline: 3px solid #1f1d1a;
    outline-offset: 2px;
  }

  :global(button) {
    min-height: 2.75rem;
    padding: 0.375rem 0.875rem;
    border: 1px solid #1f1d1a;
    border-radius: 0.375rem;
    background: #ffffff;
    color: #1f1d1a;
    font: inherit;
    cursor: pointer;
  }

  :global(button:disabled) {
    cursor: not-allowed;
    background: #e8e4da;
    color: #5c564c;
    border-color: #8a8478;
  }

  :global(input),
  :global(select) {
    min-height: 2.75rem;
    padding: 0.375rem 0.5rem;
    border: 1px solid #1f1d1a;
    border-radius: 0.375rem;
    background: #ffffff;
    color: #1f1d1a;
    font: inherit;
  }

  :global(input:disabled),
  :global(select:disabled) {
    background: #e8e4da;
    color: #5c564c;
  }

  /* Reduced motion: nenhuma animação essencial existe; o reset garante comportamento estático. */
  @media (prefers-reduced-motion: reduce) {
    :global(*),
    :global(*::before),
    :global(*::after) {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
      scroll-behavior: auto !important;
    }
  }

  header,
  main,
  footer {
    max-width: 80rem;
    margin: 0 auto;
    padding: 1rem 1.5rem;
  }

  h1 {
    margin: 0;
    font-size: 1.75rem;
    line-height: 1.2;
  }

  .project-line {
    margin: 0.25rem 0 0.75rem;
    overflow-wrap: anywhere;
  }

  .dirty {
    font-weight: 700;
  }

  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .hints {
    margin: 0.5rem 0 0;
    padding-left: 1.25rem;
    color: #5c564c;
    font-size: 0.875rem;
  }

  main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(18rem, 24rem);
    gap: 1.5rem;
    align-items: start;
  }

  /* Reflow em coluna única sob zoom/telas estreitas (WCAG 1.4.10). */
  @media (max-width: 64rem) {
    main {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .panels {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    min-width: 0;
  }

  .panels > :global(section) {
    border: 1px solid #c9c2b4;
    border-radius: 0.5rem;
    padding: 1rem;
    background: #fbfaf7;
  }

  main :global(h2) {
    margin: 0 0 0.75rem;
    font-size: 1.125rem;
  }

  footer {
    border-top: 1px solid #c9c2b4;
    color: #5c564c;
    font-size: 0.875rem;
    margin-top: 1rem;
  }
</style>
