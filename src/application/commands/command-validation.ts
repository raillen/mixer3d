import { isRecord } from "../../engine/mathematics/value-guards.ts";
import envelope from "../../../docs/10-contracts/command-envelope.schema.json";
import type { CommandDescriptor, JsonSchema } from "./command-descriptor.ts";
import {
  checkMetaSchema,
  checkSchemaReferences,
  compileSchema,
  escapePointerToken,
  type SchemaCheck,
  type SchemaCheckError,
} from "./schema-validator.ts";

/** Política runtime G8: no máximo 32 diagnostics por response (não está no schema). */
export const DIAGNOSTICS_LIMIT = 32;
export const MESSAGE_MAX_LENGTH = 2048;
export const FIELD_PATH_MAX_LENGTH = 512;

/** Versão de protocolo do envelope suportada; independente da versão do descriptor (G6). */
export const SUPPORTED_ENVELOPE_SCHEMA_VERSION = 1;

/** Códigos canônicos do envelope (command-envelope.schema.json). */
export type DiagnosticCode =
  | "INVALID_INPUT"
  | "UNKNOWN_COMMAND"
  | "UNSUPPORTED_SCHEMA_VERSION"
  | "NOT_AVAILABLE"
  | "NOT_FOUND"
  | "STALE_REVISION"
  | "LOCKED"
  | "UNSUPPORTED_TOPOLOGY"
  | "NEEDS_CONFIRMATION"
  | "PERMISSION_DENIED"
  | "CANCELLED"
  | "RESOURCE_LIMIT"
  | "CONFLICT"
  | "INVALID_DOCUMENT"
  | "IO_ERROR"
  | "INTERNAL_ERROR";

export type DiagnosticSeverity = "info" | "warning" | "error";

export interface CommandDiagnostic {
  readonly code: DiagnosticCode;
  readonly severity: DiagnosticSeverity;
  readonly message: string;
  readonly relatedIdentifiers: readonly string[];
  readonly fieldPath?: string;
  readonly remediationCommandIdentifier?: string;
}

/** União discriminada no padrão MathematicsResult; validação não repara nem transforma. */
export type SchemaValidationResult =
  | { readonly success: true }
  | {
      readonly success: false;
      readonly code: "INVALID_INPUT" | "UNSUPPORTED_SCHEMA_VERSION";
      readonly diagnostics: readonly CommandDiagnostic[];
    };

// $defs canônicos projetados por $ref, sem copiar conteúdo (autoridade única, G2).
const requestCheck = compileSchema({
  $id: envelope.$id,
  $defs: envelope.$defs,
  $ref: "#/$defs/request",
});
const responseCheck = compileSchema({
  $id: envelope.$id,
  $defs: envelope.$defs,
  $ref: "#/$defs/response",
});

/**
 * Duas etapas (G6/D-M4-4): shape mínimo + extração de schemaVersion primeiro;
 * versão futura → UNSUPPORTED_SCHEMA_VERSION; malformada/ausente cai na validação
 * completa v1 → INVALID_INPUT. UNKNOWN_COMMAND é resolvido antes do input (registry).
 */
export function validateEnvelopeRequest(input: unknown): SchemaValidationResult {
  if (isRecord(input)) {
    const version = input.schemaVersion;
    if (
      typeof version === "number" &&
      Number.isSafeInteger(version) &&
      version > SUPPORTED_ENVELOPE_SCHEMA_VERSION
    ) {
      return {
        success: false,
        code: "UNSUPPORTED_SCHEMA_VERSION",
        diagnostics: [
          {
            code: "UNSUPPORTED_SCHEMA_VERSION",
            severity: "error",
            message: `schemaVersion do envelope ${version} é mais nova que a suportada (${SUPPORTED_ENVELOPE_SCHEMA_VERSION}).`,
            relatedIdentifiers: [],
            fieldPath: "/schemaVersion",
          },
        ],
      };
    }
  }
  return validateWithFiniteGuard(requestCheck, input, "");
}

export function validateEnvelopeResponse(input: unknown): SchemaValidationResult {
  return validateWithFiniteGuard(responseCheck, input, "");
}

/** Descriptor compilado carrega o canônico + checagens instanciadas uma vez (ADR-003). */
export interface CompiledDescriptorSchemas {
  readonly descriptor: CommandDescriptor;
  readonly inputCheck: SchemaCheck;
  readonly outputCheck: SchemaCheck;
}

/** `arguments` isolado: fieldPath prefixado com `/arguments` para consistência com o envelope (G8). */
export function validateArguments(
  descriptor: CompiledDescriptorSchemas,
  input: unknown,
): SchemaValidationResult {
  return validateWithFiniteGuard(descriptor.inputCheck, input, "/arguments");
}

export function validateOutput(
  descriptor: CompiledDescriptorSchemas,
  output: unknown,
): SchemaValidationResult {
  return validateWithFiniteGuard(descriptor.outputCheck, output, "");
}

export type DescriptorCompilationResult =
  | { readonly success: true; readonly value: CompiledDescriptorSchemas }
  | {
      readonly success: false;
      readonly reason: "invalidSchema" | "unresolvedReference";
      readonly diagnostics: readonly CommandDiagnostic[];
    };

/** Meta-schema vendorizado + resolvabilidade de $ref internos antes de compilar (G7). */
export function compileDescriptorSchemas(
  descriptor: CommandDescriptor,
): DescriptorCompilationResult {
  const fields: readonly (readonly [string, JsonSchema])[] = [
    ["inputSchema", descriptor.inputSchema],
    ["outputSchema", descriptor.outputSchema],
  ];
  for (const [field, schema] of fields) {
    const metaErrors = checkMetaSchema(schema);
    if (metaErrors.length > 0) {
      return {
        success: false,
        reason: "invalidSchema",
        diagnostics: metaErrors.map((error) => toDiagnostic(error, `/${field}`)),
      };
    }
    const referenceErrors = checkSchemaReferences(schema);
    if (referenceErrors.length > 0) {
      return {
        success: false,
        reason: "unresolvedReference",
        diagnostics: referenceErrors.map((error) => toDiagnostic(error, `/${field}`)),
      };
    }
  }
  return {
    success: true,
    value: {
      descriptor,
      inputCheck: compileSchema(descriptor.inputSchema),
      outputCheck: compileSchema(descriptor.outputSchema),
    },
  };
}

function validateWithFiniteGuard(
  check: SchemaCheck,
  input: unknown,
  prefix: string,
): SchemaValidationResult {
  const errors = check(input);
  if (errors.length > 0) {
    return {
      success: false,
      code: "INVALID_INPUT",
      diagnostics: capDiagnostics(errors.map((error) => toDiagnostic(error, prefix))),
    };
  }
  // G10: type:number aceita NaN/Infinity em chamadas TS diretas; guards finitos complementam.
  const nonFinite: CommandDiagnostic[] = [];
  collectNonFiniteNumbers(input, prefix, nonFinite);
  if (nonFinite.length > 0) {
    return { success: false, code: "INVALID_INPUT", diagnostics: capDiagnostics(nonFinite) };
  }
  return { success: true };
}

function toDiagnostic(error: SchemaCheckError, prefix: string): CommandDiagnostic {
  // instanceLocation da biblioteca é `#/pointer`; fieldPath canônico é JSON Pointer puro (G8).
  const pointer = error.instanceLocation.startsWith("#")
    ? error.instanceLocation.slice(1)
    : error.instanceLocation;
  return {
    code: "INVALID_INPUT",
    severity: "error",
    message: error.message.slice(0, MESSAGE_MAX_LENGTH),
    relatedIdentifiers: [],
    fieldPath: `${prefix}${pointer}`.slice(0, FIELD_PATH_MAX_LENGTH),
  };
}

function capDiagnostics(diagnostics: readonly CommandDiagnostic[]): readonly CommandDiagnostic[] {
  return diagnostics.slice(0, DIAGNOSTICS_LIMIT);
}

function collectNonFiniteNumbers(
  input: unknown,
  pointer: string,
  diagnostics: CommandDiagnostic[],
): void {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) {
      diagnostics.push({
        code: "INVALID_INPUT",
        severity: "error",
        message:
          "número não finito (NaN/Infinity) em chamada direta; JSON não representa esse valor.",
        relatedIdentifiers: [],
        fieldPath: pointer.slice(0, FIELD_PATH_MAX_LENGTH),
      });
    }
    return;
  }
  if (Array.isArray(input)) {
    const elements: readonly unknown[] = input;
    elements.forEach((element, index) => {
      collectNonFiniteNumbers(element, `${pointer}/${index}`, diagnostics);
    });
    return;
  }
  if (isRecord(input)) {
    for (const [key, value] of Object.entries(input)) {
      collectNonFiniteNumbers(value, `${pointer}/${escapePointerToken(key)}`, diagnostics);
    }
  }
}
