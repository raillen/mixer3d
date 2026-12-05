import { getGeometryById } from "../../engine/document/document-lookup.ts";
import { evaluateDocumentGeometry } from "../../engine/document/evaluate-document-geometry.ts";
import type { CommandDiagnostic } from "../commands/command-validation.ts";
import { compareByIdentifier } from "./object-projection.ts";
import {
  queryFailure,
  readOptionalObjectIdentifier,
  toQueryFailure,
  type QueryHandler,
} from "./query-handler.ts";

/**
 * Valida geometrias por avaliação pura (evaluateDocumentGeometry).
 * Geometria inválida é resultado valid:false com diagnóstico warning, nunca reparo
 * nem falha da query; ordem determinística por identifier. Sem documento: vacuamente
 * válido com checkedObjectCount 0 (read model vazio, mesmo critério de object.list).
 */
export const validateGeometry: QueryHandler = (context, input) => {
  const identifier = readOptionalObjectIdentifier(input);
  if (!identifier.success) {
    return toQueryFailure(identifier);
  }
  const document = context.document?.document ?? null;
  const objects = document?.objects ?? [];
  const targets =
    identifier.value === null
      ? [...objects].sort(compareByIdentifier)
      : objects.filter((object) => object.identifier === identifier.value);
  if (identifier.value !== null && targets.length === 0) {
    return queryFailure(
      "NOT_FOUND",
      `objeto "${identifier.value}" não existe.`,
      "/objectIdentifier",
    );
  }
  let valid = true;
  const diagnostics: CommandDiagnostic[] = [];
  for (const object of targets) {
    const geometry =
      document === null ? null : getGeometryById(document, object.geometryIdentifier);
    if (geometry === null) {
      valid = false;
      diagnostics.push({
        code: "INVALID_DOCUMENT",
        severity: "warning",
        message: `geometria "${object.geometryIdentifier}" do objeto não existe.`,
        relatedIdentifiers: [object.identifier],
      });
      continue;
    }
    const evaluated = evaluateDocumentGeometry(geometry);
    if (!evaluated.success) {
      valid = false;
      diagnostics.push({
        code: "INVALID_INPUT",
        severity: "warning",
        message: evaluated.message,
        relatedIdentifiers: [object.identifier],
      });
    }
  }
  return { success: true, output: { valid, checkedObjectCount: targets.length }, diagnostics };
};
