/**
 * Render-on-demand (geometry-viewport.md): um único frame agendado por rajada
 * de requests; nenhum RAF contínuo quando idle. scheduleFrame/cancelFrame são
 * injetados para teste determinístico sem DOM; o host browser passa
 * requestAnimationFrame/cancelAnimationFrame.
 */
export interface RenderScheduler {
  request(): void;
  dispose(): void;
}

export function createRenderScheduler(
  renderFrame: () => void,
  scheduleFrame: (callback: () => void) => number,
  cancelFrame: (handle: number) => void,
): RenderScheduler {
  let frameHandle: number | null = null;
  let disposed = false;
  return {
    request(): void {
      if (disposed || frameHandle !== null) {
        return;
      }
      frameHandle = scheduleFrame(() => {
        frameHandle = null;
        if (!disposed) {
          renderFrame();
        }
      });
    },
    dispose(): void {
      disposed = true;
      if (frameHandle !== null) {
        cancelFrame(frameHandle);
        frameHandle = null;
      }
    },
  };
}
