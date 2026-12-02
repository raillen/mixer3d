/**
 * MIX-013 SPIKE — F-21 browser real (Chromium headless via Playwright, contexto DEFAULT:
 * nenhuma flag desativa validação web). Prova: (1) runner mesma-origem funciona sem CORS;
 * (2) cross-origin real (localhost → 127.0.0.1 são origens distintas) é bloqueado pelo
 * browser porque o servidor não emite Access-Control-Allow-Origin e rejeita o preflight.
 * HTTPS público / mixed content / GUI real: NOT RUN (ausentes no ambiente do spike).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chromium, type Browser, type Page } from "@playwright/test";
import { createBridgeHost, type BridgeHost } from "../../experiments/bridge/bridge-host.ts";
import { createMcpTestPorts } from "../integration/mcp-harness.ts";

let host: BridgeHost;
let browser: Browser;
let page: Page;
let port: number;

beforeAll(async () => {
  host = createBridgeHost(createMcpTestPorts());
  await host.start();
  port = host.bindAddress().port;
  browser = await chromium.launch({ headless: true });
  page = await browser.newPage();
}, 30_000);

afterAll(async () => {
  await browser.close();
  await host.stop();
  vi.restoreAllMocks();
});

interface BridgeFetchResult {
  readonly status: number;
  readonly sessionId: string | null;
  readonly body: unknown;
}

/** Fetch MCP same-origin executado DENTRO da página (origin do documento = origin do bridge). */
async function bridgeFetchInPage(
  target: string,
  token: string,
  message: Record<string, unknown>,
  sessionId?: string,
): Promise<BridgeFetchResult> {
  return page.evaluate(
    async ({ target, token, message, sessionId }) => {
      const headers: Record<string, string> = {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        authorization: `Bearer ${token}`,
      };
      if (sessionId !== undefined) {
        headers["mcp-session-id"] = sessionId;
      }
      const response = await fetch(target, {
        method: "POST",
        headers,
        body: JSON.stringify(message),
      });
      return {
        status: response.status,
        sessionId: response.headers.get("mcp-session-id"),
        body: await response.json(),
      };
    },
    { target, token, message, sessionId },
  );
}

function initializeMessage(): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "browser-spike", version: "0.0.0" },
    },
  };
}

describe("F-21 — browser real: runner mesma-origem e cross-origin", () => {
  it("página servida pelo runner loopback faz initialize + tools/list same-origin sem CORS", async () => {
    await page.goto(`${host.baseUrl()}/`);
    expect(await page.locator("h1").textContent()).toBe("Mixer3D local bridge spike");
    const token = await host.pair("owner");
    const initialized = await bridgeFetchInPage("/mcp", token, initializeMessage());
    expect(initialized.status).toBe(200);
    expect(initialized.sessionId).not.toBeNull();
    const result = (initialized.body as { result?: { protocolVersion?: string } }).result;
    expect(result?.protocolVersion).toBe("2025-03-26");
    const listed = await bridgeFetchInPage(
      "/mcp",
      token,
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      initialized.sessionId ?? undefined,
    );
    expect(listed.status).toBe(200);
    const tools = (listed.body as { result?: { tools?: unknown[] } }).result?.tools;
    expect(tools).toHaveLength(8);
  }, 30_000);

  it("fetch cross-origin (localhost → 127.0.0.1) é bloqueado pelo browser; preflight rejeitado sem ACAO", async () => {
    const logs: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logs.push(args.map((arg) => String(arg)).join(" "));
    });
    // localhost e 127.0.0.1 são origens DISTINTAS para o browser: cross-origin real.
    await page.goto(`http://localhost:${String(port)}/`);
    const token = await host.pair("owner");
    const outcome = await page.evaluate(
      async ({ target, token }) => {
        try {
          const response = await fetch(target, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              accept: "application/json, text/event-stream",
              authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "initialize",
              params: {
                protocolVersion: "2025-03-26",
                capabilities: {},
                clientInfo: { name: "cross-origin-spike", version: "0.0.0" },
              },
            }),
          });
          return { blocked: false, status: response.status };
        } catch (error) {
          return { blocked: true, name: (error as Error).name };
        }
      },
      { target: `http://127.0.0.1:${String(port)}/mcp`, token },
    );
    expect(outcome.blocked).toBe(true);
    expect(outcome.name).toBe("TypeError");
    // O preflight OPTIONS chegou ao servidor e foi rejeitado sem nenhum header CORS.
    expect(logs.some((line) => line.includes("cors preflight not supported"))).toBe(true);
    expect(host.dispatcher.readState().generation).toBe(0);
  }, 30_000);
});
