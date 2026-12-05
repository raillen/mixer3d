import {
  MOUSE,
  OrthographicCamera,
  PerspectiveCamera,
  Raycaster,
  REVISION,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import type { Camera, Object3D } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import {
  CAMERA_FIELD_OF_VIEW_DEGREES,
  cameraDistance,
  DEFAULT_CAMERA,
  type CameraState,
} from "../engine/mathematics/camera.ts";
import type { ObjectTransform } from "../engine/mathematics/transform.ts";
import { createRenderScheduler } from "./render-scheduler.ts";
import { createSceneSync } from "./scene-sync.ts";
import type { RenderSceneModel } from "./render-scene-model.ts";

/**
 * Adapter de viewport Three.js/WebGL 2 (MIX-010, v0.2). DERIVADO: consome o
 * RenderSceneModel e a câmera da sessão; NUNCA muta Document nem despacha
 * comandos. Navegação, picking e gizmo viram intenções em ViewportEvents; o host
 * decide. Render-on-demand (sem damping, sem RAF contínuo idle).
 */
export interface PickHit {
  readonly identifier: string;
  readonly distance: number;
  readonly faceIndex?: number;
  readonly point?: readonly [number, number, number];
}

export interface ViewportSnapSettings {
  readonly enabled: boolean;
  readonly gridStep: number;
  readonly angleStepDegrees: number;
}

export interface ViewportEvents {
  /** Fim de um gesto de câmera (não por frame). */
  onCameraChange(camera: CameraState): void;
  /** Clique sem arrasto; hits ordenados do mais próximo ao mais distante. */
  onPick(hits: readonly PickHit[], modifiers: { additive: boolean; repeated: boolean }): void;
  onTransformStart(objectIdentifier: string): void;
  onTransformChange(transform: ObjectTransform): void;
  onTransformEnd(): void;
}

export interface ViewportRenderer {
  sync(
    model: RenderSceneModel,
    camera: CameraState,
    tool: ViewportToolMode,
    snapSettings?: ViewportSnapSettings,
  ): void;
  /** Cancela o arrasto do gizmo em curso; devolve false se não havia. */
  cancelTransform(): boolean;
  /** Reaplica os transforms do modelo após commit/cancel de um preview. */
  resetPreview(): void;
  /** Aproxima (<1) ou afasta (>1) a câmera. */
  dolly(factor: number): void;
  dispose(): void;
}

export type ViewportToolMode = "select" | "translate" | "rotate" | "scale";

export type ViewportRendererResult =
  | { readonly status: "ready"; readonly viewport: ViewportRenderer; readonly detail: string }
  | { readonly status: "unsupported"; readonly detail: string };

/** Pixels CSS: abaixo disso um pointerdown/up é clique; picks próximos são repetição. */
const CLICK_TOLERANCE = 4;
const TRANSLATION_SNAP = 0.1;
const ROTATION_SNAP = Math.PI / 12;
const SCALE_SNAP = 0.1;

export function createViewportRenderer(
  canvas: HTMLCanvasElement,
  events: ViewportEvents,
): ViewportRendererResult {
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
  const perspective = new PerspectiveCamera(CAMERA_FIELD_OF_VIEW_DEGREES, 1, 0.1, 4000);
  const orthographic = new OrthographicCamera(-1, 1, 1, -1, 0.1, 4000);
  let camera: PerspectiveCamera | OrthographicCamera = perspective;
  let appliedCamera: CameraState = DEFAULT_CAMERA;
  let contextLost = false;
  let disposed = false;
  let lastRevisionKey = "";

  // Capture antes dos controles: Alt+arrasto esquerdo orbita (sem botão do meio).
  const prepareOrbitButton = (event: PointerEvent): void => {
    orbit.mouseButtons.LEFT = event.altKey ? MOUSE.ROTATE : null;
  };
  canvas.addEventListener("pointerdown", prepareOrbitButton, { capture: true });
  const initialCamera: Camera = camera;
  const gizmo = new TransformControls(initialCamera, canvas);
  // Os tipos declaram object não nulo; em runtime é undefined quando desanexado.
  const gizmoTarget = (): Object3D | undefined => gizmo.object;
  const orbit = new OrbitControls(initialCamera, canvas);
  orbit.mouseButtons = { LEFT: null, MIDDLE: MOUSE.ROTATE, RIGHT: MOUSE.PAN };
  // Setas fazem pan; Ctrl/Shift+setas orbitam (alternativa de teclado ao arrasto).
  orbit.listenToKeyEvents(canvas);
  const gizmoHelper = gizmo.getHelper();
  sceneSync.scene.add(gizmoHelper);

  const updateProjection = (): void => {
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    const distance = cameraDistance({
      position: camera.position.toArray(),
      target: orbit.target.toArray(),
    });
    const near = Math.max(distance / 1000, 0.001);
    camera.near = near;
    camera.far = distance * 1000;
    if (camera instanceof PerspectiveCamera) {
      camera.aspect = width / height;
    } else {
      const halfHeight = distance * Math.tan((CAMERA_FIELD_OF_VIEW_DEGREES * Math.PI) / 360);
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.left = (-halfHeight * width) / height;
      camera.right = (halfHeight * width) / height;
    }
    camera.updateProjectionMatrix();
  };

  const drawFrame = (): void => {
    if (disposed || contextLost || canvas.clientWidth === 0 || canvas.clientHeight === 0) {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    updateProjection();
    renderer.render(sceneSync.scene, camera);
  };
  const scheduler = createRenderScheduler(
    drawFrame,
    (callback) => requestAnimationFrame(callback),
    (handle) => {
      cancelAnimationFrame(handle);
    },
  );
  const requestFrame = (): void => {
    scheduler.request();
  };

  function applyCamera(next: CameraState): void {
    const wanted = next.projection === "orthographic" ? orthographic : perspective;
    if (wanted !== camera) {
      camera = wanted;
      orbit.object = camera;
      gizmo.camera = camera;
    }
    camera.position.set(...next.position);
    camera.zoom = 1;
    orbit.target.set(...next.target);
    orbit.update();
    appliedCamera = next;
    requestFrame();
  }

  /** Zoom ortográfico vira distância: uma única representação no estado. */
  function reportCamera(): void {
    const offset = new Vector3().subVectors(camera.position, orbit.target);
    offset.divideScalar(camera.zoom);
    const next: CameraState = {
      position: new Vector3().addVectors(orbit.target, offset).toArray(),
      target: orbit.target.toArray(),
      projection: appliedCamera.projection,
    };
    if (!sameCamera(next, appliedCamera)) {
      applyCamera(next);
      events.onCameraChange(next);
    }
  }

  const raycaster = new Raycaster();
  function hitsAt(event: PointerEvent): readonly PickHit[] {
    const bounds = canvas.getBoundingClientRect();
    const pointer = new Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    sceneSync.scene.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const hits: PickHit[] = [];
    for (const hit of raycaster.intersectObjects([...sceneSync.listMeshes()], false)) {
      if (!hits.some((existing) => existing.identifier === hit.object.name)) {
        hits.push({
          identifier: hit.object.name,
          distance: hit.distance,
          ...(typeof hit.faceIndex === "number" ? { faceIndex: hit.faceIndex } : {}),
          point: [hit.point.x, hit.point.y, hit.point.z],
        });
      }
    }
    return hits;
  }

  let press: { readonly x: number; readonly y: number; readonly onGizmo: boolean } | null = null;
  let previousPick: { readonly x: number; readonly y: number } | null = null;

  const onPointerDown = (event: PointerEvent): void => {
    canvas.focus({ preventScroll: true });
    press =
      event.button === 0 && !event.altKey
        ? { x: event.clientX, y: event.clientY, onGizmo: gizmo.axis !== null }
        : null;
  };
  const onPointerUp = (event: PointerEvent): void => {
    const start = press;
    press = null;
    if (start === null || start.onGizmo || !isNear(start, event)) {
      return;
    }
    const repeated = previousPick !== null && isNear(previousPick, event);
    previousPick = { x: event.clientX, y: event.clientY };
    events.onPick(hitsAt(event), {
      additive: event.shiftKey || event.ctrlKey || event.metaKey,
      repeated,
    });
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (event.buttons !== 0) {
      return;
    }
    if (sceneSync.setHovered(hitsAt(event)[0]?.identifier ?? null)) {
      requestFrame();
    }
  };
  const onPointerLeave = (): void => {
    if (sceneSync.setHovered(null)) {
      requestFrame();
    }
  };

  let dragging = false;
  let pendingFrame: number | null = null;
  let attached: { readonly identifier: string | null; readonly tool: ViewportToolMode } = {
    identifier: null,
    tool: "select",
  };

  function attachGizmo(): void {
    const mesh = attached.identifier === null ? null : sceneSync.getMesh(attached.identifier);
    if (mesh === null || attached.tool === "select") {
      gizmo.detach();
    } else {
      gizmo.setMode(attached.tool);
      gizmo.attach(mesh);
    }
    requestFrame();
  }

  function emitTransform(): void {
    pendingFrame = null;
    const mesh = gizmoTarget();
    if (dragging && mesh !== undefined) {
      const { x, y, z, w } = mesh.quaternion;
      events.onTransformChange({
        translation: mesh.position.toArray(),
        rotation: [x, y, z, w],
        scale: mesh.scale.toArray(),
      });
    }
  }

  gizmo.addEventListener("change", requestFrame);
  gizmo.addEventListener("dragging-changed", () => {
    orbit.enabled = !gizmo.dragging;
    if (!gizmo.dragging) {
      attachGizmo();
    }
  });
  gizmo.addEventListener("mouseDown", () => {
    const identifier = gizmoTarget()?.name;
    if (identifier !== undefined) {
      dragging = true;
      events.onTransformStart(identifier);
    }
  });
  // Coalescido por frame: no máximo um tool.update por quadro.
  gizmo.addEventListener("objectChange", () => {
    if (dragging && pendingFrame === null) {
      pendingFrame = requestAnimationFrame(emitTransform);
    }
  });
  gizmo.addEventListener("mouseUp", () => {
    if (dragging) {
      if (pendingFrame !== null) {
        cancelAnimationFrame(pendingFrame);
        emitTransform();
      }
      dragging = false;
      events.onTransformEnd();
    }
  });

  let activeSnapSettings: ViewportSnapSettings = {
    enabled: false,
    gridStep: TRANSLATION_SNAP,
    angleStepDegrees: 15,
  };
  let modifierSnapActive = false;

  const refreshGizmoSnap = (): void => {
    const useSnap = modifierSnapActive || activeSnapSettings.enabled;
    const step = activeSnapSettings.gridStep > 0 ? activeSnapSettings.gridStep : TRANSLATION_SNAP;
    const angleRad =
      activeSnapSettings.angleStepDegrees > 0
        ? (activeSnapSettings.angleStepDegrees * Math.PI) / 180
        : ROTATION_SNAP;
    gizmo.setTranslationSnap(useSnap ? step : null);
    gizmo.setRotationSnap(useSnap ? angleRad : null);
    gizmo.setScaleSnap(useSnap ? SCALE_SNAP : null);
  };

  const setSnapping = (event: KeyboardEvent): void => {
    modifierSnapActive = event.ctrlKey || event.metaKey;
    refreshGizmoSnap();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key.startsWith("Arrow")) {
      reportCamera();
    }
  };

  orbit.addEventListener("change", requestFrame);
  orbit.addEventListener("end", reportCamera);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("keyup", onKeyUp);
  window.addEventListener("keydown", setSnapping);
  window.addEventListener("keyup", setSnapping);
  const resizeObserver = new ResizeObserver(requestFrame);
  resizeObserver.observe(canvas);

  // Context loss: Document permanece intacto (renderer é derivado); rebuild no restore.
  const onContextLost = (event: Event): void => {
    event.preventDefault();
    contextLost = true;
  };
  const onContextRestored = (): void => {
    contextLost = false;
    requestFrame();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);
  applyCamera(DEFAULT_CAMERA);

  return {
    status: "ready",
    detail: `Three.js r${REVISION} em WebGL 2 (render-on-demand).`,
    viewport: {
      sync(model, nextCamera, tool, snapSettings): void {
        if (snapSettings !== undefined) {
          activeSnapSettings = snapSettings;
          refreshGizmoSnap();
        }
        sceneSync.sync(model);
        if (!sameCamera(nextCamera, appliedCamera)) {
          applyCamera(nextCamera);
        }
        const identifier = model.activeIdentifier ?? null;
        const revisionKey = `${model.documentIdentifier ?? "null"}:${model.revision}`;
        const changed =
          identifier !== attached.identifier ||
          tool !== attached.tool ||
          revisionKey !== lastRevisionKey;
        attached = { identifier, tool };
        lastRevisionKey = revisionKey;
        if (changed && !dragging) {
          attachGizmo();
        }
        requestFrame();
      },
      cancelTransform(): boolean {
        if (!dragging) {
          return false;
        }
        dragging = false;
        gizmo.reset();
        // detach zera o eixo ativo: o pointerup pendente não vira mouseUp.
        gizmo.detach();
        return true;
      },
      resetPreview(): void {
        sceneSync.reset();
        requestFrame();
      },
      dolly(factor): void {
        const offset = new Vector3().subVectors(camera.position, orbit.target);
        camera.position.copy(orbit.target).addScaledVector(offset, factor);
        orbit.update();
        reportCamera();
      },
      dispose(): void {
        disposed = true;
        scheduler.dispose();
        resizeObserver.disconnect();
        if (pendingFrame !== null) {
          cancelAnimationFrame(pendingFrame);
        }
        canvas.removeEventListener("pointerdown", prepareOrbitButton, { capture: true });
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerleave", onPointerLeave);
        canvas.removeEventListener("keyup", onKeyUp);
        canvas.removeEventListener("webglcontextlost", onContextLost);
        canvas.removeEventListener("webglcontextrestored", onContextRestored);
        window.removeEventListener("keydown", setSnapping);
        window.removeEventListener("keyup", setSnapping);
        sceneSync.scene.remove(gizmoHelper);
        gizmo.dispose();
        orbit.dispose();
        sceneSync.dispose();
        renderer.dispose();
      },
    },
  };
}

/** Tolerância relativa: OrbitControls reconstrói a posição via coordenadas esféricas. */
function sameCamera(left: CameraState, right: CameraState): boolean {
  const tolerance = 1e-5 * Math.max(cameraDistance(right), 1);
  return (
    left.projection === right.projection &&
    left.position.every(
      (value, axis) => Math.abs(value - (right.position[axis] ?? 0)) <= tolerance,
    ) &&
    left.target.every((value, axis) => Math.abs(value - (right.target[axis] ?? 0)) <= tolerance)
  );
}

function isNear(
  point: { readonly x: number; readonly y: number },
  event: Pick<PointerEvent, "clientX" | "clientY">,
): boolean {
  return Math.hypot(event.clientX - point.x, event.clientY - point.y) <= CLICK_TOLERANCE;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
