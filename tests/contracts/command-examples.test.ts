import { describe, expect, it } from "vitest";
import {
  validateArguments,
  validateOutput,
} from "../../src/application/commands/command-validation.ts";
import { checkMetaSchema } from "../../src/application/commands/schema-validator.ts";
import type { JsonObject } from "../../src/application/commands/command-descriptor.ts";
import {
  compileDescriptor,
  descriptors,
  expectValidationSuccess,
} from "./contract-test-helpers.ts";

const identityTransform = {
  translation: [0, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
} as const;

const sceneObjectOutput = {
  identifier: "object-001",
  name: "Cube",
  geometryIdentifier: "geometry-001",
  parentIdentifier: null,
  transform: identityTransform,
  visible: true,
  locked: false,
} as const;

const projectSummaryOutput = {
  documentIdentifier: "document-001",
  name: "Cube exercise",
  units: "meters",
  objectCount: 1,
  geometryCount: 1,
  dirty: true,
} as const;

const viewOutput = {
  camera: { position: [3, 2.4, 3.6], target: [0, 0, 0], projection: "perspective" },
  shading: "solid",
  tool: "select",
} as const;

/** Um output válido ilustrativo por descriptor (fixtures de teste, não segunda fonte de schema). */
const validOutputs: Readonly<Record<string, JsonObject>> = {
  "project.create": projectSummaryOutput,
  "project.getSummary": projectSummaryOutput,
  "object.createPrimitive": { objectIdentifier: "object-001", geometryIdentifier: "geometry-001" },
  "object.list": { items: [sceneObjectOutput], total: 1 },
  "object.inspect": {
    object: sceneObjectOutput,
    geometry: {
      vertices: [
        [-0.5, -0.5, -0.5],
        [0.5, -0.5, -0.5],
        [0.5, 0.5, -0.5],
        [-0.5, 0.5, -0.5],
        [-0.5, -0.5, 0.5],
        [0.5, -0.5, 0.5],
        [0.5, 0.5, 0.5],
        [-0.5, 0.5, 0.5],
      ],
      faces: [
        { vertexIndices: [0, 3, 2, 1], normal: [0, 0, -1] },
        { vertexIndices: [4, 5, 6, 7], normal: [0, 0, 1] },
      ],
    },
    topology: { vertexCount: 8, edgeCount: 12, faceCount: 6, triangleCount: 12 },
    localBounds: { minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] },
    worldBounds: { minimum: [-0.5, -0.5, -0.5], maximum: [0.5, 0.5, 0.5] },
  },
  "object.convertToEditableMesh": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 8,
    faceCount: 6,
  },
  "object.transform": { objectIdentifier: "object-001", transform: identityTransform },
  "selection.set": { objectIdentifiers: ["object-001"], activeObjectIdentifier: "object-001" },
  "selection.get": { objectIdentifiers: [], activeObjectIdentifier: null },
  "history.get": { undoCount: 0, redoCount: 0, canUndo: false, canRedo: false },
  "history.undo": { undoCount: 0, redoCount: 1, canUndo: false, canRedo: true },
  "history.redo": { undoCount: 1, redoCount: 0, canUndo: true, canRedo: false },
  "geometry.validate": { valid: true, checkedObjectCount: 1 },
  "project.save": {
    savedRevision: 1,
    contentDigest: "a".repeat(64),
    durability: "confirmed",
  },
  "project.open": { ...projectSummaryOutput, dirty: false },
  "tool.begin": {
    previewIdentifier: "preview-001",
    sourceRevision: 1,
    previewRevision: 0,
    canCommit: true,
    proposedTransform: identityTransform,
  },
  "tool.update": {
    previewIdentifier: "preview-001",
    sourceRevision: 1,
    previewRevision: 1,
    canCommit: true,
    proposedTransform: identityTransform,
  },
  "tool.commit": { objectIdentifier: "object-001", transform: identityTransform },
  "tool.cancel": { previewIdentifier: "preview-001", cancelled: true },
  "view.get": viewOutput,
  "view.set": viewOutput,
  "view.frame": viewOutput,
  "object.measure": {
    objectIdentifier: "object-001",
    units: "meters",
    quality: "exactForRepresentation",
    method: "evaluated-aabb",
    localSize: [1, 1, 1],
    worldSize: [1, 1, 1],
  },
  "mesh.getTopology": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    sourceKind: "editableMesh",
    topology: { vertexCount: 4, edgeCount: 4, faceCount: 1, triangleCount: 2 },
    boundaryLoopCount: 1,
    vertices: [
      { identifier: "vertex-001", index: 0, position: [0, 0, 0] },
      { identifier: "vertex-002", index: 1, position: [1, 0, 0] },
      { identifier: "vertex-003", index: 2, position: [1, 1, 0] },
      { identifier: "vertex-004", index: 3, position: [0, 1, 0] },
    ],
    edges: [
      {
        identifier: "edge-001",
        index: 0,
        vertexIndices: [0, 1],
        vertexIdentifiers: ["vertex-001", "vertex-002"],
        isBoundary: true,
      },
    ],
    faces: [
      {
        identifier: "face-001",
        index: 0,
        vertexIndices: [0, 1, 2, 3],
        vertexIdentifiers: ["vertex-001", "vertex-002", "vertex-003", "vertex-004"],
        normal: [0, 0, 1],
        isBoundaryAdjacent: true,
      },
    ],
  },
  "mesh.extrudeFaces": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 12,
    edgeCount: 20,
    faceCount: 10,
    createdVertexIdentifiers: ["vertex-009", "vertex-010", "vertex-011", "vertex-012"],
    createdFaceIdentifiers: ["face-007", "face-008", "face-009", "face-010"],
    deletedIdentifiers: [],
    remap: [
      {
        oldIdentifier: "face-001",
        newIdentifiers: ["face-001", "face-007", "face-008", "face-009", "face-010"],
      },
    ],
  },
  "mesh.insetFaces": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 12,
    edgeCount: 20,
    faceCount: 10,
    createdVertexIdentifiers: ["vertex-009", "vertex-010", "vertex-011", "vertex-012"],
    createdFaceIdentifiers: ["face-007", "face-008", "face-009", "face-010"],
    deletedIdentifiers: [],
    remap: [
      {
        oldIdentifier: "face-001",
        newIdentifiers: ["face-001", "face-007", "face-008", "face-009", "face-010"],
      },
    ],
  },
  "mesh.mergeVertices": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 7,
    edgeCount: 11,
    faceCount: 5,
    createdVertexIdentifiers: [],
    createdFaceIdentifiers: [],
    deletedIdentifiers: ["vertex-002", "face-006"],
    remap: [
      { oldIdentifier: "vertex-002", newIdentifiers: ["vertex-001"] },
      { oldIdentifier: "face-006", newIdentifiers: [] },
    ],
  },
  "mesh.deleteElements": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 8,
    edgeCount: 12,
    faceCount: 5,
    createdVertexIdentifiers: [],
    createdFaceIdentifiers: [],
    deletedIdentifiers: ["face-001"],
    remap: [{ oldIdentifier: "face-001", newIdentifiers: [] }],
  },
  "mesh.splitFace": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 8,
    edgeCount: 13,
    faceCount: 7,
    createdVertexIdentifiers: [],
    createdFaceIdentifiers: ["face-007"],
    deletedIdentifiers: [],
    remap: [{ oldIdentifier: "face-001", newIdentifiers: ["face-001", "face-007"] }],
  },
  "mesh.bevelEdges": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 10,
    edgeCount: 15,
    faceCount: 7,
    createdVertexIdentifiers: ["vertex-009", "vertex-010", "vertex-011", "vertex-012"],
    createdFaceIdentifiers: ["face-007"],
    deletedIdentifiers: ["vertex-001"],
    remap: [{ oldIdentifier: "edge-001", newIdentifiers: ["face-007"] }],
  },
  "mesh.loopCut": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 12,
    edgeCount: 20,
    faceCount: 10,
    createdVertexIdentifiers: ["vertex-009", "vertex-010", "vertex-011", "vertex-012"],
    createdFaceIdentifiers: ["face-007", "face-008", "face-009", "face-010"],
    deletedIdentifiers: ["edge-001"],
    remap: [{ oldIdentifier: "face-001", newIdentifiers: ["face-001", "face-007"] }],
    cutQuadCount: 4,
    stopReason: "closedLoop",
  },
  "mesh.bridge": {
    objectIdentifier: "object-001",
    geometryIdentifier: "geometry-001",
    vertexCount: 16,
    edgeCount: 28,
    faceCount: 14,
    createdVertexIdentifiers: [],
    createdFaceIdentifiers: ["face-011", "face-012", "face-013", "face-014"],
    deletedIdentifiers: [],
    remap: [{ oldIdentifier: "edge-001", newIdentifiers: ["face-011"] }],
  },
  "snap.get": {
    snap: {
      enabled: true,
      modes: ["vertex", "midpoint", "edge", "faceCenter", "grid"],
      gridStep: 0.25,
      angleStepDegrees: 15,
      distanceTolerance: 0.35,
    },
    workplane: {
      preset: "worldXZ",
      origin: [0, 0, 0],
      right: [1, 0, 0],
      up: [0, 0, 1],
      normal: [0, 1, 0],
    },
  },
  "snap.configure": {
    snap: {
      enabled: true,
      modes: ["vertex", "grid"],
      gridStep: 0.5,
      angleStepDegrees: 30,
      distanceTolerance: 0.35,
    },
    workplane: {
      preset: "worldXZ",
      origin: [0, 0, 0],
      right: [1, 0, 0],
      up: [0, 0, 1],
      normal: [0, 1, 0],
    },
  },
  "snap.findCandidate": {
    snapped: true,
    kind: "vertex",
    sourceObjectIdentifier: "object-001",
    sourceElementIndex: 0,
    position: [0, 0, 0],
    distance: 0.05,
  },
  "workplane.set": {
    snap: {
      enabled: true,
      modes: ["vertex", "midpoint", "edge", "faceCenter", "grid"],
      gridStep: 0.25,
      angleStepDegrees: 15,
      distanceTolerance: 0.35,
    },
    workplane: {
      preset: "worldXY",
      origin: [0, 0, 0],
      right: [1, 0, 0],
      up: [0, 1, 0],
      normal: [0, 0, 1],
    },
  },
};

describe("exemplos e schemas dos 36 descriptors canônicos", () => {
  it.each(descriptors)("$identifier: examples validam contra o inputSchema", (descriptor) => {
    const compiled = compileDescriptor(descriptor.identifier);
    expect(descriptor.examples.length).toBeGreaterThan(0);
    for (const example of descriptor.examples) {
      expectValidationSuccess(validateArguments(compiled, example));
    }
  });

  it.each(descriptors)("$identifier: output válido valida contra o outputSchema", (descriptor) => {
    const output = validOutputs[descriptor.identifier];
    expect(output).toBeDefined();
    const compiled = compileDescriptor(descriptor.identifier);
    expectValidationSuccess(validateOutput(compiled, output));
  });

  it.each(descriptors)("$identifier: schemas passam no meta-schema vendorizado", (descriptor) => {
    expect(checkMetaSchema(descriptor.inputSchema)).toEqual([]);
    expect(checkMetaSchema(descriptor.outputSchema)).toEqual([]);
  });

  it("cobre exatamente 25 commands e 11 queries", () => {
    expect(descriptors.filter((descriptor) => descriptor.kind === "command")).toHaveLength(25);
    expect(descriptors.filter((descriptor) => descriptor.kind === "query")).toHaveLength(11);
  });
});
