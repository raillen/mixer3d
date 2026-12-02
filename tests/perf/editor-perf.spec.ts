import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type CDPSession, type Page } from "@playwright/test";

/**
 * F-20 benchmark (MIX-011) — REPORT, não promessa de metas. Mede no hardware
 * disponível: Chromium headless com SwiftShader (WebGL 2 por SOFTWARE); validação
 * em GPU real é human-needed (NOT RUN, registrada no evidence doc). Métricas:
 * - idle sem RAF contínuo (gate determinístico, re-confirma MIX-010);
 * - input latency: Enter no campo de transform → primeira mutação de feedback
 *   (status/core-readout) no DOM, p50/p95 por nearest-rank sobre 20 amostras;
 * - render frame: atraso de agendamento e duração do callback RAF (software);
 * - memória: JSHeapUsedSize via CDP Performance.getMetrics (aproximação do heap).
 * Nenhum threshold de latência/memória é assertado: números são ambiente-dependentes.
 * evaluate em forma de string: testes typecheckam sem lib DOM (tsconfig.node).
 */
const ARTIFACTS_DIRECTORY = join(import.meta.dirname, "artifacts");
const WARMUP_TRANSFORM_COUNT = 3;
const MEASURED_TRANSFORM_COUNT = 20;

const PERF_INSTRUMENTATION = `
  delete window.showSaveFilePicker;
  delete window.showOpenFilePicker;
  window.__mixPerf = { rafRequests: 0, frameSamples: [], inputSamples: [], pendingInputAt: null };
  const originalRequestAnimationFrame = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    window.__mixPerf.rafRequests += 1;
    const scheduledAt = performance.now();
    return originalRequestAnimationFrame((timestamp) => {
      const startedAt = performance.now();
      callback(timestamp);
      window.__mixPerf.frameSamples.push({
        scheduleDelayMs: startedAt - scheduledAt,
        workMs: performance.now() - startedAt,
      });
    });
  };
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      event.target instanceof HTMLInputElement &&
      event.target.id.startsWith("transform-")
    ) {
      window.__mixPerf.pendingInputAt = performance.now();
    }
  }, true);
  const feedbackObserver = new MutationObserver((mutations) => {
    const pendingAt = window.__mixPerf.pendingInputAt;
    if (pendingAt === null) {
      return;
    }
    for (const mutation of mutations) {
      const element =
        mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
      if (
        element !== null &&
        (element.closest(".core-readout") !== null || element.closest("[role='status']") !== null)
      ) {
        window.__mixPerf.inputSamples.push(performance.now() - pendingAt);
        window.__mixPerf.pendingInputAt = null;
        break;
      }
    }
  });
  // document (não documentElement): no init script o html ainda não existe;
  // observar o Document cobre a subtree criada depois pelo parser.
  feedbackObserver.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
  });
`;

interface FrameSample {
  readonly scheduleDelayMs: number;
  readonly workMs: number;
}

interface PerfCounters {
  readonly rafRequests: number;
  readonly frameSamples: readonly FrameSample[];
  readonly inputSamples: readonly number[];
}

/** Nearest-rank: p = ceil(fraction × n)-ésimo valor ordenado (n ≥ 1). */
function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.max(1, Math.ceil(fraction * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1] ?? null;
}

async function createProjectWithCube(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await page.getByLabel("Nome do projeto").fill("Projeto Perf");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByRole("status")).toContainText("criado");
  await page.getByRole("button", { name: "Criar cubo" }).click();
  await page.getByRole("button", { name: /Cubo/ }).click();
  await expect(page.getByText("Bounds world (núcleo)")).toBeVisible();
}

async function applyTranslation(page: Page, value: number): Promise<void> {
  await page.getByLabel("Translação X").fill(String(value));
  await page.getByLabel("Translação X").press("Enter");
  await expect(
    page.getByText(`[${value - 0.5}, -0.5, -0.5] … [${value + 0.5}, 0.5, 0.5]`),
  ).toBeVisible();
}

async function readCounters(page: Page): Promise<PerfCounters> {
  const serialized = await page.evaluate<string>(
    "JSON.stringify({ rafRequests: window.__mixPerf.rafRequests, frameSamples: window.__mixPerf.frameSamples, inputSamples: window.__mixPerf.inputSamples })",
  );
  return JSON.parse(serialized) as PerfCounters;
}

async function usedHeapBytes(session: CDPSession): Promise<number> {
  const { metrics } = await session.send("Performance.getMetrics");
  return metrics.find((metric) => metric.name === "JSHeapUsedSize")?.value ?? 0;
}

test("benchmark F-20: idle sem RAF, input/render latency p50/p95 e memória (SwiftShader)", async ({
  page,
}) => {
  await page.addInitScript(PERF_INSTRUMENTATION);
  const navigationStartedAt = Date.now();
  await page.goto("/");
  const gotoWallMs = Date.now() - navigationStartedAt;

  const cdpSession = await page.context().newCDPSession(page);
  await cdpSession.send("Performance.enable");
  const baselineHeapBytes = await usedHeapBytes(cdpSession);

  await createProjectWithCube(page);
  const afterCreateHeapBytes = await usedHeapBytes(cdpSession);

  // Warmup descartado: JIT/caches de renderer estabilizam antes das amostras.
  for (let index = 0; index < WARMUP_TRANSFORM_COUNT; index += 1) {
    await applyTranslation(page, index);
  }
  await page.evaluate("window.__mixPerf.inputSamples = []; window.__mixPerf.frameSamples = [];");
  for (let index = 0; index < MEASURED_TRANSFORM_COUNT; index += 1) {
    await applyTranslation(page, index % 5);
  }
  const counters = await readCounters(page);
  const afterTransformsHeapBytes = await usedHeapBytes(cdpSession);

  // Idle: janelas de observação do scheduler de frames do browser (1 s + 2 s);
  // nenhum RAF contínuo é esperado (render-on-demand, gate MIX-010 re-confirmado).
  await page.waitForTimeout(500);
  const idleRafBefore = (await readCounters(page)).rafRequests;
  await page.waitForTimeout(1000);
  const idleRafAfterFirstWindow = (await readCounters(page)).rafRequests;
  await page.waitForTimeout(2000);
  const idleRafAfterSecondWindow = (await readCounters(page)).rafRequests;
  const afterIdleHeapBytes = await usedHeapBytes(cdpSession);

  expect(idleRafAfterFirstWindow, "idle 1 s sem RAF contínuo").toBe(idleRafBefore);
  expect(idleRafAfterSecondWindow, "idle 2 s sem RAF contínuo").toBe(idleRafBefore);
  expect(counters.inputSamples, "amostras de input latency").toHaveLength(MEASURED_TRANSFORM_COUNT);
  expect(counters.frameSamples.length, "frames renderizados durante o burst").toBeGreaterThan(0);
  expect(afterIdleHeapBytes, "heap medido positivo").toBeGreaterThan(0);

  const inputLatencyMs = counters.inputSamples;
  const scheduleDelayMs = counters.frameSamples.map((sample) => sample.scheduleDelayMs);
  const frameWorkMs = counters.frameSamples.map((sample) => sample.workMs);
  const report = {
    measuredAt: new Date().toISOString(),
    environment: {
      userAgent: await page.evaluate<string>("navigator.userAgent"),
      gpuRenderer: await page.evaluate<string>(`(() => {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("webgl2");
        if (context === null) {
          return "webgl2-unavailable";
        }
        const extension = context.getExtension("WEBGL_debug_renderer_info");
        return extension === null
          ? String(context.getParameter(context.RENDERER))
          : String(context.getParameter(extension.UNMASKED_RENDERER_WEBGL));
      })()`),
      hardwareConcurrency: await page.evaluate<number>("navigator.hardwareConcurrency"),
      limitation:
        "Chromium headless SwiftShader = WebGL 2 por SOFTWARE; números NÃO representam GPU real (validação humana NOT RUN).",
    },
    navigation: {
      gotoWallMs,
      timing: await page.evaluate<{ domContentLoadedMs: number; loadMs: number } | null>(`(() => {
        const entry = performance.getEntriesByType("navigation")[0];
        return entry === undefined
          ? null
          : { domContentLoadedMs: entry.domContentLoadedEventEnd, loadMs: entry.loadEventEnd };
      })()`),
    },
    idle: {
      observationWindowsMs: [1000, 2000],
      rafRequestsDuringIdle: idleRafAfterSecondWindow - idleRafBefore,
    },
    inputLatency: {
      definition:
        "Enter (keydown) no campo de transform → primeira mutação de feedback em [role=status] ou .core-readout; pipeline dispatcher+engine+DOM, sem GPU.",
      warmupDiscarded: WARMUP_TRANSFORM_COUNT,
      sampleCount: inputLatencyMs.length,
      p50Ms: percentile(inputLatencyMs, 0.5),
      p95Ms: percentile(inputLatencyMs, 0.95),
      minMs: percentile(inputLatencyMs, 0),
      maxMs: percentile(inputLatencyMs, 1),
    },
    renderFrame: {
      definition:
        "RAF agendado pelo render-on-demand → início do callback (scheduleDelay) e duração do callback (work), sob SwiftShader.",
      frameCount: counters.frameSamples.length,
      scheduleDelayP50Ms: percentile(scheduleDelayMs, 0.5),
      scheduleDelayP95Ms: percentile(scheduleDelayMs, 0.95),
      workP50Ms: percentile(frameWorkMs, 0.5),
      workP95Ms: percentile(frameWorkMs, 0.95),
    },
    memory: {
      source: "CDP Performance.getMetrics JSHeapUsedSize (aproximação; não é GPU memory)",
      baselineBytes: baselineHeapBytes,
      afterCreateBytes: afterCreateHeapBytes,
      afterTransformsBytes: afterTransformsHeapBytes,
      afterIdleBytes: afterIdleHeapBytes,
      createDeltaBytes: afterCreateHeapBytes - baselineHeapBytes,
      transformsDeltaBytes: afterTransformsHeapBytes - afterCreateHeapBytes,
    },
  };
  mkdirSync(ARTIFACTS_DIRECTORY, { recursive: true });
  writeFileSync(
    join(ARTIFACTS_DIRECTORY, "perf-report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(`F-20 perf report: ${JSON.stringify(report)}`);
});
