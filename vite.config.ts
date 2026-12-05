import { isBuiltin } from "node:module";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, type Plugin } from "vite";

export function isServerOnlyModule(moduleIdentifier: string): boolean {
  const normalizedIdentifier = moduleIdentifier.replaceAll("\\", "/");
  return (
    isBuiltin(moduleIdentifier) ||
    moduleIdentifier.startsWith("@modelcontextprotocol/") ||
    normalizedIdentifier.endsWith("/src/entries/node.ts") ||
    normalizedIdentifier.endsWith("/src/entries/mcp.ts")
  );
}

function rejectServerOnlyModules(): Plugin {
  return {
    name: "mixer3d-reject-server-only-modules",
    enforce: "pre",
    resolveId(source) {
      if (isServerOnlyModule(source)) {
        this.error(`Server-only module in browser bundle: ${source}`);
      }
      return null;
    },
    generateBundle(_outputOptions, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== "chunk") {
          continue;
        }

        for (const moduleIdentifier of Object.keys(output.modules)) {
          if (isServerOnlyModule(moduleIdentifier)) {
            this.error(`Server-only module in browser bundle: ${moduleIdentifier}`);
          }
        }
      }
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [svelte(), rejectServerOnlyModules()],
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
  },
});
