import { describe, expect, it } from "vitest";
import {
  createCustomWorkplaneFrame,
  DEFAULT_SNAP_CONFIGURATION,
  DEFAULT_WORKPLANE_FRAME,
  findSnapCandidate,
  presetWorkplaneFrame,
  type SnapObjectGeometry,
} from "../../src/engine/geometry/spatial-snap.ts";

const BOX_OBJECT: SnapObjectGeometry = {
  objectIdentifier: "box-1",
  vertices: [
    [0, 0, 0],
    [2, 0, 0],
    [2, 2, 0],
    [0, 2, 0],
  ],
  edges: [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
  ],
  faces: [[0, 1, 2, 3]],
};

describe("spatial-snap", () => {
  it("prioriza vertex > midpoint > edge > faceCenter > grid dentro da tolerância", () => {
    const nearVertex = findSnapCandidate(
      [0.05, 0.02, 0],
      [BOX_OBJECT],
      DEFAULT_WORKPLANE_FRAME,
      DEFAULT_SNAP_CONFIGURATION,
    );
    expect(nearVertex.success).toBe(true);
    if (nearVertex.success) {
      expect(nearVertex.value.snapped).toBe(true);
      expect(nearVertex.value.kind).toBe("vertex");
      expect(nearVertex.value.position).toEqual([0, 0, 0]);
      expect(nearVertex.value.sourceElementIndex).toBe(0);
    }

    const nearMidpoint = findSnapCandidate(
      [1.04, 0.03, 0],
      [BOX_OBJECT],
      DEFAULT_WORKPLANE_FRAME,
      DEFAULT_SNAP_CONFIGURATION,
    );
    expect(nearMidpoint.success).toBe(true);
    if (nearMidpoint.success) {
      expect(nearMidpoint.value.kind).toBe("midpoint");
      expect(nearMidpoint.value.position).toEqual([1, 0, 0]);
    }

    const nearEdge = findSnapCandidate(
      [0.45, 0.04, 0],
      [BOX_OBJECT],
      DEFAULT_WORKPLANE_FRAME,
      DEFAULT_SNAP_CONFIGURATION,
    );
    expect(nearEdge.success).toBe(true);
    if (nearEdge.success) {
      expect(nearEdge.value.kind).toBe("edge");
      expect(nearEdge.value.position[0]).toBeCloseTo(0.45, 5);
      expect(nearEdge.value.position[1]).toBeCloseTo(0, 5);
    }

    const nearFaceCenter = findSnapCandidate(
      [1.05, 1.02, 0.05],
      [BOX_OBJECT],
      DEFAULT_WORKPLANE_FRAME,
      DEFAULT_SNAP_CONFIGURATION,
    );
    expect(nearFaceCenter.success).toBe(true);
    if (nearFaceCenter.success) {
      expect(nearFaceCenter.value.kind).toBe("faceCenter");
      expect(nearFaceCenter.value.position).toEqual([1, 1, 0]);
    }

    const nearGrid = findSnapCandidate(
      [5.02, 0.03, -2.99],
      [BOX_OBJECT],
      DEFAULT_WORKPLANE_FRAME,
      DEFAULT_SNAP_CONFIGURATION,
    );
    expect(nearGrid.success).toBe(true);
    if (nearGrid.success) {
      expect(nearGrid.value.kind).toBe("grid");
      expect(nearGrid.value.position).toEqual([5, 0, -3]);
    }
  });

  it("respeita desabilitação, workplane preset e workplane customizado", () => {
    const disabled = findSnapCandidate([0.01, 0.01, 0], [BOX_OBJECT], DEFAULT_WORKPLANE_FRAME, {
      ...DEFAULT_SNAP_CONFIGURATION,
      enabled: false,
    });
    expect(disabled.success).toBe(true);
    if (disabled.success) {
      expect(disabled.value.snapped).toBe(false);
      expect(disabled.value.kind).toBe("none");
    }

    const xy = presetWorkplaneFrame("worldXY");
    expect(xy.normal).toEqual([0, 0, 1]);

    const custom = createCustomWorkplaneFrame([1, 2, 3], [0, 0, 2]);
    expect(custom.success).toBe(true);
    if (custom.success) {
      expect(custom.value.normal).toEqual([0, 0, 1]);
      const gridOnCustom = findSnapCandidate(
        [1.24, 2.26, 3],
        [],
        custom.value,
        DEFAULT_SNAP_CONFIGURATION,
      );
      expect(gridOnCustom.success).toBe(true);
      if (gridOnCustom.success) {
        expect(gridOnCustom.value.kind).toBe("grid");
        expect(gridOnCustom.value.position[0]).toBeCloseTo(1.25, 5);
        expect(gridOnCustom.value.position[1]).toBeCloseTo(2.25, 5);
        expect(gridOnCustom.value.position[2]).toBeCloseTo(3, 5);
      }
    }

    const zeroNormal = createCustomWorkplaneFrame([0, 0, 0], [0, 0, 0]);
    expect(zeroNormal.success).toBe(false);
  });
});
