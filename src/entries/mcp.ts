import { pathToFileURL } from "node:url";
import { registerJsonLoadHook } from "../automation/host/json-load-hook.ts";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CommandDiagnostic } from "../application/commands/command-validation.ts";
import type { CommandDispatcher } from "../application/transactions/command-dispatcher.ts";

/**
 * Cap do buffer de transporte stdio (~1 MiB, ADR-006 G8; default do SDK é 10 MiB).
 * O cap de envelope de 256 KiB do dispatcher (REQUEST_BYTE_CAP, pré-parse) permanece
 * autoridade: mensagens entre 256 KiB e 1 MiB chegam ao pipeline e são rejeitadas
 * canonicamente (RESOURCE_LIMIT); acima de 1 MiB o transporte fecha com erro.
 */
export const MCP_TRANSPORT_MAX_BUFFER_BYTES = 1024 * 1024;

export interface McpEntrypointComposition {
  // ADR-006: low-level Server ratificado; McpServer exige zod = segunda autoridade de schema, rejeitado.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  readonly server: Server;
  readonly dispatcher: CommandDispatcher;
  readonly hostDiagnostics: readonly CommandDiagnostic[];
}

/**
 * Composição do host MCP a partir da config confiável (mesmos ports do CLI). Uma conexão
 * stdio = uma identidade de cliente autenticada: `clientIdentifier` é config do host
 * (argv do processo), NUNCA argumento de tool. Default read-only (document.read); os
 * grants de write/save/open são opt-in explícitos do host. O grant store é o mapa
 * `clients` do host (mutável do lado do host → revogação efetiva no próximo dispatch).
 *
 * Imports dinâmicos: o hook JSON precisa estar registrado antes dos módulos que carregam
 * contratos sem atributo (mesma ordem do entry CLI). Testes in-process chamam esta
 * função sob Vite/vitest, onde o hook é desnecessário.
 */
export async function createMcpServerFromHostConfig(
  clientIdentifier: string,
): Promise<McpEntrypointComposition> {
  const { composeCliPorts } = await import("../automation/host/node-host-ports.ts");
  const { composeMcpDispatcher } = await import("../automation/mcp/mcp-host.ts");
  const { createMcpServer } = await import("../automation/mcp/mcp-server.ts");
  const ports = await composeCliPorts();
  if (!ports.trustedHost.clients.has(clientIdentifier)) {
    throw new Error(`client "${clientIdentifier}" não configurado pelo host.`);
  }
  const { registry, dispatcher, hostDiagnostics } = composeMcpDispatcher(ports);
  const server = createMcpServer({ registry, dispatcher, clientIdentifier });
  return { server, dispatcher, hostDiagnostics };
}

// Executa somente como módulo principal (spawn `node src/entries/mcp.ts [client]`);
// importar em testes não conecta stdio nem toca stdout do processo de teste.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  registerJsonLoadHook();
  // Identity default read-only: o cliente "readOnly" da config confiável tem document.read.
  const clientIdentifier = process.argv[2] ?? "readOnly";
  try {
    const { server } = await createMcpServerFromHostConfig(clientIdentifier);
    await server.connect(
      new StdioServerTransport(undefined, undefined, {
        maxBufferSize: MCP_TRANSPORT_MAX_BUFFER_BYTES,
      }),
    );
  } catch (error) {
    // stdout é protocol-only: falha de composição vai para stderr, nunca para stdout.
    console.error(`mcp: INTERNAL_ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
