import { describe, expect, it } from "vitest";
import { createRenderScheduler } from "../../src/rendering/render-scheduler.ts";

/** Render-on-demand: coalescing, nenhum frame idle, cancelamento no dispose. */
function createFakeFrames() {
  const scheduled: { callback: () => void; cancelled: boolean }[] = [];
  const scheduleFrame = (callback: () => void): number => {
    scheduled.push({ callback, cancelled: false });
    return scheduled.length - 1;
  };
  const cancelFrame = (handle: number): void => {
    const entry = scheduled[handle];
    if (entry !== undefined) {
      entry.cancelled = true;
    }
  };
  const runPending = (): number => {
    let ran = 0;
    for (const entry of scheduled) {
      if (!entry.cancelled) {
        entry.cancelled = true;
        entry.callback();
        ran += 1;
      }
    }
    return ran;
  };
  return { scheduled, scheduleFrame, cancelFrame, runPending };
}

describe("render scheduler (render-on-demand)", () => {
  it("rajada de requests agenda um único frame", () => {
    const frames = createFakeFrames();
    let renders = 0;
    const scheduler = createRenderScheduler(
      () => {
        renders += 1;
      },
      frames.scheduleFrame,
      frames.cancelFrame,
    );
    scheduler.request();
    scheduler.request();
    scheduler.request();
    expect(frames.scheduled.length).toBe(1);
    expect(frames.runPending()).toBe(1);
    expect(renders).toBe(1);
  });

  it("idle não agenda RAF contínuo; novo request após o frame agenda de novo", () => {
    const frames = createFakeFrames();
    let renders = 0;
    const scheduler = createRenderScheduler(
      () => {
        renders += 1;
      },
      frames.scheduleFrame,
      frames.cancelFrame,
    );
    scheduler.request();
    frames.runPending();
    expect(frames.scheduled.length).toBe(1);
    frames.runPending();
    expect(renders).toBe(1);
    scheduler.request();
    expect(frames.scheduled.length).toBe(2);
    frames.runPending();
    expect(renders).toBe(2);
  });

  it("dispose cancela frame pendente e ignora requests/callbacks posteriores", () => {
    const frames = createFakeFrames();
    let renders = 0;
    const scheduler = createRenderScheduler(
      () => {
        renders += 1;
      },
      frames.scheduleFrame,
      frames.cancelFrame,
    );
    scheduler.request();
    scheduler.dispose();
    expect(frames.scheduled[0]?.cancelled).toBe(true);
    scheduler.request();
    expect(frames.scheduled.length).toBe(1);
    frames.scheduled[0]?.callback();
    expect(renders).toBe(0);
  });
});
