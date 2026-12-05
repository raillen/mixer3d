import { describe, expect, it } from "vitest";
import fixture from "../../docs/10-contracts/fixtures/cube-mathematics.json";
import { buildEditableMesh } from "../../src/engine/geometry/editable-mesh/build-editable-mesh.ts";
import {
  concaveNGonSoup,
  createDeterministicIdentifierSource,
  cubeSoupFromFixture,
  openPlaneSoup,
  quadGridSoup,
} from "../../experiments/half-edge/corpus.ts";
import type {
  CreateIdentifier,
  EditableMesh,
  PolygonSoup,
} from "../../src/engine/geometry/editable-mesh/editable-mesh.ts";
import {
  buildLibraryFromSoup,
  libraryFaceLoop,
} from "../../experiments/half-edge/library-half-edge-adapter.ts";
import {
  environmentReport,
  measureOperation,
  measureRetainedHeapPerBuild,
  retainedRecordBytes,
  type TimingSummary,
} from "../../experiments/half-edge/measure-corpus.ts";
import { faceHalfEdgeLoop } from "../../src/engine/geometry/editable-mesh/navigate-editable-mesh.ts";
import {
  deserializeEditableMesh,
  serializeEditableMesh,
} from "../../src/engine/geometry/editable-mesh/serialize-editable-mesh.ts";
import { splitFaceBetweenCorners } from "../../src/engine/geometry/editable-mesh/split-face.ts";

/**
 * MIX-012 measurement run. Timings are evidence, not gates: assertions cover
 * only deterministic structure (counts, checksums, finiteness). Methodology:
 * 3 warmup runs discarded, 7 measured runs, min/median/p90/max, checksums
 * consumed to prevent dead-code elimination, A/A control for the own build.
 * Heap numbers are approximate retained deltas without forced GC.
 */

const GRID_RESOLUTION = 32;
const HEAP_SAMPLE_COUNT = 60;
const EDIT_RUN_COUNT = 10;

interface CorpusMeasurement {
  readonly corpus: string;
  readonly ownBuild: TimingSummary;
  readonly libraryBuild: TimingSummary;
  readonly ownNavigation: TimingSummary;
  readonly libraryNavigation: TimingSummary;
  readonly ownSplitEdit: TimingSummary;
  readonly libraryCutFaceEdit: TimingSummary;
  readonly ownSerializationRoundtrip: TimingSummary;
  readonly librarySerialization: string;
}

function buildOwn(soup: PolygonSoup, source: CreateIdentifier): EditableMesh {
  const result = buildEditableMesh(soup, source);
  if (!result.success) {
    throw new Error(`${result.code}: ${result.message}`);
  }
  return result.value;
}

function measureCorpus(name: string, soup: PolygonSoup): CorpusMeasurement {
  const ownBuild = measureOperation(() => {
    const mesh = buildOwn(soup, createDeterministicIdentifierSource());
    return mesh.vertexIds.length + mesh.faceIds.length;
  });
  const libraryBuild = measureOperation(() => {
    const structure = buildLibraryFromSoup(soup);
    return structure.vertices.length + structure.faces.length;
  });

  const ownMesh = buildOwn(soup, createDeterministicIdentifierSource());
  const libraryStructure = buildLibraryFromSoup(soup);
  const ownNavigation = measureOperation(() => {
    let total = 0;
    for (let face = 0; face < ownMesh.faceIds.length; face += 1) {
      total += faceHalfEdgeLoop(ownMesh, face).length;
    }
    return total;
  });
  const libraryNavigation = measureOperation(() => {
    let total = 0;
    for (const face of libraryStructure.faces) {
      total += libraryFaceLoop(face).length;
    }
    return total;
  });

  // Edit runs consume prebuilt meshes so the measurement isolates the edit.
  const ownEditInputs = Array.from({ length: EDIT_RUN_COUNT }, () => {
    const source = createDeterministicIdentifierSource();
    return { mesh: buildOwn(soup, source), source };
  });
  let ownEditIndex = 0;
  const ownSplitEdit = measureOperation(() => {
    const input = ownEditInputs[ownEditIndex];
    ownEditIndex += 1;
    if (!input) {
      throw new Error("Edit run exceeded prebuilt inputs.");
    }
    const result = splitFaceBetweenCorners(input.mesh, 0, 0, 2, input.source);
    if (!result.success) {
      throw new Error(`${result.code}: ${result.message}`);
    }
    return result.value.mesh.faceIds.length;
  });

  const libraryEditInputs = Array.from({ length: EDIT_RUN_COUNT }, () =>
    buildLibraryFromSoup(soup),
  );
  let libraryEditIndex = 0;
  const libraryCutFaceEdit = measureOperation(() => {
    const structure = libraryEditInputs[libraryEditIndex];
    libraryEditIndex += 1;
    if (!structure) {
      throw new Error("Edit run exceeded prebuilt inputs.");
    }
    const face = structure.faces[0];
    if (!face) {
      throw new Error("Corpus face missing.");
    }
    const vertices = libraryFaceLoop(face).map((halfedge) => halfedge.vertex);
    const first = vertices[0];
    const third = vertices[2];
    if (!first || !third) {
      throw new Error("Split vertices missing.");
    }
    structure.cutFace(face, first, third, true);
    return structure.faces.length;
  });

  const ownSerializationRoundtrip = measureOperation(() => {
    const restored = deserializeEditableMesh(serializeEditableMesh(ownMesh));
    if (!restored.success) {
      throw new Error(`${restored.code}: ${restored.message}`);
    }
    return restored.value.faceIds.length;
  });

  return {
    corpus: name,
    ownBuild,
    libraryBuild,
    ownNavigation,
    libraryNavigation,
    ownSplitEdit,
    libraryCutFaceEdit,
    ownSerializationRoundtrip,
    librarySerialization: "not run — library exposes no serialization API",
  };
}

describe("MIX-012 spike — medições do corpus (evidência, não gate de tempo)", () => {
  it("mede build, navegação, edição e serialização nos dois candidatos", () => {
    const corpora: { name: string; soup: PolygonSoup }[] = [
      { name: "cube-fixture", soup: cubeSoupFromFixture(fixture.unitCube) },
      { name: "open-plane-2x2", soup: openPlaneSoup() },
      { name: "concave-hexagon", soup: concaveNGonSoup() },
      {
        name: `quad-grid-${GRID_RESOLUTION}x${GRID_RESOLUTION}`,
        soup: quadGridSoup(GRID_RESOLUTION),
      },
    ];
    const measurements = corpora.map(({ name, soup }) => measureCorpus(name, soup));

    const gridSoup = quadGridSoup(GRID_RESOLUTION);
    const ownGrid = buildOwn(gridSoup, createDeterministicIdentifierSource());
    const expectedGridVertices = (GRID_RESOLUTION + 1) ** 2;
    const expectedGridFaces = GRID_RESOLUTION ** 2;
    expect(ownGrid.vertexIds.length).toBe(expectedGridVertices);
    expect(ownGrid.faceIds.length).toBe(expectedGridFaces);
    expect(ownGrid.halfEdgeIds.length).toBe(4 * expectedGridFaces + 4 * GRID_RESOLUTION);

    const ownRetainedBytesExact = retainedRecordBytes(ownGrid);
    const ownRetainedHeapApprox = measureRetainedHeapPerBuild(
      () => buildOwn(gridSoup, createDeterministicIdentifierSource()),
      HEAP_SAMPLE_COUNT,
    );
    const libraryRetainedHeapApprox = measureRetainedHeapPerBuild(
      () => buildLibraryFromSoup(gridSoup),
      HEAP_SAMPLE_COUNT,
    );

    // A/A control: the same own build measured twice; drift bounds the noise.
    const aaControlFirst = measureOperation(() => {
      const mesh = buildOwn(gridSoup, createDeterministicIdentifierSource());
      return mesh.faceIds.length;
    });
    const aaControlSecond = measureOperation(() => {
      const mesh = buildOwn(gridSoup, createDeterministicIdentifierSource());
      return mesh.faceIds.length;
    });

    for (const measurement of measurements) {
      for (const summary of [
        measurement.ownBuild,
        measurement.libraryBuild,
        measurement.ownNavigation,
        measurement.libraryNavigation,
        measurement.ownSplitEdit,
        measurement.libraryCutFaceEdit,
        measurement.ownSerializationRoundtrip,
      ]) {
        expect(Number.isFinite(summary.minMilliseconds)).toBe(true);
        expect(summary.minMilliseconds).toBeGreaterThanOrEqual(0);
        expect(summary.medianMilliseconds).toBeGreaterThanOrEqual(summary.minMilliseconds);
        expect(summary.maxMilliseconds).toBeGreaterThanOrEqual(summary.p90Milliseconds);
        expect(summary.checksum).toBeGreaterThan(0);
      }
    }
    expect(ownRetainedBytesExact).toBeGreaterThan(0);
    expect(Number.isFinite(ownRetainedHeapApprox)).toBe(true);
    expect(Number.isFinite(libraryRetainedHeapApprox)).toBe(true);

    console.info(
      JSON.stringify(
        {
          environment: environmentReport(),
          methodology: {
            warmupRunsDiscarded: 3,
            measuredRuns: 7,
            heapSampleCount: HEAP_SAMPLE_COUNT,
            editRunCount: EDIT_RUN_COUNT,
            heapMethod: "retained heapUsed delta / count, no forced GC (approximate)",
          },
          measurements,
          memory: {
            corpus: `quad-grid-${GRID_RESOLUTION}x${GRID_RESOLUTION}`,
            ownRetainedBytesExact,
            ownRetainedHeapApproxPerBuild: ownRetainedHeapApprox,
            libraryRetainedHeapApproxPerBuild: libraryRetainedHeapApprox,
          },
          aaControl: {
            first: aaControlFirst,
            second: aaControlSecond,
            medianDriftPercent:
              (100 * (aaControlSecond.medianMilliseconds - aaControlFirst.medianMilliseconds)) /
              aaControlFirst.medianMilliseconds,
          },
        },
        null,
        2,
      ),
    );
  });
});
