import type { DocumentData } from "../document/document-data.ts";
import { freezeDocumentData } from "../document/freeze-document.ts";
import { isRecord } from "../mathematics/value-guards.ts";
import { checkSchemaVersion, readDocumentStructure } from "./document-structure.ts";
import {
  invalidDocument,
  type DocumentValidationFailure,
  type DocumentValidationResult,
} from "./document-validation-result.ts";

/**
 * Validação pura do documento v1: estrutura espelha document-v1.schema.json e
 * a semântica cobre IDs únicos entre recursos, existência e exclusividade de
 * geometria. Não repara, não lança para input inválido e não muta o input:
 * o sucesso devolve cópia própria congelada (ownership D5).
 */
export function validateDocumentData(input: unknown): DocumentValidationResult {
  if (!isRecord(input)) {
    return invalidDocument("", "document deve ser um objeto com os campos do schema v1.");
  }
  const versionFailure = checkSchemaVersion(input.schemaVersion);
  if (versionFailure !== null) {
    return versionFailure;
  }
  const parsed = readDocumentStructure(input);
  if (!parsed.success) {
    return parsed;
  }
  const semanticFailure = validateResourceSemantics(parsed.value);
  if (semanticFailure !== null) {
    return semanticFailure;
  }
  return { success: true, value: freezeDocumentData(parsed.value) };
}

/** IDs únicos entre objetos e geometrias; geometryIdentifier existente; exclusividade. */
function validateResourceSemantics(document: DocumentData): DocumentValidationFailure | null {
  const identifiers = new Set<string>();
  for (const [index, object] of document.objects.entries()) {
    if (identifiers.has(object.identifier)) {
      return invalidDocument(
        `objects[${index}].identifier`,
        `identifier "${object.identifier}" duplicado entre objetos e geometrias.`,
      );
    }
    identifiers.add(object.identifier);
  }
  const geometryIdentifiers = new Set<string>();
  for (const [index, geometry] of document.geometries.entries()) {
    if (identifiers.has(geometry.identifier)) {
      return invalidDocument(
        `geometries[${index}].identifier`,
        `identifier "${geometry.identifier}" duplicado entre objetos e geometrias.`,
      );
    }
    identifiers.add(geometry.identifier);
    geometryIdentifiers.add(geometry.identifier);
  }

  const referenceCounts = new Map<string, number>();
  for (const [index, object] of document.objects.entries()) {
    if (!geometryIdentifiers.has(object.geometryIdentifier)) {
      return invalidDocument(
        `objects[${index}].geometryIdentifier`,
        `geometria "${object.geometryIdentifier}" não existe.`,
      );
    }
    referenceCounts.set(
      object.geometryIdentifier,
      (referenceCounts.get(object.geometryIdentifier) ?? 0) + 1,
    );
  }
  for (const [index, geometry] of document.geometries.entries()) {
    const references = referenceCounts.get(geometry.identifier) ?? 0;
    if (references === 0) {
      return invalidDocument(
        `geometries[${index}].identifier`,
        `geometria órfã: nenhum objeto referencia "${geometry.identifier}".`,
      );
    }
    if (references > 1) {
      return invalidDocument(
        `geometries[${index}].identifier`,
        `geometria "${geometry.identifier}" compartilhada por ${references} objetos; a v0.1 exige exclusividade.`,
      );
    }
  }
  return null;
}
