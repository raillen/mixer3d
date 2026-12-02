import {
  createFoundationStorageRegistry,
  type CommandRegistry,
} from "../../application/commands/command-registry.ts";
import type {
  CommandDiagnostic,
  DiagnosticCode,
} from "../../application/commands/command-validation.ts";
import { createCommandDispatcher } from "../../application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../../application/transactions/command-response.ts";
import { isRecord } from "../../engine/mathematics/value-guards.ts";
import type { ProjectStorage } from "../../infrastructure/storage/project-storage.ts";
import type { Sha256Port } from "../../infrastructure/storage/sha256-port.ts";
import {
  CLI_EXIT_INTERNAL,
  CLI_EXIT_INVALID_INPUT,
  CLI_EXIT_SUCCESS,
  exitCodeForResponse,
} from "./cli-exit-codes.ts";
import { parseArgv, type CliCommand } from "./cli-arguments.ts";
import { composeTrustedStorage } from "./granted-storage.ts";
import { createQueueIdentifierGenerator } from "./identifier-queue.ts";
import type { TrustedHostConfig, TrustedStorageConfig } from "./replay-fixture.ts";
import { runFixtureReplay } from "./replay-runner.ts";

/**
 * Ports do host (entry Node/testes): adapters concretos e configuração confiável
 * (capabilities/queues/goldens) são injetados; a automation só traduz envelopes e
 * dirige o dispatcher — nenhuma lógica de domínio duplicada, nenhum bypass de auth.
 */
export interface CliHostPorts {
  readonly hash: Sha256Port;
  readonly createStorage: (config: TrustedStorageConfig) => ProjectStorage;
  readonly trustedHost: TrustedHostConfig;
  readonly goldens: Readonly<Record<string, string>>;
}

/** stdout = somente JSON; stderr = logs/diagnósticos; exit codes do contrato §CLI. */
export interface CliResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * CLI command-first (automation-and-evidence.md §CLI): list/describe/execute/query/
 * replay sobre o MESMO dispatcher da UI/testes. Chamadas isoladas não compartilham
 * estado entre processos; replay mantém dispatcher vivo em processo. Nenhum path
 * livre no envelope; arquivos só por resourceIdentifier opaco com grant do host.
 */
export async function runCli(
  argv: readonly string[],
  stdinText: string | null,
  ports: CliHostPorts,
): Promise<CliResult> {
  try {
    return await dispatchCliCommand(parseArgv(argv), stdinText, ports);
  } catch (error) {
    return cliErrorResult(
      "INTERNAL_ERROR",
      error instanceof Error ? error.message : String(error),
      CLI_EXIT_INTERNAL,
    );
  }
}

async function dispatchCliCommand(
  command: CliCommand,
  stdinText: string | null,
  ports: CliHostPorts,
): Promise<CliResult> {
  if (command.kind === "usage") {
    return cliErrorResult("INVALID_INPUT", command.message, CLI_EXIT_INVALID_INPUT);
  }
  if (command.kind === "replay") {
    return runReplayCommand(stdinText, ports);
  }
  const registry = createIsolatedRegistry(ports);
  if (command.kind === "list") {
    return successResult({
      commands: registry.listAvailable().map(({ descriptor }) => ({
        identifier: descriptor.identifier,
        kind: descriptor.kind,
        schemaVersion: descriptor.schemaVersion,
        scope: descriptor.scope,
        title: descriptor.title,
        description: descriptor.description,
        requiredCapabilities: descriptor.requiredCapabilities,
      })),
    });
  }
  if (command.kind === "describe") {
    return describeCommand(registry, command.identifier);
  }
  return runEnvelopeCommand(command, stdinText, registry, ports);
}

/** Registry da composição completa (18 handlers); discovery ordenado available-only. */
function createIsolatedRegistry(ports: CliHostPorts): CommandRegistry {
  return createFoundationStorageRegistry(
    composeTrustedStorage(ports.trustedHost.storage, ports.createStorage),
    ports.hash,
  );
}

function describeCommand(registry: CommandRegistry, identifier: string): CliResult {
  const entry = registry.resolve(identifier);
  if (entry === null) {
    return cliErrorResult(
      "NOT_FOUND",
      `descriptor "${identifier}" não registrado.`,
      CLI_EXIT_INVALID_INPUT,
    );
  }
  const { descriptor, binding } = entry;
  return successResult({
    identifier: descriptor.identifier,
    schemaVersion: descriptor.schemaVersion,
    kind: descriptor.kind,
    scope: descriptor.scope,
    title: descriptor.title,
    description: descriptor.description,
    requiredCapabilities: descriptor.requiredCapabilities,
    inputSchema: descriptor.inputSchema,
    outputSchema: descriptor.outputSchema,
    examples: descriptor.examples,
    availability: binding.availability,
    undoPolicy: binding.undoPolicy,
    ...(binding.requiresAsyncDispatch === true ? { requiresAsyncDispatch: true } : {}),
  });
}

/**
 * execute/query: envelope JSON crudo de stdin vai ao dispatcher (cap/parse/validação
 * são autoridade do pipeline). O adapter só acrescenta o gate de kind: descriptor de
 * query não passa por execute e vice-versa (read-only não é burlável).
 */
async function runEnvelopeCommand(
  command: Extract<CliCommand, { readonly kind: "execute" | "query" }>,
  stdinText: string | null,
  registry: CommandRegistry,
  ports: CliHostPorts,
): Promise<CliResult> {
  if (stdinText === null) {
    return cliErrorResult(
      "INVALID_INPUT",
      `commands ${command.kind} exige envelope JSON em stdin.`,
      CLI_EXIT_INVALID_INPUT,
    );
  }
  const gate = kindGate(registry, stdinText, command.kind === "execute" ? "command" : "query");
  if (gate !== null) {
    return gate;
  }
  const hostDiagnostics: CommandDiagnostic[] = [];
  const dispatcher = createCommandDispatcher({
    registry,
    clients: ports.trustedHost.clients,
    createIdentifier: createQueueIdentifierGenerator(ports.trustedHost.identifierQueues),
    reportError: (diagnostic) => hostDiagnostics.push(diagnostic),
    hash: ports.hash,
  });
  const response = await dispatcher.dispatchAsync(command.clientIdentifier, stdinText);
  return responseResult(response, hostDiagnostics);
}

function kindGate(
  registry: CommandRegistry,
  stdinText: string,
  allowedKind: "command" | "query",
): CliResult | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdinText);
  } catch {
    // JSON malformado é rejeitado pelo próprio dispatcher (INVALID_INPUT canônico).
    return null;
  }
  if (!isRecord(parsed) || typeof parsed.commandIdentifier !== "string") {
    return null;
  }
  const entry = registry.resolve(parsed.commandIdentifier);
  if (entry === null || entry.descriptor.kind === allowedKind) {
    return null;
  }
  return cliErrorResult(
    "INVALID_INPUT",
    `descriptor "${parsed.commandIdentifier}" é ${entry.descriptor.kind}; commands ${allowedKind === "command" ? "execute" : "query"} só aceita ${allowedKind}.`,
    CLI_EXIT_INVALID_INPUT,
  );
}

async function runReplayCommand(stdinText: string | null, ports: CliHostPorts): Promise<CliResult> {
  if (stdinText === null) {
    return cliErrorResult(
      "INVALID_INPUT",
      "commands replay exige fixture JSON em stdin.",
      CLI_EXIT_INVALID_INPUT,
    );
  }
  let fixture: unknown;
  try {
    fixture = JSON.parse(stdinText);
  } catch {
    return cliErrorResult("INVALID_INPUT", "JSON malformado no fixture.", CLI_EXIT_INVALID_INPUT);
  }
  const outcome = await runFixtureReplay(fixture, {
    hash: ports.hash,
    createStorage: ports.createStorage,
    goldens: ports.goldens,
  });
  if (outcome.kind === "invalidFixture") {
    return cliErrorResult("INVALID_INPUT", outcome.message, CLI_EXIT_INVALID_INPUT);
  }
  const report = outcome.report;
  const stderr = [
    ...report.steps
      .filter((step) => !step.passed)
      .map((step) => `cli: step "${step.stepIdentifier}": ${step.failures.join("; ")}\n`),
    ...report.hostDiagnostics.map(
      (diagnostic) => `cli: host ${diagnostic.code}: ${diagnostic.message}\n`,
    ),
  ].join("");
  return {
    exitCode: report.passed ? CLI_EXIT_SUCCESS : CLI_EXIT_INVALID_INPUT,
    stdout: `${JSON.stringify(report)}\n`,
    stderr,
  };
}

function responseResult(
  response: CommandResponse,
  hostDiagnostics: readonly CommandDiagnostic[],
): CliResult {
  const stderr = [...response.diagnostics, ...hostDiagnostics]
    .map((diagnostic) => `cli: ${diagnostic.code}: ${diagnostic.message}\n`)
    .join("");
  return {
    exitCode: exitCodeForResponse(response),
    stdout: `${JSON.stringify(response)}\n`,
    stderr,
  };
}

function successResult(value: unknown): CliResult {
  return { exitCode: CLI_EXIT_SUCCESS, stdout: `${JSON.stringify(value)}\n`, stderr: "" };
}

/** Resultado de erro canônico (stdout JSON + stderr log); o entry reusa no cap de stdin. */
export function cliErrorResult(code: DiagnosticCode, message: string, exitCode: number): CliResult {
  return {
    exitCode,
    stdout: `${JSON.stringify({ error: { code, message } })}\n`,
    stderr: `cli: ${code}: ${message}\n`,
  };
}
