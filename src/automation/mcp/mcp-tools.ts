import type { RegisteredCommand } from "../../application/commands/command-registry.ts";
// Schema canônico do envelope (autoridade única, ADR-003): import sem atributo coberto
// pelo hook JSON whitelist dos entries Node/MCP; passa inalterado ao inputSchema da tool.
import envelopeSchema from "../../../docs/10-contracts/command-envelope.schema.json";
import { ErrorCode, McpError, type Tool } from "@modelcontextprotocol/sdk/types.js";

/**
 * inputSchema das 6 tools de dispatch = $defs/request canônico. O spread só estreita o
 * literal `type` para o tipo do SDK; o valor runtime é idêntico ao do contrato (sem
 * segunda autoridade de schema). Validação de argumentos permanece no pipeline cfworker
 * do dispatcher; o SDK low-level não valida tool args.
 */
const ENVELOPE_INPUT_SCHEMA: Tool["inputSchema"] = {
  ...envelopeSchema.$defs.request,
  type: "object",
};

const LIST_INPUT_SCHEMA: Tool["inputSchema"] = {
  type: "object",
  properties: {
    kind: { enum: ["command", "query"] },
    offset: { type: "integer", minimum: 0 },
    limit: { type: "integer", minimum: 1 },
  },
  additionalProperties: false,
};

const DESCRIBE_INPUT_SCHEMA: Tool["inputSchema"] = {
  type: "object",
  properties: {
    identifier: { type: "string", minLength: 1, maxLength: 128 },
  },
  required: ["identifier"],
  additionalProperties: false,
};

/** Rota de dispatch: kind permitido + commandIdentifier fixo das tools de preview. */
export interface DispatchRoute {
  readonly kind: "command" | "query";
  readonly commandIdentifier?: string;
}

export const DISPATCH_ROUTES: ReadonlyMap<string, DispatchRoute> = new Map([
  ["mixer_execute_command", { kind: "command" }],
  ["mixer_query", { kind: "query" }],
  ["mixer_begin_preview", { kind: "command", commandIdentifier: "tool.begin" }],
  ["mixer_update_preview", { kind: "command", commandIdentifier: "tool.update" }],
  ["mixer_commit_preview", { kind: "command", commandIdentifier: "tool.commit" }],
  ["mixer_cancel_preview", { kind: "command", commandIdentifier: "tool.cancel" }],
]);

/** 8 tools (ADR-006 G1): 4 genéricas + 4 preview. Job/evidence não anunciados. */
export const MCP_TOOLS: readonly Tool[] = [
  {
    name: "mixer_list_commands",
    description:
      "Lista comandos e queries disponíveis (available-only) do registry, com filtro kind e paginação offset/limit.",
    inputSchema: LIST_INPUT_SCHEMA,
  },
  {
    name: "mixer_describe_command",
    description:
      "Descreve um comando registrado: schemas canônicos de input/output, capabilities, availability, undoPolicy e exemplos.",
    inputSchema: DESCRIBE_INPUT_SCHEMA,
  },
  {
    name: "mixer_execute_command",
    description:
      "Executa um command (mutação) pelo envelope canônico completo. Descriptor de query é barrado (kind gate).",
    inputSchema: ENVELOPE_INPUT_SCHEMA,
  },
  {
    name: "mixer_query",
    description:
      "Executa uma query read-only pelo envelope canônico completo. Descriptor de command é barrado (kind gate).",
    inputSchema: ENVELOPE_INPUT_SCHEMA,
  },
  {
    name: "mixer_begin_preview",
    description:
      "Inicia preview de transform (tool.begin). Envelope canônico com commandIdentifier tool.begin; token opaco e revisão fixa.",
    inputSchema: ENVELOPE_INPUT_SCHEMA,
  },
  {
    name: "mixer_update_preview",
    description:
      "Atualiza preview ativo (tool.update). Envelope canônico com commandIdentifier tool.update e previewIdentifier do cliente.",
    inputSchema: ENVELOPE_INPUT_SCHEMA,
  },
  {
    name: "mixer_commit_preview",
    description:
      "Confirma preview (tool.commit) aplicando a operação via dispatcher uma vez. Envelope canônico com commandIdentifier tool.commit.",
    inputSchema: ENVELOPE_INPUT_SCHEMA,
  },
  {
    name: "mixer_cancel_preview",
    description:
      "Cancela preview (tool.cancel) descartando o token sem efeito autoral. Envelope canônico com commandIdentifier tool.cancel.",
    inputSchema: ENVELOPE_INPUT_SCHEMA,
  },
];

export interface ListParameters {
  readonly kind?: "command" | "query";
  readonly offset: number;
  readonly limit: number;
}

const LIST_KEYS: ReadonlySet<string> = new Set(["kind", "offset", "limit"]);
const DESCRIBE_KEYS: ReadonlySet<string> = new Set(["identifier"]);

/** Params de list/describe são fronteira de confiança: shape inválido → erro de protocolo. */
export function readListParameters(args: Record<string, unknown> | undefined): ListParameters {
  const record = args ?? {};
  rejectUnknownKeys(record, LIST_KEYS, "mixer_list_commands");
  const kind = record.kind;
  if (kind !== undefined && kind !== "command" && kind !== "query") {
    throw new McpError(ErrorCode.InvalidParams, "kind deve ser command ou query.");
  }
  const offset = readCount(record.offset, "offset", 0, 0);
  const limit = readCount(record.limit, "limit", 1, 50);
  return { ...(kind !== undefined ? { kind } : {}), offset, limit };
}

export function readDescribeIdentifier(args: Record<string, unknown> | undefined): string {
  const record = args ?? {};
  rejectUnknownKeys(record, DESCRIBE_KEYS, "mixer_describe_command");
  const identifier = record.identifier;
  if (typeof identifier !== "string" || identifier.length === 0 || identifier.length > 128) {
    throw new McpError(
      ErrorCode.InvalidParams,
      "identifier deve ser string de 1 a 128 caracteres.",
    );
  }
  return identifier;
}

function rejectUnknownKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  toolName: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new McpError(ErrorCode.InvalidParams, `${toolName}: parâmetro desconhecido "${key}".`);
    }
  }
}

function readCount(value: unknown, label: string, minimum: number, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    throw new McpError(ErrorCode.InvalidParams, `${label} deve ser inteiro seguro >= ${minimum}.`);
  }
  return value;
}

/** Projeção de discovery (mesmos campos do CLI list); available-only pelo registry. */
export function listProjection(entry: RegisteredCommand): Record<string, unknown> {
  const { descriptor } = entry;
  return {
    identifier: descriptor.identifier,
    kind: descriptor.kind,
    schemaVersion: descriptor.schemaVersion,
    scope: descriptor.scope,
    title: descriptor.title,
    description: descriptor.description,
    requiredCapabilities: descriptor.requiredCapabilities,
  };
}

/** Projeção de describe (mesmos campos do CLI describe) com schemas do descriptor. */
export function describeProjection(entry: RegisteredCommand): Record<string, unknown> {
  const { descriptor, binding } = entry;
  return {
    identifier: descriptor.identifier,
    schemaVersion: descriptor.schemaVersion,
    kind: descriptor.kind,
    scope: descriptor.scope,
    title: descriptor.title,
    description: descriptor.description,
    requiredCapabilities: descriptor.requiredCapabilities,
    inputSchema: descriptor.inputSchema,
    outputSchema: descriptor.outputSchema,
    examples: descriptor.examples,
    availability: binding.availability,
    undoPolicy: binding.undoPolicy,
    ...(binding.requiresAsyncDispatch === true ? { requiresAsyncDispatch: true } : {}),
  };
}
