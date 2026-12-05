import { intAt, identifierAt } from "../../engine/geometry/editable-mesh/dense-array-access.ts";
import { getGeometryById, getObjectById } from "../../engine/document/document-lookup.ts";
import { evaluateDocumentGeometry } from "../../engine/document/evaluate-document-geometry.ts";
import {
  boundaryLoops,
  faceHalfEdgeLoop,
} from "../../engine/geometry/editable-mesh/navigate-editable-mesh.ts";
import { readEditableMeshWire } from "../../engine/geometry/editable-mesh/serialize-editable-mesh.ts";
import {
  queryFailure,
  readRequiredObjectIdentifier,
  toQueryFailure,
  type QueryHandler,
} from "./query-handler.ts";

/**
 * Inspeciona topologia de vértices/arestas/faces e identificadores estáveis sem mutar o
 * documento. Primitivas retornam identificadores nulos; malhas editáveis incluem
 * IDs estáveis, laços de borda e adjacência à borda.
 */
export const getMeshTopology: QueryHandler = (context, input) => {
  const identifier = readRequiredObjectIdentifier(input);
  if (!identifier.success) {
    return toQueryFailure(identifier);
  }
  const document = context.document?.document ?? null;
  if (document === null) {
    return queryFailure(
      "NOT_FOUND",
      `objeto "${identifier.value}" não existe: nenhum documento aberto.`,
      "/objectIdentifier",
    );
  }
  const object = getObjectById(document, identifier.value);
  if (object === null) {
    return queryFailure(
      "NOT_FOUND",
      `objeto "${identifier.value}" não existe.`,
      "/objectIdentifier",
    );
  }
  const geometry = getGeometryById(document, object.geometryIdentifier);
  if (geometry === null) {
    return queryFailure(
      "INVALID_DOCUMENT",
      `geometria "${object.geometryIdentifier}" do objeto não existe.`,
      "/objectIdentifier",
    );
  }
  const evaluated = evaluateDocumentGeometry(geometry);
  if (!evaluated.success) {
    return queryFailure("INVALID_INPUT", evaluated.message, "/objectIdentifier");
  }

  if (geometry.kind === "primitive") {
    return {
      success: true,
      output: {
        objectIdentifier: object.identifier,
        geometryIdentifier: geometry.identifier,
        sourceKind: "primitive",
        topology: evaluated.value.topology,
        boundaryLoopCount: 0,
        vertices: evaluated.value.vertices.map((position, index) => ({
          identifier: null,
          index,
          position: [...position],
        })),
        edges: evaluated.value.edges.map(([vertexA, vertexB], index) => ({
          identifier: null,
          index,
          vertexIndices: [vertexA, vertexB],
          vertexIdentifiers: [null, null],
          isBoundary: false,
        })),
        faces: evaluated.value.faces.map((face, index) => ({
          identifier: null,
          index,
          vertexIndices: [...face.vertexIndices],
          vertexIdentifiers: face.vertexIndices.map(() => null),
          normal: [...face.normal],
          isBoundaryAdjacent: false,
        })),
      },
      diagnostics: [],
    };
  }

  const readMesh = readEditableMeshWire(geometry.mesh);
  if (!readMesh.success) {
    return queryFailure("INVALID_DOCUMENT", readMesh.message, "/objectIdentifier");
  }
  const mesh = readMesh.value;
  const openLoops = boundaryLoops(mesh);
  const edgeRepresentativeHalfEdge = new Int32Array(mesh.edgeIds.length).fill(-1);
  for (let h = 0; h < mesh.halfEdgeIds.length; h += 1) {
    const edgeSlot = intAt(mesh.halfEdgeEdge, h);
    if (intAt(edgeRepresentativeHalfEdge, edgeSlot) === -1) {
      edgeRepresentativeHalfEdge[edgeSlot] = h;
    }
  }

  return {
    success: true,
    output: {
      objectIdentifier: object.identifier,
      geometryIdentifier: geometry.identifier,
      sourceKind: "editableMesh",
      topology: evaluated.value.topology,
      boundaryLoopCount: openLoops.length,
      vertices: evaluated.value.vertices.map((position, index) => ({
        identifier: identifierAt(mesh.vertexIds, index),
        index,
        position: [...position],
      })),
      edges: mesh.edgeIds.map((edgeIdentifier, index) => {
        const halfEdge = intAt(edgeRepresentativeHalfEdge, index);
        const twin = intAt(mesh.halfEdgeTwin, halfEdge);
        const vA = intAt(mesh.halfEdgeOrigin, halfEdge);
        const vB = intAt(mesh.halfEdgeOrigin, twin);
        const isBoundary =
          intAt(mesh.halfEdgeFace, halfEdge) === -1 || intAt(mesh.halfEdgeFace, twin) === -1;
        return {
          identifier: edgeIdentifier,
          index,
          vertexIndices: [vA, vB],
          vertexIdentifiers: [identifierAt(mesh.vertexIds, vA), identifierAt(mesh.vertexIds, vB)],
          isBoundary,
        };
      }),
      faces: evaluated.value.faces.map((face, index) => {
        const halfEdgeLoop = faceHalfEdgeLoop(mesh, index);
        const isBoundaryAdjacent = halfEdgeLoop.some(
          (slot) => intAt(mesh.halfEdgeFace, intAt(mesh.halfEdgeTwin, slot)) === -1,
        );
        return {
          identifier: identifierAt(mesh.faceIds, index),
          index,
          vertexIndices: [...face.vertexIndices],
          vertexIdentifiers: face.vertexIndices.map((vertexIndex) =>
            identifierAt(mesh.vertexIds, vertexIndex),
          ),
          normal: [...face.normal],
          isBoundaryAdjacent,
        };
      }),
    },
    diagnostics: [],
  };
};
