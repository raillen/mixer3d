import { invalid, type MathematicsResult } from "../../mathematics/result.ts";
import type { Vector3 } from "../../mathematics/vector3.ts";
import { floatAt } from "./dense-array-access.ts";
import type { EditableMesh } from "./editable-mesh.ts";
import { assembleGeometry, type EvaluatedGeometry } from "../mesh-evaluation.ts";
import { faceVertexSlots } from "./navigate-editable-mesh.ts";

/**
 * Avalia uma malha half-edge para a saída comum do renderer/queries. N-gons
 * mantêm seus laços; arestas e normais derivam da topologia. A triangulação é
 * em leque (limite conhecido: n-gon côncavo pode gerar triângulo invertido;
 * Earcut é escopo dos operadores).
 */
export function evaluateEditableMesh(mesh: EditableMesh): MathematicsResult<EvaluatedGeometry> {
  const vertices: Vector3[] = [];
  for (let slot = 0; slot < mesh.vertexIds.length; slot += 1) {
    const position: Vector3 = [
      floatAt(mesh.vertexPositions, slot * 3),
      floatAt(mesh.vertexPositions, slot * 3 + 1),
      floatAt(mesh.vertexPositions, slot * 3 + 2),
    ];
    vertices.push(position);
  }
  const loops: number[][] = [];
  for (let faceSlot = 0; faceSlot < mesh.faceIds.length; faceSlot += 1) {
    const loop = faceVertexSlots(mesh, faceSlot);
    if (loop.length < 3) {
      return invalid("mesh.faces", `Face ${faceSlot} has fewer than 3 corners.`);
    }
    loops.push(loop);
  }
  return assembleGeometry(vertices, loops);
}
