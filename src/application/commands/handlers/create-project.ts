import { createEmptyDocument } from "../../../engine/document/create-empty-document.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import { mutationFailure, type MutationHandler } from "./mutation-handler.ts";

/**
 * project.create: novo documento vazio, revision 0, dirty=true (declarado pelo host,
 * sem checkpoint persistido). Lifecycle NÃO entra em Undo. A confirmação de substituição
 * dirty e a revalidação de target/revision são do dispatcher (writer), não do handler.
 */
export const createProject: MutationHandler = (context, input) => {
  if (!isRecord(input) || !isSchemaText(input.name)) {
    return mutationFailure(
      "INVALID_INPUT",
      "name deve ser string de 1 a 128 caracteres.",
      "/arguments/name",
    );
  }
  if (input.units !== "meters" && input.units !== "generic") {
    return mutationFailure(
      "INVALID_INPUT",
      'units deve ser "meters" ou "generic".',
      "/arguments/units",
    );
  }
  const created = createEmptyDocument({
    createIdentifier: () => context.createIdentifier("document"),
    name: input.name,
    units: input.units,
  });
  if (!created.success) {
    return mutationFailure("INVALID_INPUT", created.message, `/arguments/${created.fieldPath}`);
  }
  const document = created.value.document;
  return {
    success: true,
    kind: "lifecycle",
    document,
    output: {
      documentIdentifier: document.identifier,
      name: document.name,
      units: document.units,
      objectCount: 0,
      geometryCount: 0,
      dirty: true,
    },
    diagnostics: [],
  };
};
