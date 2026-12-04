import { projectView } from "./view-projection.ts";
import type { QueryHandler } from "./query-handler.ts";

/** Câmera, shading e ferramenta ativos da sessão; read-only. */
export const getView: QueryHandler = (context) => ({
  success: true,
  output: projectView(context.session.view),
  diagnostics: [],
});
