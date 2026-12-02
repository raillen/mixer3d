import { queryFailure, type QueryHandler } from "./query-handler.ts";

/** Resumo autoral do documento aberto; sem documento → NOT_AVAILABLE (description do catálogo). */
export const getProjectSummary: QueryHandler = (context) => {
  const snapshot = context.document;
  if (snapshot === null) {
    return queryFailure("NOT_AVAILABLE", "project.getSummary exige um documento aberto.", "");
  }
  const document = snapshot.document;
  return {
    success: true,
    output: {
      documentIdentifier: document.identifier,
      name: document.name,
      units: document.units,
      objectCount: document.objects.length,
      geometryCount: document.geometries.length,
      dirty: context.documentDirty,
    },
    diagnostics: [],
  };
};
