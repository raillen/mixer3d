import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { validateEnvelopeResponse } from "../../src/application/commands/command-validation.ts";
import type { CommandDiagnostic } from "../../src/application/commands/command-validation.ts";
import type { CommandDispatcher } from "../../src/application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import type { CliHostPorts } from "../../src/automation/cli/run-cli.ts";
import { readTrustedHostConfig } from "../../src/automation/cli/replay-fixture.ts";
import { composeMcpDispatcher } from "../../src/automation/mcp/mcp-host.ts";
import { createMcpServer } from "../../src/automation/mcp/mcp-server.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeProjectStorage } from "../../src/infrastructure/storage/node-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import { isRecord } from "../../src/engine/mathematics/value-guards.ts";
import replayFixture from "../../docs/10-contracts/fixtures/foundation-replay.json";
import documentFixture from "../../docs/10-contracts/fixtures/document-v1.json";

export { replayFixture, documentFixture };

/**
 * Ports de teste MCP (mesma composição do cli-parity): hash Node, storage memory/Node,
 * host confiável do fixture. `clients` pode ser um Map mutável do harness para testar
 * revogação (grant store do host); nunca vem do payload.
 */
export function createMcpTestPorts(clients?: ReadonlyMap<string, readonly string[]>): CliHostPorts {
  return {
    hash: createNodeSha256(),
    createStorage: (config) =>
      config.kind === "memory"
        ? createMemoryProjectStorage()
        : createNodeProjectStorage({
            rootDirectory: config.rootDirectory,
            grants: new Map(Object.entries(config.grants)),
          }),
    trustedHost: {
      clients: clients ?? readTrustedHostConfig(replayFixture.host).clients,
      identifierQueues: replayFixture.host.identifierQueues,
      storage: { kind: "memory", authorizedResources: ["fixture-file"] },
    },
    goldens: Object.fromEntries(
      documentFixture.validCases.map((testCase) => [testCase.identifier, testCase.canonicalJson]),
    ),
  };
}

export interface TestMcpServer {
  // ADR-006: low-level Server ratificado; McpServer exige zod = segunda autoridade de schema, rejeitado.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  readonly server: Server;
  readonly dispatcher: CommandDispatcher;
  readonly hostDiagnostics: readonly CommandDiagnostic[];
}

export function composeTestMcpServer(ports: CliHostPorts, clientIdentifier: string): TestMcpServer {
  const { registry, dispatcher, hostDiagnostics } = composeMcpDispatcher(ports);
  const server = createMcpServer({ registry, dispatcher, clientIdentifier });
  return { server, dispatcher, hostDiagnostics };
}

/** Cliente SDK real sobre InMemoryTransport.createLinkedPair() (paridade in-process). */
// ADR-006: low-level Server ratificado; McpServer exige zod = segunda autoridade de schema, rejeitado.
// eslint-disable-next-line @typescript-eslint/no-deprecated
export async function connectLinkedPair(server: Server): Promise<Client> {
  const client = new Client({ name: "mixer3d-test-client", version: "0.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

export async function callEnvelope(
  client: Client,
  tool: string,
  envelope: unknown,
): Promise<CallToolResult> {
  if (!isRecord(envelope)) {
    throw new Error("envelope deve ser um objeto JSON.");
  }
  return asCallToolResult(await client.callTool({ name: tool, arguments: envelope }));
}

/** callTool genérico (list/describe) com o mesmo narrowing do union do SDK. */
export async function callTool(
  client: Client,
  name: string,
  args?: Record<string, unknown>,
): Promise<CallToolResult> {
  const params = args === undefined ? { name } : { name, arguments: args };
  return asCallToolResult(await client.callTool(params));
}

/**
 * O SDK tipa callTool como union CallToolResult | CompatibilityCallToolResult (2024-10-07,
 * toolResult). Nosso server sempre emite content; o guard confirma antes do cast.
 */
function asCallToolResult(result: Awaited<ReturnType<Client["callTool"]>>): CallToolResult {
  if (!Array.isArray(result.content)) {
    throw new Error("CallToolResult sem content (shape de compatibilidade inesperado).");
  }
  return result as CallToolResult;
}

/**
 * Lê o CommandResponse do wire: structuredContent validado pelo schema canônico do
 * envelope ANTES do cast (fronteira de confiança; sem normalização autoral).
 */
export function readCommandResponse(result: CallToolResult): CommandResponse {
  const structured = result.structuredContent;
  if (structured === undefined) {
    throw new Error("structuredContent ausente no CallToolResult.");
  }
  const check = validateEnvelopeResponse(structured);
  if (!check.success) {
    throw new Error("structuredContent não é um CommandResponse canônico válido.");
  }
  return structured as unknown as CommandResponse;
}

/** Toda tool de dispatch emite text summary (old-protocol safe) + structuredContent. */
export function textSummaryOf(result: CallToolResult): string {
  const text = result.content.find((item) => item.type === "text");
  if (text === undefined) {
    throw new Error("text summary ausente no CallToolResult.");
  }
  return text.text;
}
