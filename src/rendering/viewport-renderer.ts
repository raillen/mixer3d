import { Box3, Mesh, PerspectiveCamera, REVISION, Sphere, Vector3, WebGLRenderer } from "three";
import type { Scene } from "three";
import { createRenderScheduler } from "./render-scheduler.ts";
import { createSceneSync } from "./scene-sync.ts";
import type { RenderSceneModel } from "./render-scene-model.ts";

/**
 * Adapter de viewport Three.js/WebGL 2 (MIX-010). DERIVADO: consome o
 * RenderSceneModel projetado pela interface; nunca muta Document. Render-on-demand
 * via RenderScheduler (sem RAF contínuo idle); ResizeObserver e context loss
 * apenas re-solicitam frame. Disposal libera geometrias/materiais/renderer sem
 * recriar nada por mudança irrelevante (cache em scene-sync).
 */
export interface ViewportRenderer {
  sync(model: RenderSceneModel): void;
  dispose(): void;
}

export type ViewportRendererResult =
  | { readonly status: "ready"; readonly viewport: ViewportRenderer; readonly detail: string }
  | { readonly status: "unsupported"; readonly detail: string };

export function createViewportRenderer(canvas: HTMLCanvasElement): ViewportRendererResult {
  let renderer: WebGLRenderer;
  try {
    // preserveDrawingBuffer permite readback/screenshot real do canvas (evidência F-18);
    // custo de cópia por frame é aceitável porque só renderizamos sob demanda.
    renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  } catch (error) {
    return { status: "unsupported", detail: describeError(error) };
  }
  if (!(renderer.getContext() instanceof WebGL2RenderingContext)) {
    renderer.dispose();
    return { status: "unsupported", detail: "O navegador criou um contexto que não é WebGL 2." };
  }

  const sceneSync = createSceneSync();
  const camera = new PerspectiveCamera(50, 1, 0.1, 4000);
  let contextLost = false;
  let fitPending = true;
  let lastFitKey = "";
  let disposed = false;

  const drawFrame = (): void => {
    if (disposed || contextLost) {
      return;
    }
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    if (fitPending) {
      fitCameraToObjects(camera, sceneSync.scene);
      fitPending = false;
    }
    camera.updateProjectionMatrix();
    renderer.render(sceneSync.scene, camera);
  };

  const scheduler = createRenderScheduler(
    drawFrame,
    (callback) => requestAnimationFrame(callback),
    (handle) => {
      cancelAnimationFrame(handle);
    },
  );
  const resizeObserver = new ResizeObserver(() => {
    scheduler.request();
  });
  resizeObserver.observe(canvas);

  // Context loss: Document permanece intacto (renderer é derivado); rebuild no restore.
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    contextLost = true;
  };
  const onContextRestored = (): void => {
    contextLost = false;
    fitPending = true;
    scheduler.request();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  return {
    status: "ready",
    detail: `Three.js r${REVISION} em WebGL 2 (render-on-demand).`,
    viewport: {
      sync(model: RenderSceneModel): void {
        sceneSync.sync(model);
        const fitKey = `${model.documentIdentifier ?? "null"}:${model.revision}`;
        if (fitKey !== lastFitKey) {
          lastFitKey = fitKey;
          fitPending = true;
        }
        scheduler.request();
      },
      dispose(): void {
        disposed = true;
        scheduler.dispose();
        resizeObserver.disconnect();
        canvas.removeEventListener("webglcontextlost", onContextLost);
        canvas.removeEventListener("webglcontextrestored", onContextRestored);
        sceneSync.dispose();
        renderer.dispose();
      },
    },
  };
}

/** Enquadra a câmera nos meshes (exclui o grid de referência); cena vazia usa framing padrão. */
function fitCameraToObjects(camera: PerspectiveCamera, scene: Scene): void {
  const bounds = new Box3();
  let hasMesh = false;
  for (const child of scene.children) {
    if (child instanceof Mesh) {
      bounds.expandByObject(child);
      hasMesh = true;
    }
  }
  if (!hasMesh) {
    bounds.set(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
  }
  const sphere = bounds.getBoundingSphere(new Sphere());
  const direction = new Vector3(1, 0.8, 1.2).normalize();
  const halfFovRadians = (camera.fov / 2) * (Math.PI / 180);
  const distance = (Math.max(sphere.radius, 0.5) / Math.sin(halfFovRadians)) * 1.2;
  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  camera.lookAt(sphere.center);
  camera.near = Math.max(distance / 1000, 0.01);
  camera.far = distance * 10 + sphere.radius * 4;
  camera.updateProjectionMatrix();
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
