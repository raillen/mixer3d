/**
 * MIX-013 SPIKE — bridge loopback consentido (NÃO é produção; não anunciar como integrado).
 *
 * Modelo herdado de MIX-009 (ADR-006): mesmo `composeMcpDispatcher`/`createMcpServer`,
 * grants do host fora do payload, auth-before-cache e cache generation-scoped do
 * dispatcher canônico. O bridge acrescenta APENAS defesas próprias de transporte:
 * bind 127.0.0.1, allowlist Host/Origin (DNS rebinding), token Bearer por handshake
 * (nunca URL/log), pairing escopado à geração do documento (create/open invalidam),
 * revogação por grant store mutável do host e sessão encerrada → tudo negado.
 *
 * Fallback runner mesma-origem: o MESMO servidor loopback serve a página (`GET /`)
 * e o endpoint MCP (`/mcp`) — uma origem só, sem CORS, sem mixed content.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CliHostPorts } from "../../src/automation/cli/run-cli.ts";
import { composeMcpDispatcher } from "../../src/automation/mcp/mcp-host.ts";
import { createMcpServer } from "../../src/automation/mcp/mcp-server.ts";
import type { CommandDiagnostic } from "../../src/application/commands/command-validation.ts";
import type { CommandDispatcher } from "../../src/application/transactions/command-dispatcher.ts";
import {
  createLoopbackAllowlist,
  readBearerToken,
  validateBridgeHeaders,
  type BridgeAllowlist,
} from "./bridge-request-gate.ts";

/** Espelha G8 (ADR-006): cap de transporte ~1 MiB; cap de envelope 256 KiB do dispatcher permanece autoridade. */
const BRIDGE_TRANSPORT_MAX_BODY_BYTES = 1024 * 1024;

/** Página mínima do runner mesma-origem: estática, sem script e sem token (entrega do token é canal do host). */
const RUNNER_PAGE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Mixer3D bridge spike — same-origin runner</title>
  </head>
  <body>
    <h1>Mixer3D local bridge spike</h1>
    <p>Same-origin runner fallback: this page and /mcp share one loopback origin.</p>
    <p>Spike only. The pairing token is delivered by the host out-of-band, never in the URL.</p>
  </body>
</html>
`;

interface BridgePairing {
  readonly clientIdentifier: string;
  readonly pairedGeneration: number;
  readonly transport: StreamableHTTPServerTransport;
  readonly server: ReturnType<typeof createMcpServer>;
}

export interface BridgeHost {
  readonly dispatcher: CommandDispatcher;
  readonly hostDiagnostics: readonly CommandDiagnostic[];
  start(): Promise<void>;
  bindAddress(): { readonly address: string; readonly port: number };
  baseUrl(): string;
  /** Consentimento do host: cria identidade pareada + token por handshake. Retorna o token SOMENTE ao host. */
  pair(clientIdentifier: string): Promise<string>;
  /** Revogação no grant store (identidade perde capabilities; auth-before-cache nega inclusive cache). */
  revokeGrants(clientIdentifier: string): void;
  /** Revoga o pairing: token inválido no HTTP E identidade removida do grant store. */
  revokePairing(token: string): Promise<void>;
  /** Sessão encerrada: todo request do bridge negado; novos pairings impossíveis. */
  closeSession(): Promise<void>;
  stop(): Promise<void>;
}

export function createBridgeHost(ports: CliHostPorts): BridgeHost {
  // Grant store mutável do lado do host (modelo MIX-009): revogação efetiva no próximo dispatch.
  const grantStore = new Map(ports.trustedHost.clients);
  const { registry, dispatcher, hostDiagnostics } = composeMcpDispatcher({
    ...ports,
    trustedHost: { ...ports.trustedHost, clients: grantStore },
  });
  const pairings = new Map<string, BridgePairing>();
  let sessionClosed = false;
  let httpServer: Server | null = null;
  let boundPort: number | null = null;
  let allowlist: BridgeAllowlist | null = null;

  function reject(response: ServerResponse, status: number, reason: string): void {
    // Razões fixas; nunca ecoam headers, tokens ou stack traces. Logs vão para stderr.
    console.error(`bridge: ${String(status)} ${reason}`);
    response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify({ error: reason }));
  }

  async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (allowlist === null) {
      reject(response, 403, "bridge not started");
      return;
    }
    // Defesas próprias em TODA rota, antes do transporte SDK (proteção embutida deprecated em 1.32.2).
    const headerGate = validateBridgeHeaders(
      { host: singleHeader(request.headers.host), origin: originHeader(request.headers.origin) },
      allowlist,
    );
    if (headerGate !== null) {
      reject(response, headerGate.status, headerGate.reason);
      return;
    }
    if (request.method === "GET" && url.pathname === "/") {
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      });
      response.end(RUNNER_PAGE_HTML);
      return;
    }
    if (url.pathname !== "/mcp") {
      reject(response, 404, "unknown bridge path");
      return;
    }
    // Sem CORS: nenhum preflight aprovado, nenhum Access-Control-Allow-Origin emitido.
    if (request.method === "OPTIONS") {
      reject(response, 403, "cors preflight not supported");
      return;
    }
    if (sessionClosed) {
      reject(response, 403, "bridge session closed");
      return;
    }
    // Token nunca via URL: qualquer query string no endpoint é rejeitada.
    if (url.search !== "") {
      reject(response, 403, "query string not accepted on bridge endpoint");
      return;
    }
    const token = readBearerToken(singleHeader(request.headers.authorization));
    if (token === null) {
      reject(response, 401, "missing or malformed bearer token");
      return;
    }
    const pairing = pairings.get(token);
    if (pairing === undefined) {
      reject(response, 401, "unknown or revoked pairing");
      return;
    }
    // Pairing escopado à geração: create/open avançam a geração e invalidam o pareamento.
    if (dispatcher.readState().generation !== pairing.pairedGeneration) {
      reject(response, 403, "pairing invalidated by document generation change");
      return;
    }
    await pairing.transport.handleRequest(request, response);
  }

  async function closeBridgeSession(): Promise<void> {
    sessionClosed = true;
    const closing = [...pairings.values()].map((pairing) => pairing.server.close());
    pairings.clear();
    grantStore.clear();
    await Promise.all(closing);
  }

  return {
    dispatcher,
    hostDiagnostics,
    async start(): Promise<void> {
      if (httpServer !== null) {
        throw new Error("bridge já iniciado.");
      }
      const server = createServer((request, response) => {
        void handleRequest(request, response).catch(() => {
          if (!response.headersSent) {
            reject(response, 500, "internal bridge error");
          }
        });
      });
      // Loopback explícito: nunca 0.0.0.0/::; porta efêmera evita colisão e exposição fixa.
      await new Promise<void>((resolve) => {
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (address === null || typeof address === "string") {
        throw new Error("bridge sem endereço TCP loopback.");
      }
      httpServer = server;
      boundPort = address.port;
      allowlist = createLoopbackAllowlist(address.port);
    },
    bindAddress(): { readonly address: string; readonly port: number } {
      const address = httpServer?.address();
      if (address === null || address === undefined || typeof address === "string") {
        throw new Error("bridge não iniciado.");
      }
      return { address: address.address, port: address.port };
    },
    baseUrl(): string {
      if (boundPort === null) {
        throw new Error("bridge não iniciado.");
      }
      return `http://127.0.0.1:${String(boundPort)}`;
    },
    async pair(clientIdentifier: string): Promise<string> {
      if (sessionClosed) {
        throw new Error("sessão encerrada; pareamento negado.");
      }
      if (boundPort === null) {
        throw new Error("bridge não iniciado.");
      }
      if (!grantStore.has(clientIdentifier)) {
        throw new Error("identidade não configurada pelo host.");
      }
      const token = randomBytes(32).toString("hex");
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        enableJsonResponse: true,
        maxRequestBodySize: BRIDGE_TRANSPORT_MAX_BODY_BYTES,
      });
      const server = createMcpServer({ registry, dispatcher, clientIdentifier });
      await server.connect(transport);
      pairings.set(token, {
        clientIdentifier,
        pairedGeneration: dispatcher.readState().generation,
        transport,
        server,
      });
      return token;
    },
    revokeGrants(clientIdentifier: string): void {
      grantStore.delete(clientIdentifier);
    },
    async revokePairing(token: string): Promise<void> {
      const pairing = pairings.get(token);
      if (pairing === undefined) {
        return;
      }
      pairings.delete(token);
      grantStore.delete(pairing.clientIdentifier);
      await pairing.server.close();
    },
    async closeSession(): Promise<void> {
      await closeBridgeSession();
    },
    async stop(): Promise<void> {
      await closeBridgeSession();
      const server = httpServer;
      if (server !== null) {
        await new Promise<void>((resolve, rejectClose) => {
          server.close((error) => {
            if (error !== undefined) {
              rejectClose(error);
              return;
            }
            resolve();
          });
        });
      }
      httpServer = null;
      boundPort = null;
      allowlist = null;
    },
  };
}

/** Header duplicado (array) nunca é aceito como Host/Authorization válidos. */
function singleHeader(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Origin duplicado (array) → string vazia → fora da allowlist → rejeitado (nunca "ausente"). */
function originHeader(value: string | string[] | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "string" ? value : "";
}
