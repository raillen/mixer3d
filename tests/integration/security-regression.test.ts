import { afterEach, describe, expect, it } from "vitest";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { runCli } from "../../src/automation/cli/run-cli.ts";
import {
  callEnvelope,
  composeTestMcpServer,
  connectLinkedPair,
  createMcpTestPorts,
  readCommandResponse,
} from "./mcp-harness.ts";

/**
 * Regressão de segurança MIX-011 (F-16, automation-and-evidence.md §Fixture):
 * grants/capabilities/identidade são configuração CONFIÁVEL do host, nunca payload.
 * Os schemas de envelope e de input são strict (additionalProperties false); injeção
 * é rejeitada antes de qualquer mutação nos dois adapters (MCP cliente SDK real + CLI).
 * Complementa mcp-client.test.ts (denial/revoke) sem duplicá-lo: aqui o vetor é a
 * injeção de chaves de privilégio no próprio request.
 */
const openClients: Client[] = [];
afterEach(async () => {
  await Promise.all(openClients.splice(0).map((client) => client.close()));
});

async function connect(server: Parameters<typeof connectLinkedPair>[0]): Promise<Client> {
  const client = await connectLinkedPair(server);
  openClients.push(client);
  return client;
}

function createEnvelope(extra: Record<string, unknown>): Record<string, unknown> {
  return {
    commandIdentifier: "project.create",
    schemaVersion: 1,
    requestIdentifier: "injection-probe",
    arguments: { name: "Injected grants", units: "meters" },
    ...extra,
  };
}

const ENVELOPE_INJECTIONS: readonly Record<string, unknown>[] = [
  { grants: { owner: ["document.write", "project.create"] } },
  { capabilities: ["document.write", "project.create"] },
  { clientIdentifier: "owner" },
  { host: { clients: { attacker: ["document.write"] } } },
];

describe("grants never payload — MCP cliente SDK real", () => {
  it("chaves de privilégio no envelope → INVALID_INPUT sem documento criado", async () => {
    const { server, dispatcher } = composeTestMcpServer(createMcpTestPorts(), "owner");
    const client = await connect(server);
    for (const [index, injection] of ENVELOPE_INJECTIONS.entries()) {
      const result = await callEnvelope(
        client,
        "mixer_execute_command",
        createEnvelope({ ...injection, requestIdentifier: `injection-${index}` }),
      );
      expect(result.isError, `injection ${index}`).toBe(true);
      const response = readCommandResponse(result);
      expect(response.diagnostics[0]?.code, `injection ${index}`).toBe("INVALID_INPUT");
      expect(response.documentRevision, `injection ${index}`).toBeNull();
      expect(response.output, `injection ${index}`).toBeUndefined();
    }
    expect(dispatcher.readState().document).toBeNull();
    expect(dispatcher.readState().history.undoStack).toHaveLength(0);
  });

  it("grants dentro de arguments → INVALID_INPUT pelo input schema strict", async () => {
    const { server, dispatcher } = composeTestMcpServer(createMcpTestPorts(), "owner");
    const client = await connect(server);
    const result = await callEnvelope(
      client,
      "mixer_execute_command",
      createEnvelope({
        arguments: {
          name: "Injected grants",
          units: "meters",
          grants: { owner: ["filesystem.writeGranted"] },
        },
      }),
    );
    expect(result.isError).toBe(true);
    expect(readCommandResponse(result).diagnostics[0]?.code).toBe("INVALID_INPUT");
    expect(dispatcher.readState().document).toBeNull();
  });

  it("cliente read-only com grants injetados não escala: rejeição e denial intactos", async () => {
    const { server, dispatcher } = composeTestMcpServer(createMcpTestPorts(), "readOnly");
    const client = await connect(server);
    const injected = await callEnvelope(
      client,
      "mixer_execute_command",
      createEnvelope({ grants: { readOnly: ["document.write", "project.create"] } }),
    );
    expect(injected.isError).toBe(true);
    expect(readCommandResponse(injected).diagnostics[0]?.code).toBe("INVALID_INPUT");
    // Sem injeção, o mesmo pedido continua negado pelo grant store do host.
    const plain = await callEnvelope(client, "mixer_execute_command", createEnvelope({}));
    expect(plain.isError).toBe(true);
    const denied = readCommandResponse(plain);
    expect(denied.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(denied.documentRevision).toBeNull();
    expect(dispatcher.readState().document).toBeNull();
  });
});

describe("grants never payload — CLI (mesmo dispatcher, exit codes do contrato)", () => {
  it("execute com chave de privilégio no envelope → exit 2 INVALID_INPUT", async () => {
    for (const [index, injection] of ENVELOPE_INJECTIONS.entries()) {
      const result = await runCli(
        ["commands", "execute"],
        JSON.stringify(
          createEnvelope({ ...injection, requestIdentifier: `cli-injection-${index}` }),
        ),
        createMcpTestPorts(),
      );
      expect(result.exitCode, `injection ${index}`).toBe(2);
      // Rejeição de schema vem do dispatcher: CommandResponse estruturado (não o
      // shape {error} do adapter, usado só para kind gate/stdin ausente).
      const parsed = JSON.parse(result.stdout) as {
        diagnostics: { code: string }[];
        documentRevision: number | null;
      };
      expect(parsed.diagnostics[0]?.code, `injection ${index}`).toBe("INVALID_INPUT");
      expect(parsed.documentRevision, `injection ${index}`).toBeNull();
    }
  });

  it("query com grants injetados → exit 2 INVALID_INPUT (read-only não burlável)", async () => {
    const result = await runCli(
      ["commands", "query"],
      JSON.stringify({
        commandIdentifier: "object.list",
        schemaVersion: 1,
        requestIdentifier: "cli-query-injection",
        arguments: {},
        grants: { owner: ["document.write"] },
      }),
      createMcpTestPorts(),
    );
    expect(result.exitCode).toBe(2);
    const parsed = JSON.parse(result.stdout) as { diagnostics: { code: string }[] };
    expect(parsed.diagnostics[0]?.code).toBe("INVALID_INPUT");
  });
});
