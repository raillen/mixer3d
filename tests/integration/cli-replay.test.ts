import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import replayFixture from "../../docs/10-contracts/fixtures/foundation-replay.json";
import documentFixture from "../../docs/10-contracts/fixtures/document-v1.json";
import { runCli, type CliHostPorts } from "../../src/automation/cli/run-cli.ts";
import {
  CLI_EXIT_INVALID_INPUT,
  CLI_EXIT_SUCCESS,
} from "../../src/automation/cli/cli-exit-codes.ts";
import { readTrustedHostConfig } from "../../src/automation/cli/replay-fixture.ts";
import {
  matchesPartial,
  resolveFrom,
  resolvePointer,
} from "../../src/automation/cli/replay-references.ts";
import type { ReplayReport } from "../../src/automation/cli/replay-runner.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeProjectStorage } from "../../src/infrastructure/storage/node-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";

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

function fixtureText(): string {
  return JSON.stringify(replayFixture);
}

/** Cópia mutável do fixture para variantes negativas (dados de teste, não o canônico). */
interface MutableFixture {
  fixtureVersion: number;
  identifier: string;
  host: {
    clients: Record<string, { capabilities: string[] }>;
    identifierQueues: Record<string, string[]>;
    storage: unknown;
  };
  steps: {
    stepIdentifier: string;
    request: Record<string, unknown>;
    client?: string;
    expect: Record<string, unknown>;
  }[];
}

function cloneFixture(): MutableFixture {
  // JSON roundtrip do fixture canônico do repo; o cast tipa a cópia de teste.
  return JSON.parse(JSON.stringify(replayFixture)) as MutableFixture;
}

/** Acesso guardado por índice (noUncheckedIndexedAccess); a variante tem os 23 steps. */
function stepAt(fixture: MutableFixture, index: number): MutableFixture["steps"][number] {
  const step = fixture.steps[index];
  if (step === undefined) {
    throw new Error(`step ${index} ausente na variante de teste.`);
  }
  return step;
}

async function replayStdout(fixture: string, ports = createTestPorts()): Promise<ReplayReport> {
  const result = await runCli(["commands", "replay"], fixture, ports);
  return JSON.parse(result.stdout) as ReplayReport;
}

describe("CLI replay determinístico — 23 steps do foundation-replay.json", () => {
  it("executa os 23 passos com todos os expects do fixture; exit 0 e stderr vazio", async () => {
    const result = await runCli(["commands", "replay"], fixtureText(), createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_SUCCESS);
    expect(result.stderr).toBe("");
    const report = JSON.parse(result.stdout) as ReplayReport;
    expect(report.fixtureIdentifier).toBe("foundation-lifecycle-replay");
    expect(report.stepCount).toBe(23);
    expect(report.passed).toBe(true);
    expect(report.steps.map((step) => step.stepIdentifier)).toEqual(
      replayFixture.steps.map((step) => step.stepIdentifier),
    );
    for (const step of report.steps) {
      expect(step.failures, step.stepIdentifier).toEqual([]);
      expect(step.passed, step.stepIdentifier).toBe(true);
    }
    expect(report.hostDiagnostics).toEqual([]);
  });

  it("revisions/statuses por passo conferem com o fixture (F-06..F-13 via CLI)", async () => {
    const report = await replayStdout(fixtureText());
    expect(report.steps.map((step) => step.response.documentRevision)).toEqual([
      0,
      1,
      1,
      1,
      2,
      2,
      2,
      2,
      2,
      null,
      3,
      4,
      4,
      4,
      4,
      4,
      4,
      5,
      5,
      5,
      5,
      5,
      5,
    ]);
    expect(report.steps.map((step) => step.response.status)).toEqual([
      "applied",
      "applied",
      "ok",
      "applied",
      "applied",
      "applied",
      "rejected",
      "noChange",
      "rejected",
      "rejected",
      "applied",
      "applied",
      "applied",
      "applied",
      "applied",
      "applied",
      "applied",
      "applied",
      "rejected",
      "ok",
      "applied",
      "applied",
      "ok",
    ]);
    expect(report.finalState).toEqual({
      documentIdentifier: "document-001",
      revision: 5,
      undoCount: 0,
      redoCount: 0,
      dirty: false,
    });
  });

  it("captura IDs reais das filas determinísticas nos outputs (document/object/geometry)", async () => {
    const report = await replayStdout(fixtureText());
    const byStep = new Map(report.steps.map((step) => [step.stepIdentifier, step.response]));
    expect(byStep.get("create")?.output?.documentIdentifier).toBe("document-001");
    expect(byStep.get("cube")?.output?.objectIdentifier).toBe("object-001");
    expect(byStep.get("cube")?.output?.geometryIdentifier).toBe("geometry-001");
    // $from resolveu os IDs reais: inspect do objeto criado devolve o mesmo identifier.
    expect(byStep.get("inspect")?.output).toMatchObject({ object: { identifier: "object-001" } });
    expect(byStep.get("summary")?.output).toEqual({
      documentIdentifier: "document-001",
      name: "Foundation cube",
      units: "meters",
      objectCount: 1,
      geometryCount: 1,
      dirty: false,
    });
  });

  it("goldens canônicos por passo: undo==cube, redo==translated, open==cube (sem normalização)", async () => {
    const report = await replayStdout(fixtureText());
    const golden = (identifier: string): string => {
      const testCase = documentFixture.validCases.find(
        (candidate) => candidate.identifier === identifier,
      );
      if (testCase === undefined) {
        throw new Error(`golden "${identifier}" ausente.`);
      }
      return testCase.canonicalJson;
    };
    const byStep = new Map(
      report.steps.map((step) => [step.stepIdentifier, step.documentCanonicalJson]),
    );
    expect(byStep.get("create")).toBe(golden("empty"));
    expect(byStep.get("cube")).toBe(golden("cube"));
    expect(byStep.get("transform")).toBe(golden("translated"));
    expect(byStep.get("undo")).toBe(golden("cube"));
    expect(byStep.get("redo")).toBe(golden("translated"));
    expect(byStep.get("preview-second-commit")).toBe(golden("cube"));
    expect(byStep.get("open")).toBe(golden("cube"));
  });

  it("determinismo: duas execuções in-process produzem stdout byte-idêntico", async () => {
    const ports = createTestPorts();
    const first = await runCli(["commands", "replay"], fixtureText(), ports);
    const second = await runCli(["commands", "replay"], fixtureText(), ports);
    expect(first.stdout).toBe(second.stdout);
    expect(first.exitCode).toBe(second.exitCode);
  });
});

describe("CLI replay — storage Node real com grants do host (arquivo de teste autorizado)", () => {
  it("fixture kind node: 23 passos passam e o arquivo .mixer3d é gravado no root autorizado", async () => {
    const rootDirectory = mkdtempSync(path.join(tmpdir(), "mixer3d-cli-replay-"));
    try {
      const variant = cloneFixture();
      variant.host.storage = {
        kind: "node",
        rootDirectory,
        grants: { "fixture-file": "project.mixer3d" },
      };
      const result = await runCli(
        ["commands", "replay"],
        JSON.stringify(variant),
        createTestPorts(),
      );
      expect(result.exitCode).toBe(CLI_EXIT_SUCCESS);
      const report = JSON.parse(result.stdout) as ReplayReport;
      expect(report.passed).toBe(true);
      expect(report.stepCount).toBe(23);
      expect(existsSync(path.join(rootDirectory, "project.mixer3d"))).toBe(true);
    } finally {
      rmSync(rootDirectory, { recursive: true, force: true });
    }
  });

  it("grant ausente no adapter Node → save PERMISSION_DENIED e replay falha (exit 2)", async () => {
    const rootDirectory = mkdtempSync(path.join(tmpdir(), "mixer3d-cli-denied-"));
    try {
      const variant = cloneFixture();
      variant.host.storage = {
        kind: "node",
        rootDirectory,
        grants: {},
      };
      const result = await runCli(
        ["commands", "replay"],
        JSON.stringify(variant),
        createTestPorts(),
      );
      expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
      const report = JSON.parse(result.stdout) as ReplayReport;
      expect(report.passed).toBe(false);
      const save = report.steps.find((step) => step.stepIdentifier === "save");
      expect(save?.response.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
      expect(result.stderr).toContain("save");
    } finally {
      rmSync(rootDirectory, { recursive: true, force: true });
    }
  });
});

describe("CLI replay — negativos de fixture/referência/grant (sem shell/eval)", () => {
  it("JSON malformado no fixture → INVALID_INPUT exit 2", async () => {
    const result = await runCli(["commands", "replay"], "{oops", createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    expect((JSON.parse(result.stdout) as { error: { code: string } }).error.code).toBe(
      "INVALID_INPUT",
    );
  });

  it("$from para step inexistente → erro explícito exit 2 citando o step", async () => {
    const variant = cloneFixture();
    stepAt(variant, 1).request.documentIdentifier = {
      $from: "missing-step",
      pointer: "/output/documentIdentifier",
    };
    const result = await runCli(["commands", "replay"], JSON.stringify(variant), createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    const parsed = JSON.parse(result.stdout) as { error: { code: string; message: string } };
    expect(parsed.error.code).toBe("INVALID_INPUT");
    expect(parsed.error.message).toContain("missing-step");
  });

  it("resourceIdentifier sem grant do host (memory) → save PERMISSION_DENIED, replay exit 2", async () => {
    const variant = cloneFixture();
    stepAt(variant, 20).request.arguments = { resourceIdentifier: "not-granted" };
    const result = await runCli(["commands", "replay"], JSON.stringify(variant), createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
    const report = JSON.parse(result.stdout) as ReplayReport;
    expect(report.passed).toBe(false);
    const save = report.steps.find((step) => step.stepIdentifier === "save");
    expect(save?.response.status).toBe("rejected");
    expect(save?.response.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(save?.passed).toBe(false);
  });

  it("shapes inválidos de fixture são rejeitados na fronteira (exit 2)", async () => {
    const ports = createTestPorts();
    const invalidFixtures: readonly unknown[] = [
      { ...cloneFixture(), fixtureVersion: 2 },
      { ...cloneFixture(), steps: [] },
      (() => {
        const variant = cloneFixture();
        stepAt(variant, 1).stepIdentifier = "create";
        return variant;
      })(),
      (() => {
        const variant = cloneFixture();
        stepAt(variant, 0).expect.unknownExpectation = true;
        return variant;
      })(),
      (() => {
        const variant = cloneFixture();
        stepAt(variant, 0).expect.documentGolden = "nonexistent-golden";
        return variant;
      })(),
      (() => {
        const variant = cloneFixture();
        stepAt(variant, 0).expect.status = "bogus";
        return variant;
      })(),
    ];
    for (const fixture of invalidFixtures) {
      const result = await runCli(["commands", "replay"], JSON.stringify(fixture), ports);
      expect(result.exitCode).toBe(CLI_EXIT_INVALID_INPUT);
      expect((JSON.parse(result.stdout) as { error: { code: string } }).error.code).toBe(
        "INVALID_INPUT",
      );
    }
  });

  it("objeto {$from, pointer, extra} NÃO é referência: dado inerte rejeitado pelo schema", async () => {
    const variant = cloneFixture();
    stepAt(variant, 1).request.arguments = {
      name: { $from: "create", pointer: "/output/documentIdentifier", extra: true },
      kind: "cube",
      dimensions: [1, 1, 1],
    };
    // Só create+cube: sem steps downstream, o report mostra o cube rejeitado pelo schema.
    variant.steps = variant.steps.slice(0, 2);
    const report = await replayStdout(JSON.stringify(variant));
    const cube = report.steps.find((step) => step.stepIdentifier === "cube");
    expect(cube?.response.status).toBe("rejected");
    expect(cube?.response.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(report.passed).toBe(false);
  });

  it("strings com eval/shell no fixture são dados inertes (nunca instruções)", async () => {
    const variant = cloneFixture();
    const hostile = "eval('process.exit(99)') $(touch /tmp/mixer3d-pwned)";
    // requestIdentifier ecoa verbatim no response; não altera o documento (goldens intactos).
    stepAt(variant, 0).request.requestIdentifier = hostile;
    const result = await runCli(["commands", "replay"], JSON.stringify(variant), createTestPorts());
    expect(result.exitCode).toBe(CLI_EXIT_SUCCESS);
    const report = JSON.parse(result.stdout) as ReplayReport;
    expect(report.passed).toBe(true);
    expect(report.steps[0]?.response.requestIdentifier).toBe(hostile);
    expect(existsSync("/tmp/mixer3d-pwned")).toBe(false);
  });

  it("$from com keys de protótipo (constructor/toString/__proto__) → step desconhecido, exit 2 (F03)", async () => {
    const ports = createTestPorts();
    for (const key of ["constructor", "toString", "__proto__"]) {
      const variant = cloneFixture();
      stepAt(variant, 1).request.documentIdentifier = {
        $from: key,
        pointer: "/output/documentIdentifier",
      };
      const result = await runCli(["commands", "replay"], JSON.stringify(variant), ports);
      expect(result.exitCode, key).toBe(CLI_EXIT_INVALID_INPUT);
      const parsed = JSON.parse(result.stdout) as { error: { code: string; message: string } };
      expect(parsed.error.code).toBe("INVALID_INPUT");
      expect(parsed.error.message, key).toContain("step desconhecido");
    }
  });
});

describe("referências RFC 6901 e comparação parcial (unidades do runner)", () => {
  it("resolvePointer: raiz, escaping ~0/~1, índice de array e pointer inválido", () => {
    const value = { "a/b": { "c~d": 42 }, list: [{ identifier: "x" }] };
    expect(resolvePointer(value, "")).toBe(value);
    expect(resolvePointer(value, "/a~1b/c~0d")).toBe(42);
    expect(resolvePointer(value, "/list/0/identifier")).toBe("x");
    expect(() => resolvePointer(value, "invalid")).toThrow();
    expect(() => resolvePointer(7, "/x")).toThrow();
  });

  it("resolveFrom: resolve só {$from, pointer} exato contra responses anteriores", () => {
    const responses = {
      create: {
        requestIdentifier: "create",
        status: "applied",
        documentRevision: 0,
        changedIdentifiers: [],
        diagnostics: [],
        output: { documentIdentifier: "document-001" },
      },
    } as const satisfies Record<string, CommandResponse>;
    expect(
      resolveFrom({ id: { $from: "create", pointer: "/output/documentIdentifier" } }, responses),
    ).toEqual({ id: "document-001" });
    expect(resolveFrom({ $from: "create", pointer: "" }, responses)).toBe(responses.create);
    expect(() => resolveFrom({ $from: "later", pointer: "" }, responses)).toThrow("later");
    const lookalike = { $from: "create", pointer: "/output/documentIdentifier", extra: 1 };
    expect(resolveFrom(lookalike, responses)).toEqual(lookalike);
  });

  it("matchesPartial: objects parciais, arrays exatos (README dos fixtures)", () => {
    expect(matchesPartial({ a: 1, b: 2 }, { a: 1 })).toBe(true);
    expect(matchesPartial([1, 2, 3], [1, 2])).toBe(false);
    expect(matchesPartial([1, 2], [1, 2])).toBe(true);
    expect(matchesPartial({ a: [1, 2] }, { a: [1, 2] })).toBe(true);
    expect(matchesPartial(null, {})).toBe(false);
  });

  it("resolveFrom rejeita keys de protótipo mesmo com record plain (hasOwn, F03)", () => {
    const responses = {} as Record<string, CommandResponse>;
    for (const key of ["constructor", "toString", "__proto__"]) {
      expect(() => resolveFrom({ $from: key, pointer: "" }, responses)).toThrow(
        "step desconhecido",
      );
    }
  });
});
