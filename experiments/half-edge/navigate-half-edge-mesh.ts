import { floatAt, intAt, stringAt } from "./dense-array-access.ts";
import type { HalfEdgeMesh } from "./half-edge-mesh.ts";

/** Half-edge slots of one face loop, in winding order. Throws on corrupt links. */
export function faceHalfEdgeLoop(mesh: HalfEdgeMesh, faceSlot: number): number[] {
  const start = intAt(mesh.faceHalfEdge, faceSlot);
  const loop: number[] = [];
  let current = start;
  do {
    loop.push(current);
    current = intAt(mesh.halfEdgeNext, current);
    if (loop.length > mesh.halfEdgeIds.length) {
      throw new Error(
        `Face ${faceSlot} loop does not close within ${mesh.halfEdgeIds.length} steps.`,
      );
    }
  } while (current !== start);
  return loop;
}

export function faceVertexSlots(mesh: HalfEdgeMesh, faceSlot: number): number[] {
  return faceHalfEdgeLoop(mesh, faceSlot).map((slot) => intAt(mesh.halfEdgeOrigin, slot));
}

export function halfEdgeDestination(mesh: HalfEdgeMesh, halfEdgeSlot: number): number {
  return intAt(mesh.halfEdgeOrigin, intAt(mesh.halfEdgeNext, halfEdgeSlot));
}

export function boundaryHalfEdgeSlots(mesh: HalfEdgeMesh): number[] {
  const slots: number[] = [];
  for (let slot = 0; slot < mesh.halfEdgeIds.length; slot += 1) {
    if (intAt(mesh.halfEdgeFace, slot) === -1) {
      slots.push(slot);
    }
  }
  return slots;
}

/** Closed border loops as half-edge slot lists; empty for closed meshes. */
export function boundaryLoops(mesh: HalfEdgeMesh): number[][] {
  const visited = new Set<number>();
  const loops: number[][] = [];
  for (const start of boundaryHalfEdgeSlots(mesh)) {
    if (visited.has(start)) {
      continue;
    }
    const loop: number[] = [];
    let current = start;
    do {
      loop.push(current);
      visited.add(current);
      current = intAt(mesh.halfEdgeNext, current);
      if (loop.length > mesh.halfEdgeIds.length) {
        throw new Error("Boundary loop does not close; structure is corrupt.");
      }
    } while (current !== start);
    loops.push(loop);
  }
  return loops;
}

/**
 * Structural invariant check used after build, edit and deserialization.
 * Returns diagnostic messages; empty means the record satisfies the spike
 * invariants (twin symmetry, loop closure, valid indices, finite data, IDs).
 */
export function validateHalfEdgeMesh(mesh: HalfEdgeMesh): string[] {
  const shapeProblems = validateArrayShapes(mesh);
  if (shapeProblems.length > 0) {
    return shapeProblems;
  }
  return [
    ...validateIdentifiers(mesh),
    ...validateHalfEdgeLinks(mesh),
    ...validateFaceAndBoundaryLoops(mesh),
  ];
}

function validateArrayShapes(mesh: HalfEdgeMesh): string[] {
  const problems: string[] = [];
  const vertexCount = mesh.vertexIds.length;
  const halfEdgeCount = mesh.halfEdgeIds.length;
  if (mesh.vertexPositions.length !== vertexCount * 3) {
    problems.push("vertexPositions length must be 3 per vertex.");
  }
  for (const [name, array] of [
    ["halfEdgeOrigin", mesh.halfEdgeOrigin],
    ["halfEdgeTwin", mesh.halfEdgeTwin],
    ["halfEdgeNext", mesh.halfEdgeNext],
    ["halfEdgePrevious", mesh.halfEdgePrevious],
    ["halfEdgeFace", mesh.halfEdgeFace],
    ["halfEdgeEdge", mesh.halfEdgeEdge],
    ["cornerMaterial", mesh.cornerMaterial],
  ] as const) {
    if (array.length !== halfEdgeCount) {
      problems.push(`${name} length must match half-edge count.`);
    }
  }
  if (mesh.cornerUv.length !== halfEdgeCount * 2) {
    problems.push("cornerUv length must be 2 per half-edge.");
  }
  if (mesh.faceHalfEdge.length !== mesh.faceIds.length) {
    problems.push("faceHalfEdge length must match face count.");
  }
  if (mesh.vertexHalfEdge.length !== vertexCount) {
    problems.push("vertexHalfEdge length must match vertex count.");
  }
  for (let index = 0; index < mesh.vertexPositions.length; index += 1) {
    if (!Number.isFinite(floatAt(mesh.vertexPositions, index))) {
      problems.push(`vertexPositions[${index}] is not finite.`);
    }
  }
  for (let index = 0; index < mesh.cornerUv.length; index += 1) {
    if (!Number.isFinite(floatAt(mesh.cornerUv, index))) {
      problems.push(`cornerUv[${index}] is not finite.`);
    }
  }
  return problems;
}

function validateIdentifiers(mesh: HalfEdgeMesh): string[] {
  const problems: string[] = [];
  for (const [name, identifiers] of [
    ["vertexIds", mesh.vertexIds],
    ["halfEdgeIds", mesh.halfEdgeIds],
    ["edgeIds", mesh.edgeIds],
    ["faceIds", mesh.faceIds],
  ] as const) {
    const seen = new Set<string>();
    for (const identifier of identifiers) {
      if (identifier.length === 0) {
        problems.push(`${name} contains an empty identifier.`);
      }
      if (seen.has(identifier)) {
        problems.push(`${name} contains duplicate identifier ${identifier}.`);
      }
      seen.add(identifier);
    }
  }
  return problems;
}

function validateHalfEdgeLinks(mesh: HalfEdgeMesh): string[] {
  const problems: string[] = [];
  const halfEdgeCount = mesh.halfEdgeIds.length;
  const inRange = (slot: number, count: number): boolean =>
    Number.isInteger(slot) && slot >= 0 && slot < count;
  for (let slot = 0; slot < halfEdgeCount; slot += 1) {
    const twin = intAt(mesh.halfEdgeTwin, slot);
    const next = intAt(mesh.halfEdgeNext, slot);
    const previous = intAt(mesh.halfEdgePrevious, slot);
    const face = intAt(mesh.halfEdgeFace, slot);
    const origin = intAt(mesh.halfEdgeOrigin, slot);
    if (!inRange(twin, halfEdgeCount) || intAt(mesh.halfEdgeTwin, twin) !== slot || twin === slot) {
      problems.push(`half-edge ${slot}: twin link broken.`);
    }
    if (!inRange(next, halfEdgeCount) || intAt(mesh.halfEdgePrevious, next) !== slot) {
      problems.push(`half-edge ${slot}: next/previous link broken.`);
    }
    if (!inRange(previous, halfEdgeCount) || intAt(mesh.halfEdgeNext, previous) !== slot) {
      problems.push(`half-edge ${slot}: previous/next link broken.`);
    }
    if (!inRange(origin, mesh.vertexIds.length)) {
      problems.push(`half-edge ${slot}: origin out of range.`);
    }
    if (face !== -1 && !inRange(face, mesh.faceIds.length)) {
      problems.push(`half-edge ${slot}: face out of range.`);
    }
    if (!inRange(intAt(mesh.halfEdgeEdge, slot), mesh.edgeIds.length)) {
      problems.push(`half-edge ${slot}: edge out of range.`);
    }
    if (inRange(twin, halfEdgeCount) && intAt(mesh.halfEdgeOrigin, twin) === origin) {
      problems.push(`half-edge ${slot}: degenerate edge (twin shares origin).`);
    }
    if (inRange(next, halfEdgeCount) && inRange(origin, mesh.vertexIds.length)) {
      const destination = intAt(mesh.halfEdgeOrigin, next);
      if (inRange(twin, halfEdgeCount) && intAt(mesh.halfEdgeOrigin, twin) !== destination) {
        problems.push(`half-edge ${slot}: twin origin does not match destination.`);
      }
    }
  }
  for (let vertex = 0; vertex < mesh.vertexIds.length; vertex += 1) {
    const outgoing = intAt(mesh.vertexHalfEdge, vertex);
    if (
      outgoing !== -1 &&
      (!inRange(outgoing, halfEdgeCount) || intAt(mesh.halfEdgeOrigin, outgoing) !== vertex)
    ) {
      problems.push(`vertex ${vertex}: vertexHalfEdge does not start at the vertex.`);
    }
  }
  return problems;
}

function validateFaceAndBoundaryLoops(mesh: HalfEdgeMesh): string[] {
  const problems: string[] = [];
  for (let face = 0; face < mesh.faceIds.length; face += 1) {
    try {
      const loop = faceHalfEdgeLoop(mesh, face);
      if (loop.length < 3) {
        problems.push(`face ${face}: loop has fewer than 3 corners.`);
      }
      for (const slot of loop) {
        if (intAt(mesh.halfEdgeFace, slot) !== face) {
          problems.push(`face ${face}: loop crosses into another face at half-edge ${slot}.`);
        }
      }
    } catch (error) {
      problems.push(`face ${face}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  try {
    for (const loop of boundaryLoops(mesh)) {
      for (const slot of loop) {
        if (intAt(mesh.halfEdgeFace, slot) !== -1) {
          problems.push(`boundary loop contains face half-edge ${slot}.`);
        }
      }
    }
  } catch (error) {
    problems.push(`boundary: ${error instanceof Error ? error.message : String(error)}`);
  }
  return problems;
}

/** Stable identifier lookups; slot order is never identity. */
export function faceSlotByIdentifier(mesh: HalfEdgeMesh, identifier: string): number {
  const slot = mesh.faceIds.indexOf(identifier);
  if (slot === -1) {
    throw new Error(`Face identifier ${identifier} not found.`);
  }
  return slot;
}

export function vertexSlotByIdentifier(mesh: HalfEdgeMesh, identifier: string): number {
  const slot = mesh.vertexIds.indexOf(identifier);
  if (slot === -1) {
    throw new Error(`Vertex identifier ${identifier} not found.`);
  }
  return slot;
}

export function halfEdgeIdentifierAt(mesh: HalfEdgeMesh, slot: number): string {
  return stringAt(mesh.halfEdgeIds, slot);
}
