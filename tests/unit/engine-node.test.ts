import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const executeFile = promisify(execFile);
const smokePath = fileURLToPath(new URL("../headless/engine-smoke.ts", import.meta.url));

describe("engine headless", () => {
  it("executa o engine real no Node sem DOM, renderer ou SDK", async () => {
    const { stdout, stderr } = await executeFile(process.execPath, [smokePath]);

    expect(stderr).toBe("");
    const report: unknown = JSON.parse(stdout);
    expect(report).toMatchObject({
      runtime: "node",
      hasDocument: false,
      hasWebGl2Context: false,
      topology: { vertexCount: 8, edgeCount: 12, faceCount: 6, triangleCount: 12 },
      minimum: [1, -2, -3],
      maximum: [3, 2, 3],
    });
  });
});
