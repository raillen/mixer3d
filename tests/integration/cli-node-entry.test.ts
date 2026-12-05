import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
// Regressão do item diferido de MIX-004: import attributes `with { type: "json" }
// sob Vite 8/vitest (este arquivo é transformado pelo vitest) e sob Node nativo
// (os subprocessos abaixo executam o entry real, que importa JSON com atributos).
import catalog from "../../docs/10-contracts/foundation-commands.json" with { type: "json" };
import replayFixture from "../../docs/10-contracts/fixtures/foundation-replay.json" with { type: "json" };
import { REQUEST_BYTE_CAP } from "../../src/application/transactions/command-dispatcher.ts";

const entryPath = fileURLToPath(new URL("../../src/entries/node.ts", import.meta.url));

function runNodeCli(args: readonly string[], input?: string) {
  return spawnSync(process.execPath, [entryPath, ...args], {
    input,
    encoding: "utf8",
    timeout: 60_000,
  });
}

function createEnvelope(commandIdentifier: string, argumentsValue: unknown = {}): string {
  return JSON.stringify({
    commandIdentifier,
    schemaVersion: 1,
    requestIdentifier: "request-1",
    arguments: argumentsValue,
  });
}

describe("import attributes de JSON canônico (MIX-004 diferido → MIX-008 resolvido)", () => {
  it('Vite 8/vitest aceitam `with { type: "json" }` no import do catálogo', () => {
    expect(catalog.catalogVersion).toBe(1);
    expect(catalog.commands).toHaveLength(36);
  });
});

describe("entry Node nativo — CLI subprocess (stdout JSON, stderr logs, exit codes)", () => {
  it("commands list: exit 0, stderr vazio, 36 comandos disponíveis ordenados", () => {
    const child = runNodeCli(["commands", "list"]);
    expect(child.status).toBe(0);
    expect(child.stderr).toBe("");
    const parsed = JSON.parse(child.stdout) as { commands: { identifier: string }[] };
    const identifiers = parsed.commands.map((command) => command.identifier);
    expect(identifiers).toHaveLength(36);
    expect(identifiers).toEqual([...identifiers].sort());
  });

  it("commands describe: exit 0 com schemas; desconhecido → exit 2 NOT_FOUND", () => {
    const found = runNodeCli(["commands", "describe", "object.transform"]);
    expect(found.status).toBe(0);
    expect(found.stderr).toBe("");
    const descriptor = JSON.parse(found.stdout) as { kind: string; inputSchema: unknown };
    expect(descriptor.kind).toBe("command");
    expect(descriptor.inputSchema).toBeTypeOf("object");
    const missing = runNodeCli(["commands", "describe", "no.suchCommand"]);
    expect(missing.status).toBe(2);
    expect((JSON.parse(missing.stdout) as { error: { code: string } }).error.code).toBe(
      "NOT_FOUND",
    );
  });

  it("commands execute: project.create applied exit 0; malformado/unknown exit 2", () => {
    const created = runNodeCli(
      ["commands", "execute"],
      createEnvelope("project.create", { name: "Subprocess project", units: "meters" }),
    );
    expect(created.status).toBe(0);
    expect(created.stderr).toBe("");
    const response = JSON.parse(created.stdout) as {
      status: string;
      output: { documentIdentifier: string };
    };
    expect(response.status).toBe("applied");
    expect(response.output.documentIdentifier).toBe("document-001");
    const malformed = runNodeCli(["commands", "execute"], "{broken");
    expect(malformed.status).toBe(2);
    expect(
      (JSON.parse(malformed.stdout) as { diagnostics: { code: string }[] }).diagnostics[0]?.code,
    ).toBe("INVALID_INPUT");
    const unknown = runNodeCli(["commands", "execute"], createEnvelope("no.suchCommand"));
    expect(unknown.status).toBe(2);
    expect(
      (JSON.parse(unknown.stdout) as { diagnostics: { code: string }[] }).diagnostics[0]?.code,
    ).toBe("UNKNOWN_COMMAND");
  });

  it("commands query: read-only ok exit 0; descriptor command barrado exit 2", () => {
    const queried = runNodeCli(["commands", "query"], createEnvelope("object.list"));
    expect(queried.status).toBe(0);
    expect(queried.stderr).toBe("");
    expect((JSON.parse(queried.stdout) as { status: string }).status).toBe("ok");
    const gated = runNodeCli(
      ["commands", "query"],
      createEnvelope("project.create", { name: "X", units: "meters" }),
    );
    expect(gated.status).toBe(2);
    expect((JSON.parse(gated.stdout) as { error: { code: string } }).error.code).toBe(
      "INVALID_INPUT",
    );
  });

  it("commands replay: 23 passos do fixture canônico, exit 0, stderr vazio", () => {
    const child = runNodeCli(["commands", "replay"], JSON.stringify(replayFixture));
    expect(child.status).toBe(0);
    expect(child.stderr).toBe("");
    const report = JSON.parse(child.stdout) as {
      passed: boolean;
      stepCount: number;
      finalState: { revision: number; dirty: boolean };
    };
    expect(report.passed).toBe(true);
    expect(report.stepCount).toBe(23);
    expect(report.finalState.revision).toBe(5);
    expect(report.finalState.dirty).toBe(false);
  });

  it("usage inválido: exit 2 com erro JSON em stdout e log em stderr", () => {
    const child = runNodeCli(["commands", "bogus"]);
    expect(child.status).toBe(2);
    expect((JSON.parse(child.stdout) as { error: { code: string } }).error.code).toBe(
      "INVALID_INPUT",
    );
    expect(child.stderr.length).toBeGreaterThan(0);
  });

  it("stdin acima do cap de transporte → RESOURCE_LIMIT exit 2 antes do parse", () => {
    const child = runNodeCli(["commands", "execute"], "x".repeat(REQUEST_BYTE_CAP + 1));
    expect(child.status).toBe(2);
    expect((JSON.parse(child.stdout) as { error: { code: string } }).error.code).toBe(
      "RESOURCE_LIMIT",
    );
  });

  it("replay com storage Node real: grants do host autorizam o arquivo de teste", () => {
    const rootDirectory = mkdtempSync(path.join(tmpdir(), "mixer3d-cli-entry-"));
    try {
      // Cópia mutável só para trocar o storage do host por grants Node de teste.
      const variant = JSON.parse(JSON.stringify(replayFixture)) as {
        host: { storage: unknown };
      };
      variant.host.storage = {
        kind: "node",
        rootDirectory,
        grants: { "fixture-file": "project.mixer3d" },
      };
      const child = runNodeCli(["commands", "replay"], JSON.stringify(variant));
      expect(child.status).toBe(0);
      expect(child.stderr).toBe("");
      expect((JSON.parse(child.stdout) as { passed: boolean }).passed).toBe(true);
      expect(existsSync(path.join(rootDirectory, "project.mixer3d"))).toBe(true);
    } finally {
      rmSync(rootDirectory, { recursive: true, force: true });
    }
  });
});

describe("hook JSON — whitelist e fallthrough (review MIX-008 F01/F02)", () => {
  const catalogUrl = pathToFileURL(
    fileURLToPath(new URL("../../docs/10-contracts/foundation-commands.json", import.meta.url)),
  ).href;

  it("require() CJS de .json arbitrário no processo do entry não quebra; whitelist sem atributo traduz fielmente", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "mixer3d-cli-hook-"));
    try {
      const arbitraryPath = path.join(directory, "arbitrary.json");
      writeFileSync(arbitraryPath, '{"probe":true}');
      const probePath = path.join(directory, "probe.mjs");
      writeFileSync(
        probePath,
        [
          `process.argv.splice(2, 0, "commands", "list");`,
          `await import(${JSON.stringify(pathToFileURL(entryPath).href)});`,
          `const { createRequire } = await import("node:module");`,
          `const require = createRequire(import.meta.url);`,
          `const data = require(${JSON.stringify(arbitraryPath)});`,
          `process.stdout.write("CJS_REQUIRE_OK:" + JSON.stringify(data) + "\\n");`,
          `const catalogModule = await import(${JSON.stringify(catalogUrl)});`,
          `process.stdout.write("WHITELIST_OK:" + catalogModule.default.catalogVersion + ":" + catalogModule.default.commands.length + "\\n");`,
        ].join("\n"),
      );
      const child = spawnSync(process.execPath, [probePath], { encoding: "utf8", timeout: 60_000 });
      expect(child.stderr).toBe("");
      expect(child.status).toBe(0);
      expect(child.stdout).toContain('CJS_REQUIRE_OK:{"probe":true}');
      expect(child.stdout).toContain("WHITELIST_OK:1:36");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("import sem atributo de .json fora da whitelist NÃO é interceptado (erro nativo)", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "mixer3d-cli-hook-native-"));
    try {
      const otherPath = path.join(directory, "other.json");
      writeFileSync(otherPath, '{"x":1}');
      const probePath = path.join(directory, "probe-native.mjs");
      writeFileSync(probePath, `await import(${JSON.stringify(pathToFileURL(otherPath).href)});\n`);
      const child = spawnSync(process.execPath, [probePath], { encoding: "utf8", timeout: 60_000 });
      expect(child.status).not.toBe(0);
      expect(child.stderr).toContain("ERR_IMPORT_ATTRIBUTE_MISSING");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
