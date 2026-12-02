import {
  BoxGeometry,
  Mesh,
  MeshNormalMaterial,
  PerspectiveCamera,
  REVISION,
  Scene,
  WebGLRenderer,
} from "three";

export type CompatibilitySceneResult =
  | { readonly status: "rendered"; readonly detail: string; readonly dispose: () => void }
  | { readonly status: "unsupported"; readonly detail: string };

export function renderCompatibilityScene(canvas: HTMLCanvasElement): CompatibilitySceneResult {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
  } catch (error) {
    return { status: "unsupported", detail: describeError(error) };
  }

  if (!(renderer.getContext() instanceof WebGL2RenderingContext)) {
    renderer.dispose();
    return { status: "unsupported", detail: "O navegador criou um contexto que não é WebGL 2." };
  }

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.1, 10);
  camera.position.set(0, 0, 2.5);
  const geometry = new BoxGeometry(1, 1, 1);
  const material = new MeshNormalMaterial();
  const cube = new Mesh(geometry, material);
  cube.rotation.set(0.5, 0.6, 0);
  scene.add(cube);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const drawFrame = (): void => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }

    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };

  const resizeObserver = new ResizeObserver(drawFrame);
  resizeObserver.observe(canvas);
  drawFrame();

  return {
    status: "rendered",
    detail: `Three.js r${REVISION} renderizou uma cena de teste em WebGL 2.`,
    dispose: () => {
      resizeObserver.disconnect();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
