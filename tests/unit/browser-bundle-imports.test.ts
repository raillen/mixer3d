import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda estática do grafo browser (complementa a guarda de build do Vite):
 * módulos alcançados pelo entry browser nunca importam builtins Node, SDK MCP,
 * automation ou o entry Node.
 */
const BROWSER_FILES = ["src/entries/browser.ts", "src/interface", "src/rendering"];

function collectFiles(root: string): string[] {
  const status = statSync(root);
  if (status.isFile()) {
    return [root];
  }
  const files: string[] = [];
  for (const entry of readdirSync(root)) {
    const path = join(root, entry);
    if (statSync(path).isDirectory()) {
      files.push(...collectFiles(path));
    } else if (path.endsWith(".ts") || path.endsWith(".svelte")) {
      files.push(path);
    }
  }
  return files;
}

const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /from\s+["']node:/,
  /import\s*\(\s*["']node:/,
  /require\s*\(\s*["']node:/,
  /from\s+["']@modelcontextprotocol\//,
  /from\s+["'][^"']*\/automation\//,
  /from\s+["'][^"']*entries\/node/,
];

describe("browser bundle import guard (fonte)", () => {
  it("entry/interface/rendering/storage browser não importam Node/MCP/automation", () => {
    const files = BROWSER_FILES.flatMap(collectFiles);
    const storageFiles = readdirSync("src/infrastructure/storage")
      .filter((name) => name.startsWith("browser-"))
      .map((name) => join("src/infrastructure/storage", name));
    const violations: string[] = [];
    for (const file of [...files, ...storageFiles]) {
      const content = readFileSync(file, "utf8");
      for (const pattern of FORBIDDEN_PATTERNS) {
        if (pattern.test(content)) {
          violations.push(`${file}: ${pattern.source}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
