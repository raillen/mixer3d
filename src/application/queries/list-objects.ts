import { invalid, success, type MathematicsResult } from "../../engine/mathematics/result.ts";
import { isRecord } from "../../engine/mathematics/value-guards.ts";
import { compareByIdentifier, projectSceneObject } from "./object-projection.ts";
import { toQueryFailure, type QueryHandler } from "./query-handler.ts";

const DEFAULT_OFFSET = 0;
const DEFAULT_LIMIT = 100;

/**
 * Lista objetos ordenados por identifier (code unit). Sem documento aberto o read
 * model é vazio (items [], total 0). O teto de limit (500) é autoridade do schema,
 * validado na fronteira; aqui só guardamos forma/finitude para chamadas diretas.
 */
export const listObjects: QueryHandler = (context, input) => {
  const pagination = readPagination(input);
  if (!pagination.success) {
    return toQueryFailure(pagination);
  }
  const objects = context.document?.document.objects ?? [];
  const ordered = [...objects].sort(compareByIdentifier);
  const { offset, limit } = pagination.value;
  const items = ordered.slice(offset, offset + limit).map(projectSceneObject);
  return { success: true, output: { items, total: objects.length }, diagnostics: [] };
};

function readPagination(
  input: unknown,
): MathematicsResult<{ readonly offset: number; readonly limit: number }> {
  if (!isRecord(input)) {
    return invalid("", "arguments deve ser um objeto.");
  }
  const offset = input.offset === undefined ? DEFAULT_OFFSET : input.offset;
  const limit = input.limit === undefined ? DEFAULT_LIMIT : input.limit;
  // Number.isInteger rejeita NaN/Infinity em chamada direta (G10).
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0) {
    return invalid("/offset", "offset deve ser inteiro finito >= 0.");
  }
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) {
    return invalid("/limit", "limit deve ser inteiro finito >= 1.");
  }
  return success({ offset, limit });
}
