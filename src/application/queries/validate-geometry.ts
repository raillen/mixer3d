import { getGeometryById } from "../../engine/document/document-lookup.ts";
import { evaluateDocumentGeometry } from "../../engine/document/evaluate-document-geometry.ts";
import { diagnoseEditableMesh } from "../../engine/geometry/editable-mesh/diagnose-editable-mesh.ts";
import { readEditableMeshWire } from "../../engine/geometry/editable-mesh/serialize-editable-mesh.ts";
import { DIAGNOSTICS_LIMIT, type CommandDiagnostic } from "../commands/command-validation.ts";
import { compareByIdentifier } from "./object-projection.ts";
import {
  queryFailure,
  readOptionalObjectIdentifier,
  toQueryFailure,
  type QueryHandler,
} from "./query-handler.ts";

/**
 * Valida geometrias por avaliação pura (evaluateDocumentGeometry) e Geometry Doctor
 * (diagnoseEditableMesh) em malhas editáveis. Geometria inválida é resultado
 * valid:false com diagnóstico localizável, nunca reparo nem falha da query; ordem
 * determinística por identifier.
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
      pushDiagnostic(diagnostics, {
        code: "INVALID_DOCUMENT",
        severity: "warning",
        message: `geometria "${object.geometryIdentifier}" do objeto não existe.`,
        relatedIdentifiers: [object.identifier],
      });
      continue;
    }

    if (geometry.kind === "editableMesh") {
      const readMesh = readEditableMeshWire(geometry.mesh);
      if (!readMesh.success) {
        valid = false;
        pushDiagnostic(diagnostics, {
          code: "INVALID_DOCUMENT",
          severity: "warning",
          message: readMesh.message,
          relatedIdentifiers: [object.identifier, geometry.identifier],
        });
        continue;
      }
      const report = diagnoseEditableMesh(readMesh.value, object.identifier);
      if (!report.valid) {
        valid = false;
      }
      for (const finding of report.findings) {
        pushDiagnostic(diagnostics, {
          code: finding.code,
          severity: finding.severity,
          message: finding.message,
          relatedIdentifiers: [...finding.relatedIdentifiers],
          ...(finding.remediationCommandIdentifier !== undefined
            ? { remediationCommandIdentifier: finding.remediationCommandIdentifier }
            : {}),
        });
      }
      if (report.valid) {
        const evaluated = evaluateDocumentGeometry(geometry);
        if (!evaluated.success) {
          valid = false;
          pushDiagnostic(diagnostics, {
            code: "INVALID_INPUT",
            severity: "warning",
            message: evaluated.message,
            relatedIdentifiers: [object.identifier],
          });
        }
      }
      continue;
    }

    const evaluated = evaluateDocumentGeometry(geometry);
    if (!evaluated.success) {
      valid = false;
      pushDiagnostic(diagnostics, {
        code: "INVALID_INPUT",
        severity: "warning",
        message: evaluated.message,
        relatedIdentifiers: [object.identifier],
      });
    }
  }
  return { success: true, output: { valid, checkedObjectCount: targets.length }, diagnostics };
};

function pushDiagnostic(diagnostics: CommandDiagnostic[], item: CommandDiagnostic): void {
  if (diagnostics.length < DIAGNOSTICS_LIMIT) {
    diagnostics.push(item);
  }
}
