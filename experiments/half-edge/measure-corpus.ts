import { cpus, totalmem } from "node:os";
import { performance } from "node:perf_hooks";
import type { EditableMesh } from "../../src/engine/geometry/editable-mesh/editable-mesh.ts";

/**
 * Measurement harness for the MIX-012 spike (benchmarking skill: explicit
 * warmup discarded, >=5 measured repetitions, min/median/p90/max reported,
 * results consumed via checksums so the engine cannot eliminate the work).
 * Timings are wall-clock on a shared developer machine, not a pinned bench
 * runner; treat deltas below the A/A drift as noise. No CI budget is wired.
 */

export interface EnvironmentReport {
  readonly nodeVersion: string;
  readonly platform: string;
  readonly cpuModel: string;
  readonly cpuCount: number;
  readonly totalMemoryBytes: number;
}

export function environmentReport(): EnvironmentReport {
  const firstCpu = cpus()[0];
  return {
    nodeVersion: process.version,
    platform: process.platform,
    cpuModel: firstCpu ? firstCpu.model : "unknown",
    cpuCount: cpus().length,
    totalMemoryBytes: totalmem(),
  };
}

export interface TimingSummary {
  readonly minMilliseconds: number;
  readonly medianMilliseconds: number;
  readonly p90Milliseconds: number;
  readonly maxMilliseconds: number;
  readonly checksum: number;
}

/**
 * Runs `operation` warmupRuns times (discarded) then measuredRuns times.
 * The operation must return a numeric checksum consumed here; keeping the
 * work observable prevents dead-code elimination of the measured path.
 */
export function measureOperation(
  operation: () => number,
  warmupRuns = 3,
  measuredRuns = 7,
): TimingSummary {
  let checksum = 0;
  for (let run = 0; run < warmupRuns; run += 1) {
    checksum += operation();
  }
  const samples: number[] = [];
  for (let run = 0; run < measuredRuns; run += 1) {
    const start = performance.now();
    checksum += operation();
    samples.push(performance.now() - start);
  }
  samples.sort((left, right) => left - right);
  return {
    minMilliseconds: samples[0] ?? 0,
    medianMilliseconds: percentile(samples, 0.5),
    p90Milliseconds: percentile(samples, 0.9),
    maxMilliseconds: samples[samples.length - 1] ?? 0,
    checksum,
  };
}

function percentile(sortedSamples: readonly number[], fraction: number): number {
  if (sortedSamples.length === 0) {
    return 0;
  }
  const index = Math.min(sortedSamples.length - 1, Math.ceil(fraction * sortedSamples.length) - 1);
  return sortedSamples[index] ?? 0;
}

/**
 * Approximate retained heap per build: builds `count` meshes, keeps them all
 * alive, and divides the heapUsed delta by count. No forced GC is available
 * in the test runner, so the delta includes allocation noise; the large
 * count dilutes it. Reported as approximate, never as an exact byte budget.
 */
export function measureRetainedHeapPerBuild(build: () => unknown, count: number): number {
  const retained: unknown[] = [];
  const before = process.memoryUsage().heapUsed;
  for (let index = 0; index < count; index += 1) {
    retained.push(build());
  }
  const after = process.memoryUsage().heapUsed;
  return retained.length === count ? (after - before) / count : Number.NaN;
}

/** Exact structural bytes of the own record: buffers + UTF-16 identifiers. */
export function retainedRecordBytes(mesh: EditableMesh): number {
  const buffers = [
    mesh.vertexPositions,
    mesh.vertexHalfEdge,
    mesh.halfEdgeOrigin,
    mesh.halfEdgeTwin,
    mesh.halfEdgeNext,
    mesh.halfEdgePrevious,
    mesh.halfEdgeFace,
    mesh.halfEdgeEdge,
    mesh.faceHalfEdge,
    mesh.cornerUv,
    mesh.cornerMaterial,
  ];
  const identifierStrings = [
    ...mesh.vertexIds,
    ...mesh.halfEdgeIds,
    ...mesh.edgeIds,
    ...mesh.faceIds,
  ];
  return (
    buffers.reduce((total, buffer) => total + buffer.byteLength, 0) +
    identifierStrings.reduce((total, identifier) => total + identifier.length * 2, 0)
  );
}
