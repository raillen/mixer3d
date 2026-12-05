import { describe, expect, it, afterEach } from "vitest";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { createFoundationSelectionPreviewRegistry } from "../../src/application/commands/command-registry.ts";
import type { CommandDiagnostic } from "../../src/application/commands/command-validation.ts";
import {
  createCommandDispatcher,
  REQUEST_BYTE_CAP,
} from "../../src/application/transactions/command-dispatcher.ts";
import { createQueueIdentifierGenerator } from "../../src/automation/cli/identifier-queue.ts";
import { createMcpServer } from "../../src/automation/mcp/mcp-server.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import {
  callEnvelope,
  callTool,
  composeTestMcpServer,
  connectLinkedPair,
  createMcpTestPorts,
  readCommandResponse,
  replayFixture,
} from "./mcp-harness.ts";

const entryPath = fileURLToPath(new URL("../../src/entries/mcp.ts", import.meta.url));

function envelope(
  commandIdentifier: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    commandIdentifier,
    schemaVersion: 1,
    requestIdentifier: "request-1",
    arguments: {},
    ...extra,
  };
}

const openClients: Client[] = [];
async function connect(server: Parameters<typeof connectLinkedPair>[0]): Promise<Client> {
  const client = await connectLinkedPair(server);
  openClients.push(client);
  return client;
}
afterEach(async () => {
  await Promise.all(openClients.splice(0).map((client) => client.close()));
});

describe("F-16 — discovery available-only pelo cliente SDK real", () => {
  it("registry completo: 36 disponíveis ordenados; filtro kind e paginação cobrindo 36", async () => {
    const client = await connect(composeTestMcpServer(createMcpTestPorts(), "owner").server);
    const all = await callTool(client, "mixer_list_commands");
    const structured = all.structuredContent as {
      commands: { identifier: string }[];
      total: number;
    };
    expect(structured.total).toBe(36);
    const identifiers = structured.commands.map((command) => command.identifier);
    expect(identifiers).toEqual([...identifiers].sort());

    const queries = await callTool(client, "mixer_list_commands", { kind: "query" });
    expect((queries.structuredContent as { total: number }).total).toBe(11);
    const commands = await callTool(client, "mixer_list_commands", { kind: "command" });
    expect((commands.structuredContent as { total: number }).total).toBe(25);

    const page = await callTool(client, "mixer_list_commands", { offset: 10, limit: 5 });
    const pageStructured = page.structuredContent as {
      commands: { identifier: string }[];
      offset: number;
      limit: number;
    };
    expect(pageStructured.commands).toHaveLength(5);
    expect(pageStructured.commands[0]?.identifier).toBe(identifiers[10]);
    const tail = await callTool(client, "mixer_list_commands", { offset: 30, limit: 10 });
    expect((tail.structuredContent as { commands: unknown[] }).commands).toHaveLength(6);
  });

  it("registry parcial (save/open planned): discovery omite handlers indisponíveis", async () => {
    const registry = createFoundationSelectionPreviewRegistry();
    const ports = createMcpTestPorts();
    const hostDiagnostics: CommandDiagnostic[] = [];
    const dispatcher = createCommandDispatcher({
      registry,
      clients: ports.trustedHost.clients,
      createIdentifier: createQueueIdentifierGenerator(replayFixture.host.identifierQueues),
      reportError: (diagnostic) => hostDiagnostics.push(diagnostic),
      hash: createNodeSha256(),
    });
    const client = await connect(
      createMcpServer({ registry, dispatcher, clientIdentifier: "owner" }),
    );
    const result = await callTool(client, "mixer_list_commands");
    const identifiers = (
      result.structuredContent as { commands: { identifier: string }[] }
    ).commands.map((command) => command.identifier);
    expect(identifiers).toHaveLength(34);
    expect(identifiers).not.toContain("project.save");
    expect(identifiers).not.toContain("project.open");
    expect(hostDiagnostics).toEqual([]);
  });
});

describe("F-16 — read-only default: mutation/save/create negados, query permitida", () => {
  it("identidade readOnly (document.read) nega mutação, save e create; query ok", async () => {
    const client = await connect(composeTestMcpServer(createMcpTestPorts(), "readOnly").server);
    for (const commandIdentifier of ["object.transform", "project.save", "project.create"]) {
      const result = await callEnvelope(
        client,
        "mixer_execute_command",
        envelope(commandIdentifier, {
          documentIdentifier: "document-001",
          expectedRevision: 0,
          arguments: { resourceIdentifier: "fixture-file", name: "X", units: "meters" },
        }),
      );
      expect(result.isError, commandIdentifier).toBe(true);
      const response = readCommandResponse(result);
      expect(response.diagnostics[0]?.code, commandIdentifier).toBe("PERMISSION_DENIED");
      expect(response.documentRevision, commandIdentifier).toBeNull();
    }
    const query = await callEnvelope(client, "mixer_query", envelope("object.list"));
    expect(query.isError).toBeUndefined();
    expect(readCommandResponse(query).status).toBe("ok");
  });
});

describe("F-16 — revogação pelo grant store mutável do host (auth-before-cache)", () => {
  it("revogar capability nega o próximo dispatch e o output cacheado", async () => {
    const clients = new Map<string, readonly string[]>([
      ["agent", ["document.read", "document.write", "project.create"]],
    ]);
    const { server } = composeTestMcpServer(createMcpTestPorts(clients), "agent");
    const client = await connect(server);
    const createEnvelope = envelope("project.create", {
      requestIdentifier: "create-1",
      arguments: { name: "Revoke project", units: "meters" },
    });
    const first = readCommandResponse(
      await callEnvelope(client, "mixer_execute_command", createEnvelope),
    );
    expect(first.status).toBe("applied");
    // Retry exato: dedup hit devolve o mesmo response cacheado.
    const retry = readCommandResponse(
      await callEnvelope(client, "mixer_execute_command", createEnvelope),
    );
    expect(retry).toEqual(first);
    // Host revoga write/create (grant store mutável); auth rechecada antes do cache.
    clients.set("agent", ["document.read"]);
    const revoked = await callEnvelope(client, "mixer_execute_command", createEnvelope);
    expect(revoked.isError).toBe(true);
    const revokedResponse = readCommandResponse(revoked);
    expect(revokedResponse.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(revokedResponse.documentRevision).toBeNull();
    expect(revokedResponse.output).toBeUndefined();
  });
});

describe("F-16 — stale, retries e errors pelo cliente real", () => {
  it("expectedRevision obsoleta → STALE_REVISION; retry exato → dedup; payload divergente → INVALID_INPUT", async () => {
    const client = await connect(composeTestMcpServer(createMcpTestPorts(), "owner").server);
    const create = envelope("project.create", {
      requestIdentifier: "c1",
      arguments: { name: "Stale", units: "meters" },
    });
    const applied = readCommandResponse(
      await callEnvelope(client, "mixer_execute_command", create),
    );
    expect(applied.status).toBe("applied");
    const stale = await callEnvelope(
      client,
      "mixer_execute_command",
      envelope("object.createPrimitive", {
        requestIdentifier: "prim-stale",
        documentIdentifier: "document-001",
        expectedRevision: 5,
        arguments: { name: "Cube", kind: "cube", dimensions: [1, 1, 1] },
      }),
    );
    expect(stale.isError).toBe(true);
    expect(readCommandResponse(stale).diagnostics[0]?.code).toBe("STALE_REVISION");

    // Retry exato do create cacheado (mesma geração): dedup hit, sem reexecução.
    const hit = readCommandResponse(await callEnvelope(client, "mixer_execute_command", create));
    expect(hit).toEqual(applied);
    const divergent = await callEnvelope(
      client,
      "mixer_execute_command",
      envelope("project.create", {
        requestIdentifier: "c1",
        arguments: { name: "Different", units: "meters" },
      }),
    );
    expect(divergent.isError).toBe(true);
    expect(readCommandResponse(divergent).diagnostics[0]?.code).toBe("INVALID_INPUT");
  });

  it("envelope acima do cap de 256 KiB do dispatcher → RESOURCE_LIMIT (autoridade pré-parse)", async () => {
    const client = await connect(composeTestMcpServer(createMcpTestPorts(), "owner").server);
    const result = await callEnvelope(
      client,
      "mixer_execute_command",
      envelope("project.create", {
        arguments: { name: "x".repeat(REQUEST_BYTE_CAP + 1), units: "meters" },
      }),
    );
    expect(result.isError).toBe(true);
    const response = readCommandResponse(result);
    expect(response.diagnostics[0]?.code).toBe("RESOURCE_LIMIT");
    expect(response.documentRevision).toBeNull();
  });

  it("unknown command → UNKNOWN_COMMAND; envelope malformado → INVALID_INPUT (negócio, isError)", async () => {
    const client = await connect(composeTestMcpServer(createMcpTestPorts(), "owner").server);
    const unknown = await callEnvelope(client, "mixer_execute_command", envelope("no.suchCommand"));
    expect(unknown.isError).toBe(true);
    expect(readCommandResponse(unknown).diagnostics[0]?.code).toBe("UNKNOWN_COMMAND");
    const malformed = await callTool(client, "mixer_execute_command", {
      commandIdentifier: "project.create",
    });
    expect(malformed.isError).toBe(true);
    expect(readCommandResponse(malformed).diagnostics[0]?.code).toBe("INVALID_INPUT");
  });
});

describe("F-16 — stdout protocol-only (subprocess stdio real)", () => {
  it("toda linha de stdout é JSON-RPC; stderr não carrega protocolo; negocia 2025-03-26", async () => {
    const child = spawn(process.execPath, [entryPath, "owner"], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdoutLines: string[] = [];
    let stderrText = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderrText += chunk;
    });
    const twoResponses = new Promise<void>((resolve) => {
      let buffer = "";
      child.stdout.on("data", (chunk: string) => {
        buffer += chunk;
        let newline = buffer.indexOf("\n");
        while (newline >= 0) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          if (line.trim().length > 0) {
            stdoutLines.push(line);
          }
          if (stdoutLines.length >= 2) {
            resolve();
          }
          newline = buffer.indexOf("\n");
        }
      });
    });
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "raw-probe", version: "0.0.0" } } })}\n`,
    );
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
    );
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`);
    await twoResponses;
    child.kill();
    await new Promise((resolve) => child.on("exit", resolve));

    expect(stdoutLines.length).toBeGreaterThanOrEqual(2);
    for (const line of stdoutLines) {
      const message = JSON.parse(line) as { jsonrpc: string };
      expect(message.jsonrpc).toBe("2.0");
    }
    const initializeResult = JSON.parse(stdoutLines[0] ?? "{}") as {
      result?: { protocolVersion?: string };
    };
    expect(initializeResult.result?.protocolVersion).toBe("2025-03-26");
    expect(stderrText).not.toContain("jsonrpc");
  }, 30_000);
});
