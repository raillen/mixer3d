import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const executeFile = promisify(execFile);
const entryPath = fileURLToPath(new URL("../src/entries/node.ts", import.meta.url));

describe("node entry", () => {
  it("runs headlessly and reports the environment as JSON", async () => {
    const { stdout, stderr } = await executeFile(process.execPath, [entryPath]);

    expect(stderr).toBe("");
    const report: unknown = JSON.parse(stdout);
    expect(report).toMatchObject({
      runtime: "node",
      nodeVersion: process.version,
      hasDocument: false,
      hasWebGl2Context: false,
    });
  });
});
