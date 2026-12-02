// Hook JSON + composição de host compartilhados com o entry MCP (MIX-009); o bundle
// browser nunca importa este entry (guarda mixer3d-reject-server-only-modules).
import { registerJsonLoadHook } from "../automation/host/json-load-hook.ts";
import { composeCliPorts } from "../automation/host/node-host-ports.ts";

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
