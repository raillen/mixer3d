import { DEFAULT_VIEW } from "../../src/editor/sessions/editor-session.ts";
import catalog from "../../docs/10-contracts/foundation-commands.json";
import documentFixture from "../../docs/10-contracts/fixtures/document-v1.json";
import {
  compileDescriptorSchemas,
  validateOutput,
  type CommandDiagnostic,
  type CompiledDescriptorSchemas,
  type SchemaValidationResult,
} from "../../src/application/commands/command-validation.ts";
import {
  readCatalogDescriptors,
  type CommandDescriptor,
  type JsonObject,
} from "../../src/application/commands/command-descriptor.ts";
import type { DocumentSnapshot } from "../../src/engine/document/document-data.ts";
import { validateDocumentData } from "../../src/engine/validation/validate-document-data.ts";
import type { QueryContext, QueryOutcome } from "../../src/application/queries/query-handler.ts";

/** Descriptors canônicos lidos do catálogo importado (autoridade única). */
export const descriptors: readonly CommandDescriptor[] = readCatalogDescriptors(catalog);

export function findDescriptor(identifier: string): CommandDescriptor {
  const descriptor = descriptors.find((candidate) => candidate.identifier === identifier);
  if (descriptor === undefined) {
    throw new Error(`descriptor "${identifier}" ausente no catálogo.`);
  }
  return descriptor;
}

export function compileDescriptor(identifier: string): CompiledDescriptorSchemas {
  const result = compileDescriptorSchemas(findDescriptor(identifier));
  if (!result.success) {
    throw new Error(`compilação de "${identifier}" falhou: ${result.reason}.`);
  }
  return result.value;
}

export function expectValidationSuccess(result: SchemaValidationResult): void {
  if (!result.success) {
    throw new Error(
      `validação falhou (${result.code}): ${JSON.stringify(result.diagnostics.slice(0, 3))}`,
    );
  }
}

export function expectValidationFailure(
  result: SchemaValidationResult,
  expectedCode: "INVALID_INPUT" | "UNSUPPORTED_SCHEMA_VERSION" = "INVALID_INPUT",
): readonly CommandDiagnostic[] {
  if (result.success) {
    throw new Error("esperava falha de validação, recebeu sucesso.");
  }
  if (result.code !== expectedCode) {
    throw new Error(`esperava código ${expectedCode}, recebeu ${result.code}.`);
  }
  return result.diagnostics;
}

/** Snapshot congelado a partir do golden fixture document-v1 (MIX-003). */
export function fixtureSnapshot(caseIdentifier: string, revision: number): DocumentSnapshot {
  const testCase = documentFixture.validCases.find(
    (candidate) => candidate.identifier === caseIdentifier,
  );
  if (testCase === undefined) {
    throw new Error(`caso válido "${caseIdentifier}" ausente no fixture.`);
  }
  const result = validateDocumentData(testCase.document);
  if (!result.success) {
    throw new Error(`fixture inválido: ${result.code} em ${result.fieldPath}.`);
  }
  return { document: result.value, revision };
}

const emptySession = {
  sessionIdentifier: "session-001",
  activeDocumentIdentifier: null,
  orderedSelection: [],
  activeElementIdentifier: null,
  view: DEFAULT_VIEW,
} as const;

export function cubeContext(): QueryContext {
  return {
    document: fixtureSnapshot("cube", 1),
    documentDirty: true,
    session: {
      sessionIdentifier: "session-001",
      activeDocumentIdentifier: "document-001",
      orderedSelection: ["object-001"],
      activeElementIdentifier: "object-001",
      view: DEFAULT_VIEW,
    },
  };
}

export function emptyDocumentContext(): QueryContext {
  return { document: fixtureSnapshot("empty", 0), documentDirty: true, session: emptySession };
}

export function noDocumentContext(): QueryContext {
  return { document: null, documentDirty: false, session: emptySession };
}

/** Outcome de query bem-sucedida com output validado contra o outputSchema canônico. */
export function expectQueryOutput(identifier: string, outcome: QueryOutcome): JsonObject {
  if (!outcome.success) {
    throw new Error(`query falhou (${outcome.code}): ${JSON.stringify(outcome.diagnostics)}`);
  }
  expectValidationSuccess(validateOutput(compileDescriptor(identifier), outcome.output));
  return outcome.output;
}
