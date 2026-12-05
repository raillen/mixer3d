<script lang="ts">
  import { onMount } from "svelte";
  import type { ViewportShading, ViewportTool } from "../editor/sessions/editor-session";
  import { lookFrom, type ViewDirection } from "../engine/mathematics/camera";
  import { createViewportRenderer, type ViewportRenderer } from "../rendering/viewport-renderer";
  import type { EditorController, EditorUiState } from "./editor-controller";
  import { buildSubObjectOverlay } from "./sub-object-projection";

  const { controller, uiState }: { controller: EditorController; uiState: EditorUiState } =
    $props();

  const TOOLS: readonly { id: ViewportTool; label: string; key: string }[] = [
    { id: "select", label: "Selecionar", key: "W" },
    { id: "translate", label: "Mover", key: "G" },
    { id: "rotate", label: "Girar", key: "R" },
    { id: "scale", label: "Escalar", key: "S" },
  ];
  const VIEWS: readonly { direction: ViewDirection; label: string; key: string }[] = [
    { direction: "front", label: "Frente", key: "1" },
    { direction: "right", label: "Direita", key: "3" },
    { direction: "top", label: "Topo", key: "7" },
  ];
  const SHADINGS: readonly ViewportShading[] = ["solid", "clay", "wireframe"];
  const ZOOM_STEP = 1.2;

  let canvasElement: HTMLCanvasElement | undefined = $state();
  let viewport: ViewportRenderer | undefined = $state();
  let detail = $state("Verificando WebGL 2…");
  let unsupported = $state(false);

  const view = $derived(uiState.view);
  const activeObject = $derived(
    uiState.objects.find(
      (object) => object.identifier === uiState.selection.activeObjectIdentifier,
    ) ?? null,
  );
  const subObjectOverlay = $derived(
    buildSubObjectOverlay(
      activeObject,
      uiState.activeMeshTopology,
      uiState.subObjectDomain,
      uiState.selectedSubElementIdentifiers,
    ),
  );
  const description = $derived(
    `Viewport 3D: ${uiState.objects.length} objeto(s). ` +
      (activeObject === null
        ? "Nenhum objeto selecionado."
        : `Ativo: ${activeObject.name}. Bounds world do núcleo: mínimo [${activeObject.worldBounds.minimum.join(", ")}], máximo [${activeObject.worldBounds.maximum.join(", ")}].`),
  );

  // Renderer derivado: sync a cada projeção nova; o cache interno evita recriação irrelevante.
  $effect(() => {
    viewport?.sync(
      {
        documentIdentifier: uiState.document?.documentIdentifier ?? null,
        revision: uiState.revision ?? 0,
        objects: uiState.objects,
        selectedIdentifiers: uiState.selection.objectIdentifiers,
        activeIdentifier:
          activeObject !== null && !activeObject.locked ? activeObject.identifier : null,
        shading: view.shading,
        subObjectOverlay,
        workplane: {
          origin: uiState.workplane.origin,
          right: uiState.workplane.right,
          normal: uiState.workplane.normal,
        },
      },
      view.camera,
      view.tool,
      {
        enabled: uiState.snap.enabled,
        gridStep: uiState.snap.gridStep,
        angleStepDegrees: uiState.snap.angleStepDegrees,
      },
    );
  });

  function lookAt(direction: ViewDirection): void {
    controller.setView({ camera: lookFrom(view.camera, direction) });
  }

  function toggleProjection(): void {
    const projection = view.camera.projection === "perspective" ? "orthographic" : "perspective";
    controller.setView({ camera: { ...view.camera, projection } });
  }

  function frameSelection(): void {
    controller.frameView(uiState.selection.objectIdentifiers);
  }

  function toggleWireframe(): void {
    controller.setView({ shading: view.shading === "wireframe" ? "solid" : "wireframe" });
  }

  /** Atalhos de uma tecla só com o viewport focado (WCAG 2.1.4). */
  function shortcutFor(key: string): (() => void) | null {
    const tool = TOOLS.find((candidate) => candidate.key.toLowerCase() === key);
    if (tool !== undefined) {
      return () => {
        controller.setView({ tool: tool.id });
      };
    }
    const direction = VIEWS.find((candidate) => candidate.key === key)?.direction;
    if (direction !== undefined) {
      return () => {
        lookAt(direction);
      };
    }
    const actions: Record<string, () => void> = {
      "5": toggleProjection,
      f: frameSelection,
      home: () => {
        controller.frameView([]);
      },
      z: toggleWireframe,
      "+": () => viewport?.dolly(1 / ZOOM_STEP),
      "=": () => viewport?.dolly(1 / ZOOM_STEP),
      "-": () => viewport?.dolly(ZOOM_STEP),
    };
    return actions[key] ?? null;
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && viewport?.cancelTransform() === true) {
      event.preventDefault();
      controller.cancelDrag();
      viewport.resetPreview();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const action = shortcutFor(event.key.toLowerCase());
    if (action !== null) {
      event.preventDefault();
      action();
    }
  }

  onMount(() => {
    if (canvasElement === undefined) {
      return;
    }
    const result = createViewportRenderer(canvasElement, {
      onCameraChange: (camera) => {
        controller.setView({ camera });
      },
      onPick: (hits, modifiers) => {
        controller.pickAt(hits, modifiers);
      },
      onTransformStart: (identifier) => {
        controller.beginDrag(identifier);
      },
      onTransformChange: (transform) => {
        controller.updateDrag(transform);
      },
      onTransformEnd: () => {
        controller.endDrag();
        viewport?.resetPreview();
      },
    });
    detail = result.detail;
    if (result.status === "ready") {
      viewport = result.viewport;
    } else {
      unsupported = true;
    }
    return () => {
      viewport?.dispose();
      viewport = undefined;
    };
  });
</script>

<section class="viewport" aria-labelledby="viewport-heading">
  <h2 id="viewport-heading">Viewport</h2>
  <div class="toolbar" role="group" aria-label="Ferramenta">
    {#each TOOLS as tool (tool.id)}
      <button
        type="button"
        aria-pressed={view.tool === tool.id}
        title={`Atalho ${tool.key} com o viewport focado`}
        onclick={() => {
          controller.setView({ tool: tool.id });
        }}
      >
        {tool.label}
      </button>
    {/each}
  </div>
  <div class="toolbar" role="group" aria-label="Câmera e exibição">
    {#each VIEWS as preset (preset.direction)}
      <button
        type="button"
        onclick={() => {
          lookAt(preset.direction);
        }}
      >
        {preset.label}
      </button>
    {/each}
    <button type="button" onclick={toggleProjection}>
      {view.camera.projection === "perspective" ? "Perspectiva" : "Ortográfica"}
    </button>
    <button type="button" onclick={frameSelection}>Enquadrar</button>
    <button type="button" aria-label="Aproximar" onclick={() => viewport?.dolly(1 / ZOOM_STEP)}>
      +
    </button>
    <button type="button" aria-label="Afastar" onclick={() => viewport?.dolly(ZOOM_STEP)}>−</button>
    <label for="viewport-shading">Exibição</label>
    <select
      id="viewport-shading"
      value={view.shading}
      onchange={(event) => {
        const shading = SHADINGS.find((candidate) => candidate === event.currentTarget.value);
        if (shading !== undefined) {
          controller.setView({ shading });
        }
      }}
    >
      <option value="solid">Sólido</option>
      <option value="clay">Clay (inspeção)</option>
      <option value="wireframe">Wireframe</option>
    </select>
  </div>
  <figure>
    <!-- application: o canvas recebe teclado próprio; a descrição acompanha por aria-label. -->
    <div role="application" aria-label={description}>
      <canvas
        bind:this={canvasElement}
        tabindex="0"
        aria-label="Cena 3D. Setas movem; Ctrl com setas orbita; mais e menos aproximam."
        onkeydown={handleKeydown}
      >
        Seu navegador não suporta o elemento canvas. Os painéis de objetos e transform continuam
        operáveis por teclado.
      </canvas>
    </div>
    <figcaption>
      {uiState.objects.length} objeto(s) na cena. Geometria avaliada pelo núcleo; render sob demanda.
    </figcaption>
  </figure>
  {#if unsupported}
    <p role="alert" class="error">
      WebGL 2 indisponível: {detail}. O documento continua editável pelos painéis.
    </p>
  {:else}
    <p class="hint">{detail}</p>
  {/if}
  <details class="hint">
    <summary>Controles de ponteiro e teclado</summary>
    <ul>
      <li>Clique seleciona; Shift ou Ctrl adiciona à seleção.</li>
      <li>Botão do meio (ou Alt + arrasto) orbita; Shift junto faz pan; roda aproxima.</li>
      <li>Arraste o gizmo para transformar; Ctrl usa passos; Esc cancela.</li>
      <li>
        Com o viewport focado: W, G, R, S (ferramentas); 1, 3, 7 (vistas); 5 (projeção); F
        (enquadrar seleção); Home (tudo); Z (wireframe).
      </li>
    </ul>
  </details>
</section>

<style>
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    margin-bottom: 0.5rem;
  }

  .toolbar button[aria-pressed="true"] {
    border-width: 2px;
    background: #e4e9f2;
    font-weight: 700;
    text-decoration: underline;
  }

  figure {
    margin: 0;
  }

  canvas {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    background: #15181d;
    border: 1px solid #1f1d1a;
    border-radius: 0.5rem;
  }

  figcaption,
  .hint {
    margin: 0.5rem 0 0;
    color: #5c564c;
    font-size: 0.875rem;
  }

  .error {
    color: #8a1f1f;
    font-weight: 600;
  }
</style>
