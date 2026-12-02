import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import { decodeMixer3d } from "../../../infrastructure/storage/mixer3d-codec.ts";
import type { ProjectStorage } from "../../../infrastructure/storage/project-storage.ts";
import type { Sha256Port } from "../../../infrastructure/storage/sha256-port.ts";
import {
  mutationFailure,
  storageFailureOutcome,
  type AsyncMutationHandler,
} from "./mutation-handler.ts";

/**
 * project.open: lê bytes limitados pelo port e faz staging strict via decodeMixer3d
 * (ZIP/manifest/checksums/schema/semântica validados ANTES de qualquer troca). Propõe
 * outcome `lifecycle` com a revision salva do arquivo, dirty false e o digest do checkpoint.
 * A troca do documento ativo, a decisão sobre dirty (confirmação do host), a revalidação do
 * target capturado antes do staging e o reset de session/history/tokens são do dispatcher
 * (único escritor). Cancel/erro preserva documento, history, seleção e arquivo anteriores.
 * O documentIdentifier do arquivo é respeitado; nova documentSessionIdentifier é gerada.
 */
export function createProjectOpenHandler(
  storage: ProjectStorage,
  hash: Sha256Port,
): AsyncMutationHandler {
  return async (_context, input) => {
    if (!isRecord(input) || !isSchemaText(input.resourceIdentifier)) {
      return mutationFailure(
        "INVALID_INPUT",
        "resourceIdentifier deve ser string de 1 a 128 caracteres.",
        "/arguments/resourceIdentifier",
      );
    }
    const read = await storage.read(input.resourceIdentifier);
    if (!read.success) {
      return storageFailureOutcome(read);
    }
    const decoded = decodeMixer3d(read.value, hash);
    if (!decoded.success) {
      return storageFailureOutcome(decoded);
    }
    const document = decoded.value.document;
    return {
      success: true,
      kind: "lifecycle",
      document,
      savedRevision: decoded.value.revision,
      dirty: false,
      checkpointDigest: decoded.value.digest,
      output: {
        documentIdentifier: document.identifier,
        name: document.name,
        units: document.units,
        objectCount: document.objects.length,
        geometryCount: document.geometries.length,
        dirty: false,
      },
      diagnostics: [],
    };
  };
}
