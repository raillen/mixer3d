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
};

describe("exemplos e schemas dos 23 descriptors canônicos", () => {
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

  it("cobre exatamente 15 commands e 8 queries", () => {
    expect(descriptors.filter((descriptor) => descriptor.kind === "command")).toHaveLength(15);
    expect(descriptors.filter((descriptor) => descriptor.kind === "query")).toHaveLength(8);
  });
});
