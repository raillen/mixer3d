import { isRecord } from "../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../engine/validation/document-structure.ts";

/** Valor JSON serializável; fronteiras recebem `unknown` e validam antes de usar. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | JsonObject;

// Interface recursiva obrigatória: type alias com Record<string, JsonValue> é circular no TS.
export interface JsonObject {
  readonly [key: string]: JsonValue;
}

/**
 * Schema Draft 2020-12: objeto ou booleano. Conteúdo passa intacto ao validador
 * (meta-schema é a autoridade estrutural); por isso os valores são `unknown`.
 */
export type JsonSchema = boolean | Readonly<Record<string, unknown>>;

export type CommandKind = "command" | "query";

export type CommandScope = "document" | "session" | "external" | "none";

/** Descriptor canônico do catálogo foundation-commands.json (autoridade única, ADR-003 G2). */
export interface CommandDescriptor {
  readonly identifier: string;
  readonly schemaVersion: number;
  readonly kind: CommandKind;
  readonly scope: CommandScope;
  readonly title: string;
  readonly description: string;
  readonly requiredCapabilities: readonly string[];
  readonly inputSchema: JsonSchema;
  readonly outputSchema: JsonSchema;
  readonly examples: readonly JsonObject[];
}

/**
 * Lê o catálogo canônico importado de docs/10-contracts/ para descriptors tipados.
 * Dado contratual em tempo de composição: shape inválido é violação de invariante
 * e lança erro explícito (mesmo padrão do entry browser), nunca fallback silencioso.
 */
export function readCatalogDescriptors(catalog: unknown): readonly CommandDescriptor[] {
  if (!isRecord(catalog) || !Array.isArray(catalog.commands)) {
    throw new Error("foundation-commands.json deve conter um array commands.");
  }
  const entries: readonly unknown[] = catalog.commands;
  return entries.map(readDescriptor);
}

function readDescriptor(entry: unknown): CommandDescriptor {
  if (!isRecord(entry)) {
    throw new Error("descriptor do catálogo deve ser um objeto.");
  }
  const identifier = entry.identifier;
  if (!isSchemaText(identifier)) {
    throw new Error("descriptor.identifier deve ser string de 1 a 128 caracteres.");
  }
  const schemaVersion = entry.schemaVersion;
  if (
    typeof schemaVersion !== "number" ||
    !Number.isSafeInteger(schemaVersion) ||
    schemaVersion < 1
  ) {
    throw new Error(`descriptor "${identifier}": schemaVersion deve ser inteiro seguro >= 1.`);
  }
  const kind = entry.kind;
  if (kind !== "command" && kind !== "query") {
    throw new Error(`descriptor "${identifier}": kind deve ser command ou query.`);
  }
  const scope = entry.scope;
  if (scope !== "document" && scope !== "session" && scope !== "external" && scope !== "none") {
    throw new Error(
      `descriptor "${identifier}": scope deve ser document, session, external ou none.`,
    );
  }
  return {
    identifier,
    schemaVersion,
    kind,
    scope,
    title: readNonEmptyText(entry.title, identifier, "title"),
    description: readNonEmptyText(entry.description, identifier, "description"),
    requiredCapabilities: readCapabilities(entry.requiredCapabilities, identifier),
    inputSchema: readSchema(entry.inputSchema, identifier, "inputSchema"),
    outputSchema: readSchema(entry.outputSchema, identifier, "outputSchema"),
    examples: readExamples(entry.examples, identifier),
  };
}

function readNonEmptyText(value: unknown, identifier: string, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`descriptor "${identifier}": ${field} deve ser string não vazia.`);
  }
  return value;
}

function readCapabilities(value: unknown, identifier: string): readonly string[] {
  if (!Array.isArray(value)) {
    throw new Error(`descriptor "${identifier}": requiredCapabilities deve ser array.`);
  }
  const elements: readonly unknown[] = value;
  const capabilities: string[] = [];
  for (const element of elements) {
    if (!isSchemaText(element)) {
      throw new Error(
        `descriptor "${identifier}": requiredCapabilities deve conter strings de 1 a 128 caracteres.`,
      );
    }
    capabilities.push(element);
  }
  return capabilities;
}

function readSchema(value: unknown, identifier: string, field: string): JsonSchema {
  if (typeof value === "boolean" || isRecord(value)) {
    return value;
  }
  throw new Error(`descriptor "${identifier}": ${field} deve ser objeto ou booleano.`);
}

function readExamples(value: unknown, identifier: string): readonly JsonObject[] {
  if (!Array.isArray(value)) {
    throw new Error(`descriptor "${identifier}": examples deve ser array.`);
  }
  const elements: readonly unknown[] = value;
  const examples: JsonObject[] = [];
  for (const element of elements) {
    if (!isRecord(element)) {
      throw new Error(`descriptor "${identifier}": cada example deve ser um objeto.`);
    }
    // Proveniência JSON do catálogo garante valores JSON; o guard de record cobre a forma.
    examples.push(element as JsonObject);
  }
  return examples;
}
