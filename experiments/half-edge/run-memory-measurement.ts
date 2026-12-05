import { buildEditableMesh } from "../../src/engine/geometry/editable-mesh/build-editable-mesh.ts";
import { createDeterministicIdentifierSource, quadGridSoup } from "./corpus.ts";
import { buildLibraryFromSoup } from "./library-half-edge-adapter.ts";
import { environmentReport, retainedRecordBytes } from "./measure-corpus.ts";

/**
 * GC-controlled retained-heap comparison for the MIX-012 ADR. Run with:
 *   node --expose-gc experiments/half-edge/run-memory-measurement.ts
 * Without --expose-gc the script reports gcAvailable=false and exits; the
 * heap deltas in the vitest benchmark are NOT comparable (GC noise), so this
 * runner is the memory evidence source. Three series per candidate, 60
 * retained meshes per series, full GC before baseline and before reading.
 */

const GRID_RESOLUTION = 32;
const RETAINED_COUNT = 60;
const SERIES_COUNT = 3;

function measureRetainedWithGc(build: () => unknown): number {
  const retained: unknown[] = [];
  gc?.();
  gc?.();
  const before = process.memoryUsage().heapUsed;
  for (let index = 0; index < RETAINED_COUNT; index += 1) {
    retained.push(build());
  }
  gc?.();
  gc?.();
  const after = process.memoryUsage().heapUsed;
  return retained.length === RETAINED_COUNT ? (after - before) / RETAINED_COUNT : Number.NaN;
}

function main(): void {
  if (typeof gc !== "function") {
    console.info(JSON.stringify({ gcAvailable: false, hint: "run with node --expose-gc" }));
    return;
  }
  const soup = quadGridSoup(GRID_RESOLUTION);
  const ownSeries: number[] = [];
  const librarySeries: number[] = [];
  for (let series = 0; series < SERIES_COUNT; series += 1) {
    ownSeries.push(
      measureRetainedWithGc(() => {
        const result = buildEditableMesh(soup, createDeterministicIdentifierSource());
        if (!result.success) {
          throw new Error(result.message);
        }
        return result.value;
      }),
    );
    librarySeries.push(measureRetainedWithGc(() => buildLibraryFromSoup(soup)));
  }
  const ownMeshResult = buildEditableMesh(soup, createDeterministicIdentifierSource());
  if (!ownMeshResult.success) {
    throw new Error(ownMeshResult.message);
  }
  console.info(
    JSON.stringify(
      {
        gcAvailable: true,
        environment: environmentReport(),
        corpus: `quad-grid-${GRID_RESOLUTION}x${GRID_RESOLUTION}`,
        retainedCountPerSeries: RETAINED_COUNT,
        seriesCount: SERIES_COUNT,
        ownRetainedHeapBytesPerBuild: ownSeries,
        libraryRetainedHeapBytesPerBuild: librarySeries,
        ownRetainedBytesExact: retainedRecordBytes(ownMeshResult.value),
      },
      null,
      2,
    ),
  );
}

main();
