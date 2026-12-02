import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const engineDirectory = fileURLToPath(new URL("../../src/engine", import.meta.url));
const enginePrefix = `${resolve(engineDirectory)}${sep}`;

const forbiddenSpecifier =
  /(?:^|\/)(?:three|svelte|application|rendering|automation|interface|infrastructure|editor|experience)(?:\/|$)|^node:|^@modelcontextprotocol\//;

const importSpecifierPattern =
  /\bfrom\s+["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|\bimport\s+["']([^"']+)["']/g;

function listEngineFiles(): string[] {
  return readdirSync(engineDirectory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => resolve(entry.parentPath, entry.name));
}

function specifiersOf(filePath: string): string[] {
  const source = readFileSync(filePath, "utf8");
  return [...source.matchAll(importSpecifierPattern)].flatMap((match) =>
    [match[1], match[2], match[3]].filter((specifier) => specifier !== undefined),
  );
}

describe("fronteira de imports do engine", () => {
  const engineFiles = listEngineFiles();

  it("encontra os módulos do engine", () => {
    expect(engineFiles.length).toBeGreaterThan(0);
  });

  it("importa apenas caminhos relativos .ts dentro de src/engine", () => {
    const violations: string[] = [];

    for (const file of engineFiles) {
      const displayName = relative(engineDirectory, file);
      for (const specifier of specifiersOf(file)) {
        if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
          violations.push(`${displayName}: import não relativo "${specifier}"`);
          continue;
        }
        if (!specifier.endsWith(".ts")) {
          violations.push(`${displayName}: import sem extensão .ts "${specifier}"`);
        }
        if (forbiddenSpecifier.test(specifier)) {
          violations.push(`${displayName}: dependência proibida "${specifier}"`);
        }

        const resolved = resolve(dirname(file), specifier);
        if (!resolved.startsWith(enginePrefix)) {
          violations.push(`${displayName}: import escapa do engine "${specifier}"`);
        } else if (!existsSync(resolved)) {
          violations.push(`${displayName}: import inexistente "${specifier}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
