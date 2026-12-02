import { evaluateCube } from "../../src/engine/geometry/cube.ts";
import { calculateWorldBounds } from "../../src/engine/geometry/world-bounds.ts";

const cube = evaluateCube({ kind: "cube", dimensions: [2, 4, 6] });
if (!cube.success) {
  throw new Error(`${cube.fieldPath}: ${cube.message}`);
}

const bounds = calculateWorldBounds(cube.value, {
  translation: [2, 0, 0],
  rotation: [0, 0, 0, 1],
  scale: [1, 1, 1],
});
if (!bounds.success) {
  throw new Error(`${bounds.fieldPath}: ${bounds.message}`);
}

process.stdout.write(
  JSON.stringify({
    runtime: "node",
    hasDocument: "document" in globalThis,
    hasWebGl2Context: "WebGL2RenderingContext" in globalThis,
    topology: cube.value.topology,
    minimum: bounds.value.minimum,
    maximum: bounds.value.maximum,
  }),
);
