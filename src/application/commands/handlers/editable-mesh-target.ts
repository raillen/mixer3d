import type {
  DocumentGeometry,
  EditableMeshGeometry,
  SceneObject,
} from "../../../engine/document/document-data.ts";
import { getGeometryById, getObjectById } from "../../../engine/document/document-lookup.ts";
import type {
  EditableMesh,
  EditableMeshErrorCode,
  MeshEditResult,
} from "../../../engine/geometry/editable-mesh/editable-mesh.ts";
import {
  readEditableMeshWire,
  toEditableMeshWire,
} from "../../../engine/geometry/editable-mesh/serialize-editable-mesh.ts";
import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import type { DiagnosticCode } from "../command-validation.ts";
import { mutationFailure, type MutationContext, type MutationOutcome } from "./mutation-handler.ts";

export interface ResolvedEditableMeshTarget {
  readonly object: SceneObject;
  readonly geometry: EditableMeshGeometry;
  readonly mesh: EditableMesh;
}

/**
 * Resolve o alvo editável para operadores topológicos (`mesh.*`). Rejeita objeto
 * ausente/locked, geometria órfã ou primitiva não convertida com diagnóstico
 * localizável e remediação explícita (`object.convertToEditableMesh`).
 */
export function resolveEditableMeshTarget(
  context: MutationContext,
  input: unknown,
):
  | {
      readonly success: true;
      readonly target: ResolvedEditableMeshTarget;
      readonly record: Record<string, unknown>;
    }
  | { readonly success: false; readonly outcome: MutationOutcome } {
  const document = context.document?.document ?? null;
  if (document === null) {
    return {
      success: false,
      outcome: mutationFailure("NOT_AVAILABLE", "Operação de malha exige um documento aberto."),
    };
  }
  if (!isRecord(input) || !isSchemaText(input.objectIdentifier)) {
    return {
      success: false,
      outcome: mutationFailure(
        "INVALID_INPUT",
        "objectIdentifier deve ser string de 1 a 128 caracteres.",
        "/arguments/objectIdentifier",
      ),
    };
  }
  const object = getObjectById(document, input.objectIdentifier);
  if (object === null) {
    return {
      success: false,
      outcome: mutationFailure(
        "NOT_FOUND",
        `objeto "${input.objectIdentifier}" não existe.`,
        "/arguments/objectIdentifier",
        [input.objectIdentifier],
      ),
    };
  }
  if (object.locked) {
    return {
      success: false,
      outcome: mutationFailure(
        "LOCKED",
        `objeto "${input.objectIdentifier}" está locked.`,
        "/arguments/objectIdentifier",
        [input.objectIdentifier],
      ),
    };
  }
  const geometry: DocumentGeometry | null = getGeometryById(document, object.geometryIdentifier);
  if (geometry === null) {
    return {
      success: false,
      outcome: mutationFailure(
        "INVALID_DOCUMENT",
        `geometria "${object.geometryIdentifier}" do objeto não existe.`,
        "/arguments/objectIdentifier",
        [object.identifier],
      ),
    };
  }
  if (geometry.kind !== "editableMesh") {
    return {
      success: false,
      outcome: {
        success: false,
        code: "UNSUPPORTED_TOPOLOGY",
        diagnostics: [
          {
            code: "UNSUPPORTED_TOPOLOGY",
            severity: "error",
            message: `objeto "${object.identifier}" ainda usa primitiva; converta para malha editável antes de editar topologia.`,
            relatedIdentifiers: [object.identifier, geometry.identifier],
            fieldPath: "/arguments/objectIdentifier",
            remediationCommandIdentifier: "object.convertToEditableMesh",
          },
        ],
      },
    };
  }
  const readMesh = readEditableMeshWire(geometry.mesh);
  if (!readMesh.success) {
    return {
      success: false,
      outcome: mutationFailure(
        "INVALID_DOCUMENT",
        readMesh.message,
        "/arguments/objectIdentifier",
        [object.identifier, geometry.identifier],
      ),
    };
  }
  return {
    success: true,
    target: { object, geometry, mesh: readMesh.value },
    record: { ...input },
  };
}

export function mapEditableMeshFailure(
  failure: {
    readonly code: EditableMeshErrorCode;
    readonly fieldPath: string;
    readonly message: string;
  },
  objectIdentifier: string,
): MutationOutcome {
  const diagnosticCode: DiagnosticCode =
    failure.code === "INVALID_INPUT" ? "INVALID_INPUT" : "UNSUPPORTED_TOPOLOGY";
  const pointer = failure.fieldPath.length > 0 ? `/arguments/${failure.fieldPath}` : "/arguments";
  return mutationFailure(diagnosticCode, failure.message, pointer, [objectIdentifier]);
}

export function buildMeshMutationOutcome(
  target: ResolvedEditableMeshTarget,
  result: Pick<
    MeshEditResult,
    "mesh" | "remap" | "createdFaceIdentifiers" | "deletedIdentifiers"
  > & { readonly createdVertexIdentifiers?: readonly string[] },
): MutationOutcome {
  const after: EditableMeshGeometry = {
    identifier: target.geometry.identifier,
    kind: "editableMesh",
    mesh: toEditableMeshWire(result.mesh),
  };
  return {
    success: true,
    kind: "authoring",
    patch: {
      kind: "replaceGeometry",
      geometryIdentifier: target.geometry.identifier,
      before: target.geometry,
      after,
    },
    output: {
      objectIdentifier: target.object.identifier,
      geometryIdentifier: target.geometry.identifier,
      vertexCount: result.mesh.vertexIds.length,
      edgeCount: result.mesh.edgeIds.length,
      faceCount: result.mesh.faceIds.length,
      createdVertexIdentifiers: [...(result.createdVertexIdentifiers ?? [])],
      createdFaceIdentifiers: [...result.createdFaceIdentifiers],
      deletedIdentifiers: [...result.deletedIdentifiers],
      remap: result.remap.map((entry) => ({
        oldIdentifier: entry.oldIdentifier,
        newIdentifiers: [...entry.newIdentifiers],
      })),
    },
    diagnostics: [],
  };
}

export function buildMeshNoChangeOutcome(target: ResolvedEditableMeshTarget): MutationOutcome {
  return {
    success: true,
    kind: "noChange",
    output: {
      objectIdentifier: target.object.identifier,
      geometryIdentifier: target.geometry.identifier,
      vertexCount: target.mesh.vertexIds.length,
      edgeCount: target.mesh.edgeIds.length,
      faceCount: target.mesh.faceIds.length,
      createdVertexIdentifiers: [],
      createdFaceIdentifiers: [],
      deletedIdentifiers: [],
      remap: [],
    },
    diagnostics: [],
  };
}
