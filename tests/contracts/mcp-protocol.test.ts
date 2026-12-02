import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  DEFAULT_NEGOTIATED_PROTOCOL_VERSION,
  ErrorCode,
  LATEST_PROTOCOL_VERSION,
  McpError,
  SUPPORTED_PROTOCOL_VERSIONS,
} from "@modelcontextprotocol/sdk/types.js";
import envelopeSchema from "../../docs/10-contracts/command-envelope.schema.json";
import { isRecord } from "../../src/engine/mathematics/value-guards.ts";
import {
  callEnvelope,
  callTool,
  composeTestMcpServer,
  connectLinkedPair,
  createMcpTestPorts,
  readCommandResponse,
  textSummaryOf,
  type TestMcpServer,
} from "../integration/mcp-harness.ts";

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

/** Initialize crudo sobre linked pair: sonda a versão negociada sem o Client SDK. */
// ADR-006: low-level Server ratificado; McpServer exige zod = segunda autoridade de schema, rejeitado.
// eslint-disable-next-line @typescript-eslint/no-deprecated
async function rawNegotiatedVersion(server: Server, protocolVersion: string): Promise<string> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const reply = new Promise<unknown>((resolve) => {
    clientTransport.onmessage = resolve;
  });
  await clientTransport.start();
  await clientTransport.send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion,
      capabilities: {},
      clientInfo: { name: "raw-probe", version: "0.0.0" },
    },
  });
  const message = await reply;
  await clientTransport.close();
  if (!isRecord(message) || !isRecord(message.result)) {
    throw new Error("initialize sem result.");
  }
  const version = message.result.protocolVersion;
  if (typeof version !== "string") {
    throw new Error("protocolVersion ausente no initialize result.");
  }
  return version;
}

describe("MCP — superfície de tools e schemas (ADR-006 G1/G2)", () => {
  let owner: TestMcpServer;
  let ownerClient: Client;

  beforeEach(async () => {
    owner = composeTestMcpServer(createMcpTestPorts(), "owner");
    ownerClient = await connectLinkedPair(owner.server);
  });
  afterEach(async () => {
    await ownerClient.close();
  });

  it("anuncia exatamente 8 tools; job/evidence não anunciados", async () => {
    const { tools } = await ownerClient.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "mixer_list_commands",
      "mixer_describe_command",
      "mixer_execute_command",
      "mixer_query",
      "mixer_begin_preview",
      "mixer_update_preview",
      "mixer_commit_preview",
      "mixer_cancel_preview",
    ]);
    expect(tools.some((tool) => tool.name.includes("job") || tool.name.includes("evidence"))).toBe(
      false,
    );
  });

  it("inputSchema das 6 tools de dispatch = envelope canônico $defs/request inalterado", async () => {
    const { tools } = await ownerClient.listTools();
    const dispatchTools = tools.filter(
      (tool) => tool.name !== "mixer_list_commands" && tool.name !== "mixer_describe_command",
    );
    expect(dispatchTools).toHaveLength(6);
    for (const tool of dispatchTools) {
      expect(tool.inputSchema, tool.name).toEqual(envelopeSchema.$defs.request);
    }
  });

  it("negociação: 2025-03-26 (default) ecoado; versão suportada ecoada; desconhecida → LATEST", async () => {
    expect(DEFAULT_NEGOTIATED_PROTOCOL_VERSION).toBe("2025-03-26");
    expect(SUPPORTED_PROTOCOL_VERSIONS).toContain("2025-03-26");
    expect(
      await rawNegotiatedVersion(
        composeTestMcpServer(createMcpTestPorts(), "owner").server,
        "2025-03-26",
      ),
    ).toBe("2025-03-26");
    expect(
      await rawNegotiatedVersion(
        composeTestMcpServer(createMcpTestPorts(), "owner").server,
        "2025-06-18",
      ),
    ).toBe("2025-06-18");
    expect(
      await rawNegotiatedVersion(
        composeTestMcpServer(createMcpTestPorts(), "owner").server,
        "1999-01-01",
      ),
    ).toBe(LATEST_PROTOCOL_VERSION);
  });

  it("execute applied: structuredContent = CommandResponse completo + text summary sempre", async () => {
    const result = await callEnvelope(
      ownerClient,
      "mixer_execute_command",
      envelope("project.create", { arguments: { name: "Protocol project", units: "meters" } }),
    );
    const response = readCommandResponse(result);
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(0);
    expect(result.isError).toBeUndefined();
    expect(Object.keys(result.structuredContent ?? {}).sort()).toEqual(
      [
        "changedIdentifiers",
        "diagnostics",
        "documentRevision",
        "output",
        "requestIdentifier",
        "status",
      ].sort(),
    );
    expect(textSummaryOf(result)).toContain("applied");
  });

  it("wrong kind: execute barra query e query barra command (INVALID_INPUT, isError)", async () => {
    const executeQuery = await callEnvelope(
      ownerClient,
      "mixer_execute_command",
      envelope("project.getSummary"),
    );
    expect(executeQuery.isError).toBe(true);
    expect(readCommandResponse(executeQuery).diagnostics[0]?.code).toBe("INVALID_INPUT");
    const queryCommand = await callEnvelope(
      ownerClient,
      "mixer_query",
      envelope("object.transform"),
    );
    expect(queryCommand.isError).toBe(true);
    expect(readCommandResponse(queryCommand).diagnostics[0]?.code).toBe("INVALID_INPUT");
  });

  it("preview tool com commandIdentifier divergente → INVALID_INPUT (rota fixa tool.*)", async () => {
    const result = await callEnvelope(
      ownerClient,
      "mixer_begin_preview",
      envelope("object.transform"),
    );
    expect(result.isError).toBe(true);
    const response = readCommandResponse(result);
    expect(response.diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(response.diagnostics[0]?.message).toContain("tool.begin");
  });

  it("falha de protocolo → JSON-RPC error (tool desconhecida, params malformados)", async () => {
    await expect(ownerClient.callTool({ name: "mixer_nao_existe" })).rejects.toMatchObject({
      code: ErrorCode.InvalidParams,
    });
    await expect(
      ownerClient.callTool({ name: "mixer_describe_command", arguments: {} }),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams });
    await expect(
      ownerClient.callTool({ name: "mixer_list_commands", arguments: { offset: -1 } }),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams });
    await expect(
      ownerClient.callTool({ name: "mixer_list_commands", arguments: { bogus: 1 } }),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams });
  });

  it("describe desconhecido → rejeição de negócio NOT_FOUND (isError + CommandResponse)", async () => {
    const result = await callTool(ownerClient, "mixer_describe_command", {
      identifier: "no.suchCommand",
    });
    expect(result.isError).toBe(true);
    expect(readCommandResponse(result).diagnostics[0]?.code).toBe("NOT_FOUND");
    expect(textSummaryOf(result)).toContain("NOT_FOUND");
  });

  it("McpError é erro de protocolo distinto da rejeição de negócio tipada", async () => {
    const error = await ownerClient.callTool({ name: "mixer_nao_existe" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(McpError);
  });
});

describe("MCP — PERMISSION_DENIED e sanitização de output", () => {
  let readOnlyClient: Client;

  beforeEach(async () => {
    readOnlyClient = await connectLinkedPair(
      composeTestMcpServer(createMcpTestPorts(), "readOnly").server,
    );
  });
  afterEach(async () => {
    await readOnlyClient.close();
  });

  it("PERMISSION_DENIED mantém documentRevision null e não divulga output", async () => {
    const result = await callEnvelope(
      readOnlyClient,
      "mixer_execute_command",
      envelope("object.transform", {
        documentIdentifier: "document-001",
        expectedRevision: 0,
        arguments: {
          objectIdentifier: "object-001",
          transform: { translation: [1, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        },
      }),
    );
    expect(result.isError).toBe(true);
    const response = readCommandResponse(result);
    expect(response.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(response.documentRevision).toBeNull();
    expect(response.output).toBeUndefined();
    expect(response.changedIdentifiers).toEqual([]);
  });

  it("responses não vazam paths absolutos, stack traces ou segredos", async () => {
    const denied = await callEnvelope(
      readOnlyClient,
      "mixer_execute_command",
      envelope("project.save", { arguments: { resourceIdentifier: "fixture-file" } }),
    );
    const listed = await callTool(readOnlyClient, "mixer_list_commands");
    for (const result of [denied, listed]) {
      const serialized = JSON.stringify(result);
      expect(serialized).not.toMatch(/\/home\/|\/tmp\/|[A-Za-z]:\\/);
      expect(serialized).not.toMatch(/\bat\s+\S+\s+\(|Error:\s|process\.env|secret|password/i);
    }
  });
});
