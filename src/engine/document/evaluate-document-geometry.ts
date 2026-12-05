import type { MathematicsResult } from "../mathematics/result.ts";
import type { EvaluatedGeometry } from "../geometry/mesh-evaluation.ts";
import { evaluateEditableMesh } from "../geometry/editable-mesh/evaluate-editable-mesh.ts";
import { readEditableMeshWire } from "../geometry/editable-mesh/serialize-editable-mesh.ts";
import { evaluatePrimitive } from "../geometry/primitive.ts";
import type { DocumentGeometry } from "./document-data.ts";

/**
 * Avaliação única por tipo de geometria autoral. Consultas e renderer não
 * ramificam por kind; malha de wire é reconstruída (e revalidada) sob demanda.
 */
export function evaluateDocumentGeometry(
  geometry: DocumentGeometry,
): MathematicsResult<EvaluatedGeometry> {
  if (geometry.kind === "primitive") {
    return evaluatePrimitive(geometry.recipe);
  }
  const mesh = readEditableMeshWire(geometry.mesh);
  if (!mesh.success) {
    return {
      success: false,
      code: "INVALID_INPUT",
      fieldPath: mesh.fieldPath,
      message: mesh.message,
    };
  }
  return evaluateEditableMesh(mesh.value);
}
