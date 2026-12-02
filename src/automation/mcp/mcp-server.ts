import type { CommandRegistry } from "../../application/commands/command-registry.ts";
import {
  validateEnvelopeResponse,
  type DiagnosticCode,
} from "../../application/commands/command-validation.ts";
import type { CommandDispatcher } from "../../application/transactions/command-dispatcher.ts";
import type { CommandResponse } from "../../application/transactions/command-response.ts";
import { kindGate } from "../kind-gate.ts";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CfWorkerJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/cfworker";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  type CallToolRequest,
  type CallToolResult,
} from "@modelcontextprotocol/sdk/types.js";
import {
  DISPATCH_ROUTES,
  MCP_TOOLS,
  describeProjection,
  listProjection,
  readDescribeIdentifier,
  readListParameters,
  type DispatchRoute,
} from "./mcp-tools.ts";

/**
 * Adapter MCP (ADR-006): traduz envelopes para o MESMO dispatcher/registry da UI/CLI.
 * Uma conexão = uma identidade (clientIdentifier injetado pelo host, nunca do payload).
 * Nenhuma lógica de domínio/auth nova: o pipeline canônico (cap/parse/schema/auth/dedup)
 * permanece autoridade; o adapter só acrescenta o gate de kind e a rota de preview.
 */
export interface McpServerOptions {
  readonly registry: CommandRegistry;
  readonly dispatcher: CommandDispatcher;
  readonly clientIdentifier: string;
}

// ADR-006: low-level Server ratificado; McpServer exige zod = segunda autoridade de schema, rejeitado.
// eslint-disable-next-line @typescript-eslint/no-deprecated
export function createMcpServer(options: McpServerOptions): Server {
  // ADR-006: low-level Server ratificado; McpServer exige zod = segunda autoridade de schema, rejeitado.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const server = new Server(
    { name: "mixer3d-mcp", version: "0.0.0" },
    {
      capabilities: { tools: {} },
      // Override do default Ajv por cfworker sem codegen (ADR-006; elicitation-only,
      // tool args NÃO são validados aqui — a autoridade é o pipeline do dispatcher).
      jsonSchemaValidator: new CfWorkerJsonSchemaValidator(),
    },
  );
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: [...MCP_TOOLS] }));
  server.setRequestHandler(CallToolRequestSchema, (request) =>
    handleCallTool(options, request.params),
  );
  return server;
}

async function handleCallTool(
  options: McpServerOptions,
  params: CallToolRequest["params"],
): Promise<CallToolResult> {
  const { name, arguments: args } = params;
  if (name === "mixer_list_commands") {
    return listResult(options.registry, args);
  }
  if (name === "mixer_describe_command") {
    return describeResult(options.registry, args);
  }
  const route = DISPATCH_ROUTES.get(name);
  if (route === undefined) {
    // Falha de protocolo (tool desconhecida) → JSON-RPC error, não rejeição de negócio.
    throw new McpError(ErrorCode.InvalidParams, `tool "${name}" não registrada.`);
  }
  return dispatchEnvelope(options, name, route, args ?? {});
}

async function dispatchEnvelope(
  options: McpServerOptions,
  toolName: string,
  route: DispatchRoute,
  envelope: Record<string, unknown>,
): Promise<CallToolResult> {
  const envelopeText = JSON.stringify(envelope);
  const gate = kindGate(options.registry, envelopeText, route.kind);
  if (gate !== null) {
    return responseResult(adapterRejection(requestIdentifierOf(envelope), gate.code, gate.message));
  }
  if (
    route.commandIdentifier !== undefined &&
    typeof envelope.commandIdentifier === "string" &&
    envelope.commandIdentifier !== route.commandIdentifier
  ) {
    return responseResult(
      adapterRejection(
        requestIdentifierOf(envelope),
        "INVALID_INPUT",
        `${toolName} traduz ${route.commandIdentifier}; envelope declara "${envelope.commandIdentifier}".`,
      ),
    );
  }
  // Envelope crudo (string) → dispatcher: cap 256 KiB/parse/validação são autoridade dele.
  const response = await options.dispatcher.dispatchAsync(options.clientIdentifier, envelopeText);
  return responseResult(response);
}

function requestIdentifierOf(envelope: Record<string, unknown>): string | null {
  return typeof envelope.requestIdentifier === "string" ? envelope.requestIdentifier : null;
}

/** structuredContent = CommandResponse completo + text summary sempre (old-protocol safe). */
function responseResult(response: CommandResponse): CallToolResult {
  const isError = response.status === "rejected" || response.status === "cancelled";
  return {
    content: [{ type: "text", text: responseSummary(response) }],
    structuredContent: { ...response },
    ...(isError ? { isError: true } : {}),
  };
}

function responseSummary(response: CommandResponse): string {
  const revision = response.documentRevision === null ? "null" : String(response.documentRevision);
  const changed =
    response.changedIdentifiers.length > 0
      ? `; changed: ${response.changedIdentifiers.join(", ")}`
      : "";
  const diagnostics = response.diagnostics
    .map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`)
    .join("; ");
  return `${response.status}; documentRevision ${revision}${changed}.${diagnostics.length > 0 ? ` ${diagnostics}` : ""}`;
}

/**
 * Rejeição de adapter (kind gate/rota preview/describe NOT_FOUND) no shape canônico do
 * envelope. validateEnvelopeResponse garante validade; input abusivo (message/ID fora
 * dos limites do schema) cai em fallback INTERNAL_ERROR canônico, nunca response inválida.
 */
function adapterRejection(
  requestIdentifier: string | null,
  code: DiagnosticCode,
  message: string,
): CommandResponse {
  const response: CommandResponse = {
    requestIdentifier,
    status: "rejected",
    documentRevision: null,
    changedIdentifiers: [],
    diagnostics: [{ code, severity: "error", message, relatedIdentifiers: [] }],
  };
  if (validateEnvelopeResponse(response).success) {
    return response;
  }
  return {
    requestIdentifier: null,
    status: "rejected",
    documentRevision: null,
    changedIdentifiers: [],
    diagnostics: [
      {
        code: "INTERNAL_ERROR",
        severity: "error",
        message: "rejeição do adapter fora dos limites do envelope; input abusivo.",
        relatedIdentifiers: [],
      },
    ],
  };
}

function listResult(
  registry: CommandRegistry,
  args: Record<string, unknown> | undefined,
): CallToolResult {
  const { kind, offset, limit } = readListParameters(args);
  const available = registry
    .listAvailable()
    .filter((entry) => kind === undefined || entry.descriptor.kind === kind);
  const page = available.slice(offset, offset + limit);
  return {
    content: [
      {
        type: "text",
        text: `${page.length} de ${available.length} comandos disponíveis (offset ${offset}, limit ${limit}).`,
      },
    ],
    structuredContent: {
      commands: page.map(listProjection),
      total: available.length,
      offset,
      limit,
    },
  };
}

function describeResult(
  registry: CommandRegistry,
  args: Record<string, unknown> | undefined,
): CallToolResult {
  const identifier = readDescribeIdentifier(args);
  const entry = registry.resolve(identifier);
  if (entry === null) {
    return responseResult(
      adapterRejection(null, "NOT_FOUND", `descriptor "${identifier}" não registrado.`),
    );
  }
  return {
    content: [
      {
        type: "text",
        text: `${identifier} (${entry.descriptor.kind}, schemaVersion ${entry.descriptor.schemaVersion}); availability ${entry.binding.availability}.`,
      },
    ],
    structuredContent: describeProjection(entry),
  };
}
