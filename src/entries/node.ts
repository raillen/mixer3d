interface NodeRuntimeReport {
  readonly runtime: "node";
  readonly nodeVersion: string;
  readonly platform: NodeJS.Platform;
  readonly architecture: string;
  readonly hasDocument: boolean;
  readonly hasWebGl2Context: boolean;
}

function collectRuntimeReport(): NodeRuntimeReport {
  return {
    runtime: "node",
    nodeVersion: process.version,
    platform: process.platform,
    architecture: process.arch,
    hasDocument: "document" in globalThis,
    hasWebGl2Context: "WebGL2RenderingContext" in globalThis,
  };
}

process.stdout.write(`${JSON.stringify(collectRuntimeReport(), null, 2)}\n`);
