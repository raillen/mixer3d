import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
import baseConfig from "../playwright.config.ts";

/**
 * F-20 benchmark (MIX-011): executa SOMENTE tests/perf contra o mesmo bundle de
 * produção (vite build + preview) do gate e2e. Separado do test:e2e para não
 * misturar medições de performance com os gates funcionais; o relatório medido
 * é gravado em artifacts/perf-report.json (benchmark report, não promessa de metas).
 */
export default defineConfig({
  ...baseConfig,
  testDir: fileURLToPath(new URL(".", import.meta.url)),
  testMatch: ["**/*.spec.ts"],
});
