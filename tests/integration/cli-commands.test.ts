import { describe, expect, it } from "vitest";
import replayFixture from "../../docs/10-contracts/fixtures/foundation-replay.json";
import documentFixture from "../../docs/10-contracts/fixtures/document-v1.json";
import { runCli, type CliHostPorts } from "../../src/automation/cli/run-cli.ts";
import {
  CLI_EXIT_CANCELLED,
  CLI_EXIT_INTERNAL,
  CLI_EXIT_INVALID_INPUT,
  CLI_EXIT_REJECTED,
  CLI_EXIT_SUCCESS,
  exitCodeForDiagnosticCode,
  exitCodeForResponse,
} from "../../src/automation/cli/cli-exit-codes.ts";
import { readTrustedHostConfig } from "../../src/automation/cli/replay-fixture.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeProjectStorage } from "../../src/infrastructure/storage/node-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import { REQUEST_BYTE_CAP } from "../../src/application/transactions/command-dispatcher.ts";

/** Portas do host de teste: mesma composição do entry Node (config confiável do fixture). */
function createTestPorts(): CliHostPorts {
  return {
    hash: createNodeSha256(),
    createStorage: (config) =>
      config.kind === "memory"
        ? createMemoryProjectStorage()
        : createNodeProjectStorage({
            rootDirectory: config.rootDirectory,
            grants: new Map(Object.entries(config.grants)),
          }),
    trustedHost: readTrustedHostConfig(replayFixture.host),
    goldens: Object.fromEntries(
      documentFixture.validCases.map((testCase) => [testCase.identifier, testCase.canonicalJson]),
    ),
  };
}

function envelope(commandIdentifier: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    commandIdentifier,
    schemaVersion: 1,
    requestIdentifier: "request-1",
    arguments: {},
    ...extra,
  });
}

function parseStdout(stdout: string): unknown {
  // stdout deve conter exatamente um valor JSON (uma linha).
  expect(stdout.endsWith("\n")).toBe(true);
  expect(stdout.trimEnd().split("\n")).toHaveLength(1);
  return JSON.parse(stdout);
}

describe("CLI commands list/describe (descoberta ordenada available-only)", () => {
  it("list anuncia os 36 handlers disponíveis, ordenados por identifier, sem planned", async () => {
    const result = await runCli(["commands", "list"], null, createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_SUCCESS);
    expect(result.stderr).toBe("");
    const parsed = parseStdout(result.stdout) as {
      commands: { identifier: string; kind: string }[];
    };
    const identifiers = parsed.commands.map((command) => command.identifier);
    expect(identifiers).toHaveLength(36);
    expect(identifiers).toEqual([...identifiers].sort());
    expect(identifiers).toContain("project.save");
    expect(identifiers).toContain("project.open");
    expect(parsed.commands.filter((command) => command.kind === "query")).toHaveLength(11);
    expect(parsed.commands.filter((command) => command.kind === "command")).toHaveLength(25);
  });

  it("describe devolve descriptor completo: schemas, capabilities, availability, examples", async () => {
    const result = await runCli(
      ["commands", "describe", "object.transform"],
      null,
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_SUCCESS);
    expect(result.stderr).toBe("");
    const parsed = parseStdout(result.stdout) as Record<string, unknown>;
    expect(parsed.identifier).toBe("object.transform");
    expect(parsed.kind).toBe("command");
    expect(parsed.availability).toBe("available");
    expect(parsed.undoPolicy).toBe("authoring");
    expect(parsed.inputSchema).toBeTypeOf("object");
    expect(parsed.outputSchema).toBeTypeOf("object");
    expect(Array.isArray(parsed.examples)).toBe(true);
    expect(parsed.requiredCapabilities).toContain("document.write");
  });

  it("describe de project.save expõe requiresAsyncDispatch (I/O externo)", async () => {
    const result = await runCli(["commands", "describe", "project.save"], null, createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_SUCCESS);
    expect((parseStdout(result.stdout) as Record<string, unknown>).requiresAsyncDispatch).toBe(
      true,
    );
  });

  it("describe de identifier desconhecido → NOT_FOUND, exit 2, stdout JSON de erro", async () => {
    const result = await runCli(
      ["commands", "describe", "no.suchCommand"],
      null,
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    const parsed = parseStdout(result.stdout) as { error: { code: string } };
    expect(parsed.error.code).toBe("NOT_FOUND");
    expect(result.stderr).toContain("NOT_FOUND");
  });
});

describe("CLI execute/query (envelope stdin → dispatcher, gate de kind, exit codes)", () => {
  it("execute project.create → applied revision 0 com ID determinístico da fila", async () => {
    const result = await runCli(
      ["commands", "execute"],
      envelope("project.create", { arguments: { name: "CLI project", units: "meters" } }),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_SUCCESS);
    expect(result.stderr).toBe("");
    const response = parseStdout(result.stdout) as CommandResponse;
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(0);
    expect(response.output?.documentIdentifier).toBe("document-001");
  });

  it("query object.list → ok read-only; cliente readOnly também consulta", async () => {
    const ports = createTestPorts();
    const owner = await runCli(["commands", "query"], envelope("object.list"), ports);
    expect(owner.exitCode).toBe(CLI_EXIT_SUCCESS);
    expect((parseStdout(owner.stdout) as CommandResponse).status).toBe("ok");
    const readOnly = await runCli(
      ["commands", "query", "--client", "readOnly"],
      envelope("object.list"),
      ports,
    );
    expect(readOnly.exitCode).toBe(CLI_EXIT_SUCCESS);
    expect(readOnly.stderr).toBe("");
  });

  it("query project.getSummary sem documento → NOT_AVAILABLE, exit 3 (negócio)", async () => {
    const result = await runCli(
      ["commands", "query"],
      envelope("project.getSummary"),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_REJECTED);
    const response = parseStdout(result.stdout) as CommandResponse;
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("NOT_AVAILABLE");
    expect(result.stderr).toContain("NOT_AVAILABLE");
  });

  it("execute de descriptor query é barrado pelo gate de kind (read-only não burlável)", async () => {
    const result = await runCli(
      ["commands", "execute"],
      envelope("object.list"),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    const parsed = parseStdout(result.stdout) as { error: { code: string; message: string } };
    expect(parsed.error.code).toBe("INVALID_INPUT");
    expect(parsed.error.message).toContain("query");
  });

  it("query de descriptor command é barrado pelo gate de kind", async () => {
    const result = await runCli(
      ["commands", "query"],
      envelope("project.create", { arguments: { name: "X", units: "meters" } }),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    expect((parseStdout(result.stdout) as { error: { code: string } }).error.code).toBe(
      "INVALID_INPUT",
    );
  });

  it("execute com cliente readOnly → PERMISSION_DENIED exit 3, revision null (não divulga estado)", async () => {
    const result = await runCli(
      ["commands", "execute", "--client", "readOnly"],
      envelope("project.create", { arguments: { name: "X", units: "meters" } }),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_REJECTED);
    const response = parseStdout(result.stdout) as CommandResponse;
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(response.documentRevision).toBeNull();
  });

  it("cliente desconhecido pelo host → PERMISSION_DENIED exit 3", async () => {
    const result = await runCli(
      ["commands", "execute", "--client", "intruder"],
      envelope("project.create", { arguments: { name: "X", units: "meters" } }),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_REJECTED);
    expect((parseStdout(result.stdout) as CommandResponse).diagnostics[0]?.code).toBe(
      "PERMISSION_DENIED",
    );
  });

  it("JSON malformado no stdin → rejected INVALID_INPUT canônico do dispatcher, exit 2", async () => {
    const result = await runCli(["commands", "execute"], "{not-json", createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    const response = parseStdout(result.stdout) as CommandResponse;
    expect(response.status).toBe("rejected");
    expect(response.requestIdentifier).toBeNull();
    expect(response.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(result.stderr).toContain("INVALID_INPUT");
  });

  it("comando desconhecido → UNKNOWN_COMMAND exit 2 antes do input", async () => {
    const result = await runCli(
      ["commands", "execute"],
      envelope("no.suchCommand"),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    expect((parseStdout(result.stdout) as CommandResponse).diagnostics[0]?.code).toBe(
      "UNKNOWN_COMMAND",
    );
  });

  it("request acima do cap de 256 KiB → RESOURCE_LIMIT exit 2 antes do parse", async () => {
    const result = await runCli(
      ["commands", "execute"],
      "x".repeat(REQUEST_BYTE_CAP + 1),
      createTestPorts(),
    );
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    expect((parseStdout(result.stdout) as CommandResponse).diagnostics[0]?.code).toBe(
      "RESOURCE_LIMIT",
    );
  });

  it("stdin ausente para execute/query/replay → INVALID_INPUT exit 2", async () => {
    const ports = createTestPorts();
    for (const subcommand of ["execute", "query", "replay"] as const) {
      const result = await runCli(["commands", subcommand], null, ports);
      expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
      expect((parseStdout(result.stdout) as { error: { code: string } }).error.code).toBe(
        "INVALID_INPUT",
      );
    }
  });
});

describe("CLI usage/argv e separação stdout/stderr", () => {
  it("argv inválido → exit 2 com erro JSON em stdout e usage em stderr", async () => {
    const ports = createTestPorts();
    const invalidArgv: readonly (readonly string[])[] = [
      [],
      ["commands"],
      ["commands", "bogus"],
      ["commands", "list", "extra"],
      ["commands", "describe"],
      ["commands", "describe", "a", "b"],
      ["commands", "execute", "--bogus"],
      ["commands", "execute", "--client"],
      ["commands", "execute", "--client", "--x"],
      ["commands", "replay", "extra"],
      ["not-commands", "list"],
    ];
    for (const argv of invalidArgv) {
      const result = await runCli(argv, null, ports);
      expect(result.exitCode, JSON.stringify(argv)).toBe(CLI_EXIT_INVALID_INPUT);
      const parsed = parseStdout(result.stdout) as { error: { code: string } };
      expect(parsed.error.code).toBe("INVALID_INPUT");
      expect(result.stderr.length).toBeGreaterThan(0);
    }
  });

  it("sucesso não escreve nada em stderr; stdout é JSON puro", async () => {
    const result = await runCli(["commands", "list"], null, createTestPorts());
    expect(result.stderr).toBe("");
    expect(() => parseStdout(result.stdout)).not.toThrow();
  });
});

describe("mapeamento de exit codes do contrato (0/2/3/4/5)", () => {
  it("diagnósticos de input/contrato → 2; negócio → 3; IO/internal → 4; cancelled → 5", () => {
    expect(exitCodeForDiagnosticCode("INVALID_INPUT")).toBe(CLI_EXIT_INVALID_INPUT);
    expect(exitCodeForDiagnosticCode("UNKNOWN_COMMAND")).toBe(CLI_EXIT_INVALID_INPUT);
    expect(exitCodeForDiagnosticCode("UNSUPPORTED_SCHEMA_VERSION")).toBe(CLI_EXIT_INVALID_INPUT);
    expect(exitCodeForDiagnosticCode("RESOURCE_LIMIT")).toBe(CLI_EXIT_INVALID_INPUT);
    expect(exitCodeForDiagnosticCode("INVALID_DOCUMENT")).toBe(CLI_EXIT_INVALID_INPUT);
    expect(exitCodeForDiagnosticCode("STALE_REVISION")).toBe(CLI_EXIT_REJECTED);
    expect(exitCodeForDiagnosticCode("PERMISSION_DENIED")).toBe(CLI_EXIT_REJECTED);
    expect(exitCodeForDiagnosticCode("NOT_FOUND")).toBe(CLI_EXIT_REJECTED);
    expect(exitCodeForDiagnosticCode("CONFLICT")).toBe(CLI_EXIT_REJECTED);
    expect(exitCodeForDiagnosticCode("IO_ERROR")).toBe(CLI_EXIT_INTERNAL);
    expect(exitCodeForDiagnosticCode("INTERNAL_ERROR")).toBe(CLI_EXIT_INTERNAL);
    expect(exitCodeForDiagnosticCode("CANCELLED")).toBe(CLI_EXIT_CANCELLED);
  });

  it("status ok/applied/noChange → 0; cancelled → 5; rejected usa o diagnóstico primário", () => {
    const base = {
      requestIdentifier: "r",
      documentRevision: null,
      changedIdentifiers: [],
      diagnostics: [],
    };
    expect(exitCodeForResponse({ ...base, status: "ok", output: {} })).toBe(CLI_EXIT_SUCCESS);
    expect(exitCodeForResponse({ ...base, status: "applied", output: {} })).toBe(CLI_EXIT_SUCCESS);
    expect(exitCodeForResponse({ ...base, status: "noChange", output: {} })).toBe(CLI_EXIT_SUCCESS);
    expect(exitCodeForResponse({ ...base, status: "cancelled" })).toBe(CLI_EXIT_CANCELLED);
    expect(
      exitCodeForResponse({
        ...base,
        status: "rejected",
        diagnostics: [
          { code: "STALE_REVISION", severity: "error", message: "stale", relatedIdentifiers: [] },
        ],
      }),
    ).toBe(CLI_EXIT_REJECTED);
    expect(
      exitCodeForResponse({
        ...base,
        status: "rejected",
        diagnostics: [
          { code: "IO_ERROR", severity: "error", message: "io", relatedIdentifiers: [] },
        ],
      }),
    ).toBe(CLI_EXIT_INTERNAL);
  });
});
