<script lang="ts">
  import { onMount } from "svelte";
  import {
    renderCompatibilityScene,
    type CompatibilitySceneResult,
  } from "../rendering/compatibility-scene";

  let canvasElement: HTMLCanvasElement | undefined = $state();
  let sceneResult: CompatibilitySceneResult | undefined = $state();

  function describeStatus(result: CompatibilitySceneResult | undefined): string {
    if (result === undefined) {
      return "Verificando WebGL 2…";
    }
    if (result.status === "rendered") {
      return result.detail;
    }
    return `WebGL 2 indisponível: ${result.detail}`;
  }

  const statusMessage = $derived(describeStatus(sceneResult));

  onMount(() => {
    if (canvasElement === undefined) {
      return;
    }

    const result = renderCompatibilityScene(canvasElement);
    sceneResult = result;

    return () => {
      if (result.status === "rendered") {
        result.dispose();
      }
    };
  });
</script>

<main>
  <header>
    <p class="eyebrow">Bootstrap técnico</p>
    <h1>Mixer3D</h1>
    <p class="lede">
      Verificação de ambiente da fundação. Nenhuma ferramenta de modelagem, texturização ou animação
      está implementada.
    </p>
  </header>

  <section aria-labelledby="webgl-heading">
    <h2 id="webgl-heading">Three.js em WebGL 2</h2>
    <figure>
      <canvas bind:this={canvasElement}> Seu navegador não suporta o elemento canvas. </canvas>
      <figcaption>
        Cena de teste: um cubo colorido pelas normais, renderizado com Three.js em WebGL 2.
      </figcaption>
    </figure>
    <p role="status">{statusMessage}</p>
    {#if sceneResult?.status === "unsupported"}
      <p class="guidance">
        Verifique se a aceleração de hardware e o WebGL 2 estão habilitados no navegador.
      </p>
    {/if}
  </section>

  <footer>
    <p>
      Entradas separadas: browser (Svelte) e Node (headless). Versões fixadas em
      <code>package-lock.json</code>.
    </p>
  </footer>
</main>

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
  }

  :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
  }

  main {
    max-width: 60rem;
    margin: 0 auto;
    padding: 3rem 1.5rem 4rem;
  }

  .eyebrow {
    margin: 0 0 0.5rem;
    font-size: 0.875rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #5c564c;
  }

  h1 {
    margin: 0;
    font-size: clamp(2.5rem, 6vw, 4rem);
    line-height: 1;
  }

  .lede {
    max-width: 42rem;
    margin: 1rem 0 2.5rem;
    font-size: 1.125rem;
    line-height: 1.6;
    color: #3d3932;
  }

  section {
    padding-top: 1.5rem;
    border-top: 1px solid #c9c2b4;
  }

  h2 {
    margin: 0 0 1rem;
    font-size: 1.25rem;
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

  figcaption {
    margin-top: 0.5rem;
    color: #5c564c;
    font-size: 0.9rem;
  }

  [role="status"] {
    margin: 1rem 0 0;
    font-weight: 600;
  }

  .guidance {
    margin: 0.5rem 0 0;
    color: #3d3932;
  }

  footer {
    margin-top: 3rem;
    padding-top: 1rem;
    border-top: 1px solid #c9c2b4;
    color: #5c564c;
    font-size: 0.9rem;
    line-height: 1.5;
  }
</style>
