/**
 * MIX-013 SPIKE — F-21: gates de segurança do bridge loopback com evidência real.
 * HTTP crudo (node:http) permite forjar Host/Origin (fetch/undici proíbem esses headers);
 * cliente SDK real (StreamableHTTPClientTransport) prova o caminho positivo do transporte.
 * Tokens NUNCA em URL/query; assertions de higiene cobrem logs e responses.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { connect as connectSocket } from "node:net";
import { networkInterfaces } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createBridgeHost, type BridgeHost } from "../../experiments/bridge/bridge-host.ts";
import type { CommandResponse } from "../../src/application/transactions/command-response.ts";
import { isRecord } from "../../src/engine/mathematics/value-guards.ts";
import {
  callEnvelope,
  composeTestMcpServer,
  createMcpTestPorts,
  readCommandResponse,
} from "../integration/mcp-harness.ts";

let host: BridgeHost;
let port: number;

beforeEach(async () => {
  host = createBridgeHost(createMcpTestPorts());
  await host.start();
  port = host.bindAddress().port;
});

afterEach(async () => {
  await host.stop();
  vi.restoreAllMocks();
});

interface RawResponse {
  readonly status: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

function rawRequest(
  options: {
    readonly method?: string;
    readonly path?: string;
    readonly headers?: Record<string, string>;
    readonly body?: string;
  } = {},
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method: options.method ?? "POST",
        path: options.path ?? "/mcp",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...options.headers,
        },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    request.on("error", reject);
    request.setTimeout(5000, () => request.destroy(new Error("raw request timeout")));
    if (options.body !== undefined) {
      request.write(options.body);
    }
    request.end();
  });
}

function bearer(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

function initializeBody(): string {
  return JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "bridge-spike-test", version: "0.0.0" },
    },
  });
}

function toolCallBody(id: number, name: string, args: Record<string, unknown>): string {
  return JSON.stringify({
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name, arguments: args },
  });
}

function createEnvelope(requestIdentifier: string): Record<string, unknown> {
  return {
    commandIdentifier: "project.create",
    schemaVersion: 1,
    requestIdentifier,
    arguments: { name: "Bridge spike", units: "meters" },
  };
}

/** Initialize + notifications/initialized: sessão MCP pronta para tools/call. */
async function openSession(token: string): Promise<string> {
  const initialized = await rawRequest({ headers: bearer(token), body: initializeBody() });
  expect(initialized.status).toBe(200);
  const sessionId = initialized.headers["mcp-session-id"];
  expect(typeof sessionId).toBe("string");
  const notified = await rawRequest({
    headers: { ...bearer(token), "mcp-session-id": String(sessionId) },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
  });
  expect(notified.status).toBe(202);
  return String(sessionId);
}

async function callToolRaw(
  token: string,
  sessionId: string,
  id: number,
  name: string,
  args: Record<string, unknown>,
): Promise<RawResponse> {
  return rawRequest({
    headers: { ...bearer(token), "mcp-session-id": sessionId },
    body: toolCallBody(id, name, args),
  });
}

/** CommandResponse canônico do wire JSON-RPC (validado pelo schema antes do cast). */
function commandResponseOf(body: string): CommandResponse {
  const parsed: unknown = JSON.parse(body);
  if (!isRecord(parsed) || !isRecord(parsed.result)) {
    throw new Error("resposta JSON-RPC sem result.");
  }
  // readCommandResponse valida structuredContent pelo schema canônico antes do cast interno.
  return readCommandResponse(parsed.result as CallToolResult);
}

function documentIdentifierOf(response: CommandResponse): string {
  const identifier = response.output?.documentIdentifier;
  if (typeof identifier !== "string") {
    throw new Error("create sem documentIdentifier no output.");
  }
  return identifier;
}

describe("F-21 — bind loopback e nenhuma exposição externa", () => {
  it("bind explícito em 127.0.0.1 (nunca 0.0.0.0/::)", () => {
    const address = host.bindAddress();
    expect(address.address).toBe("127.0.0.1");
    expect(address.port).toBeGreaterThan(0);
  });

  it("conexão via interface não-loopback é recusada (sem exposição externa)", async () => {
    const externalAddresses = Object.values(networkInterfaces()).flatMap((entries) =>
      (entries ?? [])
        .filter((entry) => entry.family === "IPv4" && !entry.internal)
        .map((entry) => entry.address),
    );
    if (externalAddresses.length === 0) {
      // Ambiente sem interface externa: a prova restante é o bind loopback explícito.
      expect(host.bindAddress().address).toBe("127.0.0.1");
      return;
    }
    for (const address of externalAddresses) {
      const outcome = await new Promise<string>((resolve) => {
        const socket = connectSocket({ host: address, port });
        socket.setTimeout(2000);
        socket.on("connect", () => {
          socket.destroy();
          resolve("connected");
        });
        socket.on("error", (error: NodeJS.ErrnoException) => {
          socket.destroy();
          resolve(error.code ?? "unknown");
        });
        socket.on("timeout", () => {
          socket.destroy();
          resolve("timeout");
        });
      });
      expect(["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH"], address).toContain(outcome);
    }
  });
});

describe("F-21 — Host/Origin allowlist (DNS rebinding / cross-origin)", () => {
  it("Host forjado de outro domínio é rejeitado antes do dispatch", async () => {
    const token = await host.pair("owner");
    const forged = await rawRequest({
      headers: { ...bearer(token), host: "evil.example" },
      body: initializeBody(),
    });
    expect(forged.status).toBe(403);
    expect(forged.body).toContain("host header");
    expect(host.dispatcher.readState().generation).toBe(0);
    // Gate uniforme: a página do runner também rejeita Host forjado.
    const pageForged = await rawRequest({
      method: "GET",
      path: "/",
      headers: { host: "evil.example" },
    });
    expect(pageForged.status).toBe(403);
  });

  it("Host loopback com porta errada é rejeitado", async () => {
    const token = await host.pair("owner");
    const forged = await rawRequest({
      headers: { ...bearer(token), host: "127.0.0.1:1" },
      body: initializeBody(),
    });
    expect(forged.status).toBe(403);
  });

  it("Origin cross-origin forjada é rejeitada; Origin 'null' também", async () => {
    const token = await host.pair("owner");
    for (const origin of ["http://evil.example", "null", "https://evil.example"]) {
      const forged = await rawRequest({
        headers: { ...bearer(token), origin },
        body: initializeBody(),
      });
      expect(forged.status, origin).toBe(403);
      expect(forged.body, origin).toContain("origin header");
    }
  });

  it("Origin mesma-origem loopback é aceita (cliente browser-like)", async () => {
    const token = await host.pair("owner");
    const sameOrigin = await rawRequest({
      headers: { ...bearer(token), origin: `http://127.0.0.1:${String(port)}` },
      body: initializeBody(),
    });
    expect(sameOrigin.status).toBe(200);
  });

  it("preflight OPTIONS é rejeitado e NENHUMA resposta emite Access-Control-Allow-Origin", async () => {
    const token = await host.pair("owner");
    const preflight = await rawRequest({
      method: "OPTIONS",
      headers: {
        origin: `http://127.0.0.1:${String(port)}`,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization",
      },
    });
    expect(preflight.status).toBe(403);
    expect(preflight.headers["access-control-allow-origin"]).toBeUndefined();
    const accepted = await rawRequest({ headers: bearer(token), body: initializeBody() });
    expect(accepted.status).toBe(200);
    expect(accepted.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("F-21 — token por handshake, escopo e higiene", () => {
  it("token ausente/malformado/desconhecido → 401 sem eco", async () => {
    const missing = await rawRequest({ body: initializeBody() });
    expect(missing.status).toBe(401);
    for (const authorization of ["Basic abc", "Bearer short", "bearer " + "a".repeat(64)]) {
      const malformed = await rawRequest({ headers: { authorization }, body: initializeBody() });
      expect(malformed.status, authorization).toBe(401);
    }
    const unknown = await rawRequest({ headers: bearer("f".repeat(64)), body: initializeBody() });
    expect(unknown.status).toBe(401);
    expect(unknown.body).not.toContain("f".repeat(64));
  });

  it("token na URL/query é rejeitado — endpoint não aceita query string", async () => {
    const token = await host.pair("owner");
    const inUrl = await rawRequest({
      path: `/mcp?token=${token}`,
      headers: bearer(token),
      body: initializeBody(),
    });
    expect(inUrl.status).toBe(403);
    expect(inUrl.body).toContain("query string");
    expect(inUrl.body).not.toContain(token);
    const inUrlOnly = await rawRequest({ path: `/mcp?token=${token}`, body: initializeBody() });
    expect(inUrlOnly.status).toBe(403);
    expect(inUrlOnly.body).not.toContain(token);
  });

  it("token tem formato efêmero de 64 hex e nunca aparece em logs/responses", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logs.push(args.map((arg) => String(arg)).join(" "));
    });
    const bodies: string[] = [];
    const token = await host.pair("owner");
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    bodies.push((await rawRequest({ headers: bearer(token), body: initializeBody() })).body);
    bodies.push(
      (
        await rawRequest({
          headers: { ...bearer(token), host: "evil.example" },
          body: initializeBody(),
        })
      ).body,
    );
    bodies.push(
      (await rawRequest({ headers: bearer("e".repeat(64)), body: initializeBody() })).body,
    );
    await host.revokePairing(token);
    bodies.push((await rawRequest({ headers: bearer(token), body: initializeBody() })).body);
    await host.closeSession();
    bodies.push((await rawRequest({ headers: bearer(token), body: initializeBody() })).body);
    for (const text of [...logs, ...bodies]) {
      expect(text).not.toContain(token);
    }
    expect(logs.length).toBeGreaterThan(0);
  });

  it("pareamento exige identidade configurada pelo host (nunca do payload)", async () => {
    await expect(host.pair("ghost")).rejects.toThrow("identidade não configurada");
  });
});

describe("F-21 — grants herdados de MIX-009 (read-only default)", () => {
  it("identidade readOnly: escrita negada pelo dispatcher canônico via bridge", async () => {
    const token = await host.pair("readOnly");
    const sessionId = await openSession(token);
    const denied = await callToolRaw(
      token,
      sessionId,
      2,
      "mixer_execute_command",
      createEnvelope("create"),
    );
    expect(denied.status).toBe(200);
    const response = commandResponseOf(denied.body);
    expect(response.status).toBe("rejected");
    expect(response.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(response.documentRevision).toBeNull();
    expect(host.dispatcher.readState().generation).toBe(0);
  });
});

describe("F-21 — pairing escopado à geração do documento", () => {
  it("project.create avança a geração e invalida o pairing; re-pareamento consentido funciona", async () => {
    const token = await host.pair("owner");
    const sessionId = await openSession(token);
    const created = await callToolRaw(
      token,
      sessionId,
      2,
      "mixer_execute_command",
      createEnvelope("create"),
    );
    const response = commandResponseOf(created.body);
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(0);
    expect(host.dispatcher.readState().generation).toBe(1);

    const stale = await callToolRaw(token, sessionId, 3, "mixer_query", {
      commandIdentifier: "project.getSummary",
      schemaVersion: 1,
      requestIdentifier: "summary",
      documentIdentifier: documentIdentifierOf(response),
      arguments: {},
    });
    expect(stale.status).toBe(403);
    expect(stale.body).toContain("generation");

    const renewedToken = await host.pair("owner");
    const renewedSession = await openSession(renewedToken);
    const summary = await callToolRaw(renewedToken, renewedSession, 2, "mixer_query", {
      commandIdentifier: "project.getSummary",
      schemaVersion: 1,
      requestIdentifier: "summary",
      documentIdentifier: documentIdentifierOf(response),
      arguments: {},
    });
    expect(summary.status).toBe(200);
    expect(commandResponseOf(summary.body).status).toBe("ok");
    const oldToken = await rawRequest({ headers: bearer(token), body: initializeBody() });
    expect(oldToken.status).toBe(403);
  });

  it("project.open avança a geração e invalida o pairing vigente", async () => {
    const token = await host.pair("owner");
    const sessionId = await openSession(token);
    const created = commandResponseOf(
      (await callToolRaw(token, sessionId, 2, "mixer_execute_command", createEnvelope("create")))
        .body,
    );
    const documentIdentifier = documentIdentifierOf(created);
    const renewedToken = await host.pair("owner");
    const renewedSession = await openSession(renewedToken);
    const saved = await callToolRaw(renewedToken, renewedSession, 2, "mixer_execute_command", {
      commandIdentifier: "project.save",
      schemaVersion: 1,
      requestIdentifier: "save",
      documentIdentifier,
      expectedRevision: 0,
      arguments: { resourceIdentifier: "fixture-file" },
    });
    expect(commandResponseOf(saved.body).status).toBe("applied");
    const opened = await callToolRaw(renewedToken, renewedSession, 3, "mixer_execute_command", {
      commandIdentifier: "project.open",
      schemaVersion: 1,
      requestIdentifier: "open",
      documentIdentifier,
      expectedRevision: 0,
      arguments: { resourceIdentifier: "fixture-file" },
    });
    expect(commandResponseOf(opened.body).status).toBe("applied");
    expect(host.dispatcher.readState().generation).toBe(2);
    const stale = await rawRequest({ headers: bearer(renewedToken), body: initializeBody() });
    expect(stale.status).toBe(403);
    expect(stale.body).toContain("generation");
  });
});

describe("F-21 — revogação (grant store do host, auth-before-cache)", () => {
  it("grants revogados negam o próximo dispatch E o output cacheado; pairing revogado → 401", async () => {
    const token = await host.pair("owner");
    const sessionId = await openSession(token);
    const created = await callToolRaw(
      token,
      sessionId,
      2,
      "mixer_execute_command",
      createEnvelope("create"),
    );
    expect(commandResponseOf(created.body).status).toBe("applied");

    const renewedToken = await host.pair("owner");
    const renewedSession = await openSession(renewedToken);
    // Retry exato do create cacheado (mesma geração): dedup hit, sem reexecução.
    const cached = await callToolRaw(
      renewedToken,
      renewedSession,
      2,
      "mixer_execute_command",
      createEnvelope("create"),
    );
    expect(commandResponseOf(cached.body).status).toBe("applied");
    expect(host.dispatcher.readState().generation).toBe(1);

    // Host revoga a identidade no grant store; auth rechecada ANTES do cache.
    host.revokeGrants("owner");
    const revoked = await callToolRaw(
      renewedToken,
      renewedSession,
      3,
      "mixer_execute_command",
      createEnvelope("create"),
    );
    const revokedResponse = commandResponseOf(revoked.body);
    expect(revokedResponse.status).toBe("rejected");
    expect(revokedResponse.diagnostics[0]?.code).toBe("PERMISSION_DENIED");
    expect(revokedResponse.documentRevision).toBeNull();
    expect(revokedResponse.output).toBeUndefined();
    expect(host.dispatcher.readState().generation).toBe(1);

    // Revogação do pairing: token morto no HTTP e identidade fora do grant store.
    await host.revokePairing(renewedToken);
    const dead = await rawRequest({ headers: bearer(renewedToken), body: initializeBody() });
    expect(dead.status).toBe(401);
    await expect(host.pair("owner")).rejects.toThrow("identidade não configurada");
  });
});

describe("F-21 — sessão encerrada", () => {
  it("closeSession nega todo request do bridge e impede novos pairings", async () => {
    const token = await host.pair("owner");
    await host.closeSession();
    const denied = await rawRequest({ headers: bearer(token), body: initializeBody() });
    expect(denied.status).toBe(403);
    expect(denied.body).toContain("session closed");
    await expect(host.pair("owner")).rejects.toThrow("sessão encerrada");
    // Página estática do runner continua servível (sem autoridade); o bridge é que está morto.
    const page = await rawRequest({ method: "GET", path: "/" });
    expect(page.status).toBe(200);
    expect(page.body).toContain("same-origin");
  });
});

describe("F-21 — cliente SDK real sobre StreamableHTTP loopback", () => {
  it("initialize + discovery + execute via StreamableHTTPClientTransport com token no header", async () => {
    const token = await host.pair("owner");
    const url = new URL(`${host.baseUrl()}/mcp`);
    expect(url.href).not.toContain(token);
    const transport = new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: "bridge-spike-client", version: "0.0.0" });
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools).toHaveLength(8);
    const created = await callEnvelope(client, "mixer_execute_command", createEnvelope("create"));
    const response = readCommandResponse(created);
    expect(response.status).toBe("applied");
    expect(response.documentRevision).toBe(0);
    await client.close();
  });

  it("resposta do bridge é idêntica à do dispatcher direto (mesmo modelo MIX-009)", async () => {
    const token = await host.pair("owner");
    const sessionId = await openSession(token);
    const bridged = commandResponseOf(
      (await callToolRaw(token, sessionId, 2, "mixer_execute_command", createEnvelope("create")))
        .body,
    );
    const direct = composeTestMcpServer(createMcpTestPorts(), "owner").dispatcher.dispatch(
      "owner",
      JSON.stringify(createEnvelope("create")),
    );
    expect(bridged).toEqual(direct);
  });
});
