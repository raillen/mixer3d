import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";

const rootDirectory = fileURLToPath(new URL("..", import.meta.url));

/**
 * Gates browser (MIX-010): e2e/visual/a11y contra o bundle de produção
 * (vite build + preview). Chromium headless com SwiftShader para WebGL 2 real.
 * Specs .spec.ts NÃO são coletados pelo vitest (include *.test.ts).
 */
export default defineConfig({
  testDir: ".",
  testMatch: ["e2e/**/*.spec.ts", "visual/**/*.spec.ts", "accessibility/**/*.spec.ts"],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  // *.local é gitignored: saída temporária do Playwright não entra no repo nem no prettier.
  outputDir: fileURLToPath(new URL(".artifacts.local", import.meta.url)),
  use: {
    baseURL: "http://127.0.0.1:4173",
    acceptDownloads: true,
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    cwd: rootDirectory,
  },
});
