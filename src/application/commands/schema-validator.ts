import { dereference, Validator } from "@cfworker/json-schema";
import type { Schema } from "@cfworker/json-schema";
import { isRecord } from "../../engine/mathematics/value-guards.ts";
import metaSchemaBundle from "./draft-2020-12-meta-schema.bundle.json";

/**
 * Adapter de biblioteca (ADR-003, exceção justificada): único módulo que importa
 * @cfworker/json-schema@4.1.7. Tipos da biblioteca nunca escapam para a API pública;
 * `validate(instance: any)` recebe `unknown` e o resultado é mapeado para tipos nossos.
 * Não importar o `const enum OutputFormat` (isolatedModules).
 *
 * LIMITAÇÃO VERIFICADA EM 4.1.7: `$dynamicRef`/`$dynamicAnchor` são silenciosamente
 * ignorados (só `$recursiveRef` de 2019-09 existe). O bundle vendorizado aplica a
 * transformação D-M4-1a e é válido SOMENTE como raiz de validação — nunca usar um
 * vocabulário embutido como raiz (ver proveniência em docs/02-automation/command-system.md).
 */

/** Erro estrutural cru; `instanceLocation` vem da biblioteca no formato `#/pointer`. */
export interface SchemaCheckError {
  readonly keyword: string;
  readonly instanceLocation: string;
  readonly message: string;
}

/** Checagem compilada uma vez por schema (ADR-003); array vazio = instância válida. */
export type SchemaCheck = (input: unknown) => readonly SchemaCheckError[];

export function compileSchema(schema: unknown): SchemaCheck {
  const validator = new Validator(cloneSchema(schema), "2020-12", false);
  return (input) => {
    const result = validator.validate(input);
    return result.valid
      ? []
      : result.errors.map((unit) => ({
          keyword: unit.keyword,
          instanceLocation: unit.instanceLocation,
          message: unit.error,
        }));
  };
}

const metaSchemaCheck = compileSchema(metaSchemaBundle);

/** Meta-schema oficial 2020-12 vendorizado (D-M4-1/D-M4-1a); [] = schema válido. */
export function checkMetaSchema(schema: unknown): readonly SchemaCheckError[] {
  return metaSchemaCheck(schema);
}

/**
 * Resolvabilidade de `$ref` internos via lookup da própria biblioteca (sem reimplementar
 * resolução). Refs remotos não são suportados pelo validador e aparecem como não resolvidos.
 */
export function checkSchemaReferences(schema: unknown): readonly SchemaCheckError[] {
  const clone = cloneSchema(schema);
  let lookup: Record<string, Schema | boolean>;
  try {
    lookup = dereference(clone);
  } catch (error) {
    const message = error instanceof Error ? error.message : "falha ao dereferenciar schema.";
    return [{ keyword: "$ref", instanceLocation: "#", message }];
  }
  const unresolved: SchemaCheckError[] = [];
  collectUnresolvedReferences(clone, lookup, "#", unresolved);
  return unresolved;
}

function collectUnresolvedReferences(
  node: unknown,
  lookup: Record<string, Schema | boolean>,
  location: string,
  unresolved: SchemaCheckError[],
): void {
  if (Array.isArray(node)) {
    const elements: readonly unknown[] = node;
    elements.forEach((element, index) => {
      collectUnresolvedReferences(element, lookup, `${location}/${index}`, unresolved);
    });
    return;
  }
  if (!isRecord(node)) {
    return;
  }
  // Narrowing na fronteira do adapter: Schema é assinável a Record<string, unknown>.
  const schemaNode = node as Schema;
  const absoluteReference = schemaNode.__absolute_ref__;
  if (
    typeof schemaNode.$ref === "string" &&
    absoluteReference !== undefined &&
    lookup[absoluteReference] === undefined
  ) {
    unresolved.push({
      keyword: "$ref",
      instanceLocation: location,
      message: `Unresolved $ref "${schemaNode.$ref}".`,
    });
  }
  for (const [key, value] of Object.entries(node)) {
    collectUnresolvedReferences(
      value,
      lookup,
      `${location}/${escapePointerToken(key)}`,
      unresolved,
    );
  }
}

/** RFC 6901: `~` e `/` escapados em tokens de JSON Pointer. */
export function escapePointerToken(token: string): string {
  return token.replaceAll("~", "~0").replaceAll("/", "~1");
}

function cloneSchema(schema: unknown): Schema | boolean {
  if (typeof schema === "boolean") {
    return schema;
  }
  if (!isRecord(schema)) {
    throw new Error("schema deve ser objeto ou booleano.");
  }
  // Clone preserva o JSON canônico: dereference define propriedades não enumeráveis no objeto.
  return structuredClone(schema);
}
