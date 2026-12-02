import { isRecord } from "../../../engine/mathematics/value-guards.ts";
import { isSchemaText } from "../../../engine/validation/document-structure.ts";
import { encodeMixer3d } from "../../../infrastructure/storage/mixer3d-codec.ts";
import type { ProjectStorage } from "../../../infrastructure/storage/project-storage.ts";
import type { Sha256Port } from "../../../infrastructure/storage/sha256-port.ts";
import {
  mutationFailure,
  storageFailureOutcome,
  type AsyncMutationHandler,
} from "./mutation-handler.ts";

/**
 * project.save: grava o snapshot corrente no resourceIdentifier opaco concedido pelo host.
 * Encode valida o documento e calcula o digest dos bytes reais antes do I/O; o write é do
 * adapter (temp + fsync + rename atômico onde suportado). O handler NÃO limpa dirty nem
 * registra checkpoint — propõe outcome `checkpoint`; o dispatcher (único escritor) decide
 * no commit. `downloadInitiated` (adapter browser futuro, MIX-010) não é confirmação de
 * persistência: o dispatcher não registra checkpoint nem limpa dirty nesse caso.
 * Save não muda a revision autoral. A confirmação de overwrite e a revalidação de
 * target/revision capturado antes do staging são do dispatcher, nunca segurando lock no I/O.
 */
export function createProjectSaveHandler(
  storage: ProjectStorage,
  hash: Sha256Port,
): AsyncMutationHandler {
  return async (context, input) => {
    if (!isRecord(input) || !isSchemaText(input.resourceIdentifier)) {
      return mutationFailure(
        "INVALID_INPUT",
        "resourceIdentifier deve ser string de 1 a 128 caracteres.",
        "/arguments/resourceIdentifier",
      );
    }
    const snapshot = context.document;
    if (snapshot === null) {
      return mutationFailure("NOT_AVAILABLE", "project.save exige um documento aberto.", "");
    }
    const encoded = encodeMixer3d(snapshot.document, snapshot.revision, hash);
    if (!encoded.success) {
      return storageFailureOutcome(encoded);
    }
    const written = await storage.write(input.resourceIdentifier, encoded.value.bytes);
    if (!written.success) {
      return storageFailureOutcome(written);
    }
    const durability =
      written.durability === "downloadInitiated" ? "downloadInitiated" : "confirmed";
    return {
      success: true,
      kind: "checkpoint",
      savedRevision: encoded.value.revision,
      contentDigest: encoded.value.digest,
      durability,
      output: {
        savedRevision: encoded.value.revision,
        contentDigest: encoded.value.digest,
        durability,
      },
      diagnostics: [],
    };
  };
}
