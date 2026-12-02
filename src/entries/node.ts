import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
// Import attributes `with { type: "json" }`: exigência do Node ESM nativo (MIX-004
// diferido, resolvido em MIX-008). Vite 8/vitest/tsc aceitam a sintaxe; o bundle
// browser nunca importa este entry (guarda mixer3d-reject-server-only-modules).
import replayFixture from "../../docs/10-contracts/fixtures/foundation-replay.json" with { type: "json" };
import documentFixture from "../../docs/10-contracts/fixtures/document-v1.json" with { type: "json" };
import type { CliHostPorts } from "../automation/cli/run-cli.ts";
import type { TrustedStorageConfig } from "../automation/cli/replay-fixture.ts";
import type { ProjectStorage } from "../infrastructure/storage/project-storage.ts";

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

/**
 * Os 3 contratos canônicos abaixo são importados por src/application SEM import
 * attributes (escopo congelado de MIX-004/007); o Node ESM nativo exige o atributo.
 * Este hook síncrono traduz SOMENTE essa whitelist (dado confiável do repo, validado
 * por JSON.parse) em módulo ES com default export — mesma tradução que Vite/vitest já
 * fazem. Qualquer outra URL (fora do repo, node_modules, require() CJS, .json
 * arbitrário) e imports COM atributo caem no loader nativo. Dados de fixture/envelope
 * nunca viram módulo: entram por stdin e são parseados como dados pelo CLI.
 */
const CONTRACT_JSON_URLS: ReadonlySet<string> = new Set(
  [
    "../../docs/10-contracts/foundation-commands.json",
    "../../docs/10-contracts/command-envelope.schema.json",
    "../../src/application/commands/draft-2020-12-meta-schema.bundle.json",
  ].map((relativePath) => new URL(relativePath, import.meta.url).href),
);

function registerJsonLoadHook(): void {
  registerHooks({
    load(url, context, nextLoad) {
      // No require() CJS o hook também dispara com importAttributes undefined em
      // runtime (o tipo @types/node declara o campo obrigatório). O cast alarga para
      // o union real e o optional chain cobre o caminho CJS (review F01, sondado).
      const importAttributes = context.importAttributes as
        Record<string, string | undefined> | undefined;
      if (CONTRACT_JSON_URLS.has(url) && importAttributes?.type !== "json") {
        const text = readFileSync(fileURLToPath(url), "utf8");
        JSON.parse(text);
        return { format: "module", source: `export default ${text};`, shortCircuit: true };
      }
      return nextLoad(url, context);
    },
  });
}

type StdinRead =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "exceeded" }
  | { readonly kind: "absent" };

/** Cap de transporte do adapter ANTES do parse (o dispatcher também impõe o seu). */
async function readStdinWithinCap(cap: number): Promise<StdinRead> {
  if (process.stdin.isTTY) {
    return { kind: "absent" };
  }
  const chunks: Buffer[] = [];
  let total = 0;
  // stdin em modo binário entrega Buffers (Uint8Array); o cast tipa o iterável.
  for await (const chunk of process.stdin as AsyncIterable<Uint8Array>) {
    const buffer = Buffer.from(chunk);
    total += buffer.length;
    if (total > cap) {
      process.stdin.destroy();
      return { kind: "exceeded" };
    }
    chunks.push(buffer);
  }
  return { kind: "text", text: Buffer.concat(chunks).toString("utf8") };
}

/** Composição explícita do host Node: adapters concretos + config confiável do fixture. */
async function composeCliPorts(): Promise<CliHostPorts> {
  const { readTrustedHostConfig } = await import("../automation/cli/replay-fixture.ts");
  const { createMemoryProjectStorage } =
    await import("../infrastructure/storage/memory-project-storage.ts");
  const { createNodeProjectStorage } =
    await import("../infrastructure/storage/node-project-storage.ts");
  const { createNodeSha256 } = await import("../infrastructure/storage/node-sha256.ts");
  const createStorage = (config: TrustedStorageConfig): ProjectStorage =>
    config.kind === "memory"
      ? createMemoryProjectStorage()
      : createNodeProjectStorage({
          rootDirectory: config.rootDirectory,
          grants: new Map(Object.entries(config.grants)),
        });
  return {
    hash: createNodeSha256(),
    createStorage,
    trustedHost: readTrustedHostConfig(replayFixture.host),
    goldens: Object.fromEntries(
      documentFixture.validCases.map((testCase) => [testCase.identifier, testCase.canonicalJson]),
    ),
  };
}

async function runCliEntrypoint(argv: readonly string[]): Promise<void> {
  registerJsonLoadHook();
  const { runCli, cliErrorResult } = await import("../automation/cli/run-cli.ts");
  const { CLI_EXIT_INVALID_INPUT } = await import("../automation/cli/cli-exit-codes.ts");
  const { REQUEST_BYTE_CAP } = await import("../application/transactions/command-dispatcher.ts");
  const needsStdin =
    argv[0] === "commands" &&
    (argv[1] === "execute" || argv[1] === "query" || argv[1] === "replay");
  let stdinText: string | null = null;
  if (needsStdin) {
    const read = await readStdinWithinCap(REQUEST_BYTE_CAP);
    if (read.kind === "exceeded") {
      const result = cliErrorResult(
        "RESOURCE_LIMIT",
        `stdin excede o cap de ${REQUEST_BYTE_CAP} bytes antes do parse.`,
        CLI_EXIT_INVALID_INPUT,
      );
      process.stdout.write(result.stdout);
      process.stderr.write(result.stderr);
      process.exitCode = result.exitCode;
      return;
    }
    stdinText = read.kind === "text" ? read.text : null;
  }
  const result = await runCli(argv, stdinText, await composeCliPorts());
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.exitCode;
}

const argv = process.argv.slice(2);
if (argv.length === 0) {
  // Sem argumentos: relatório de runtime headless (comportamento preservado de MIX-001).
  process.stdout.write(`${JSON.stringify(collectRuntimeReport(), null, 2)}\n`);
} else {
  await runCliEntrypoint(argv).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    process.stdout.write(`${JSON.stringify({ error: { code: "INTERNAL_ERROR", message } })}\n`);
    process.stderr.write(`cli: INTERNAL_ERROR: ${message}\n`);
    process.exitCode = 4;
  });
}
