import { describe, expect, it } from "vitest";
import { isServerOnlyModule } from "../vite.config";

describe("browser bundle module guard", () => {
  it("rejects Node builtins, MCP adapters and the Node entry", () => {
    expect(isServerOnlyModule("node:fs")).toBe(true);
    expect(isServerOnlyModule("fs")).toBe(true);
    expect(isServerOnlyModule("@modelcontextprotocol/sdk/server")).toBe(true);
    expect(isServerOnlyModule("/workspace/mixer3d/src/entries/node.ts")).toBe(true);
  });

  it("allows browser modules", () => {
    expect(isServerOnlyModule("three")).toBe(false);
    expect(isServerOnlyModule("./rendering/compatibility-scene.ts")).toBe(false);
  });
});
