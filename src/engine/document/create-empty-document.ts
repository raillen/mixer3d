import { invalid, success, type MathematicsResult } from "../mathematics/result.ts";
import { isSchemaText } from "../validation/document-structure.ts";
import {
  DOCUMENT_SCHEMA_VERSION,
  DOCUMENT_TEXT_MAX_LENGTH,
  type DocumentSnapshot,
  type DocumentUnits,
} from "./document-data.ts";
import { freezeDocumentData } from "./freeze-document.ts";

export interface CreateEmptyDocumentOptions {
  /** Identidade injetada pelo host (UUID ou gerador determinístico em fixture). */
  readonly createIdentifier: () => string;
  readonly name: string;
  readonly units: DocumentUnits;
}

/**
 * Documento vazio com revision inicial 0. Sem checkpoint persistido o conteúdo
 * é dirty por definição (dirty = comparação com o digest salvo; o storage chega
 * em MIX-007). Criação não entra em Undo. Erros de entrada são dados, não exceções.
 */
export function createEmptyDocument(
  options: CreateEmptyDocumentOptions,
): MathematicsResult<DocumentSnapshot> {
  const identifier = options.createIdentifier();
  if (!isSchemaText(identifier)) {
    return invalid(
      "identifier",
      `createIdentifier deve produzir string de 1 a ${DOCUMENT_TEXT_MAX_LENGTH} caracteres.`,
    );
  }
  if (!isSchemaText(options.name)) {
    return invalid("name", `name deve ser string de 1 a ${DOCUMENT_TEXT_MAX_LENGTH} caracteres.`);
  }
  // Revalidação em runtime para chamadas diretas sem tipagem (padrão do kernel).
  const units: unknown = options.units;
  if (units !== "meters" && units !== "generic") {
    return invalid("units", 'units deve ser "meters" ou "generic".');
  }

  const document = freezeDocumentData({
    schemaVersion: DOCUMENT_SCHEMA_VERSION,
    identifier,
    name: options.name,
    units,
    objects: [],
    geometries: [],
  });
  return success({ document, revision: 0 });
}
