import { ARCHIVE_MAX_BYTES } from "./mixer3d-format.ts";
import type { ProjectStorage, StorageWriteResult } from "./project-storage.ts";
import { storageFailure, type StorageResult } from "./storage-result.ts";

export interface MemoryProjectStorageOptions {
  /** Cap de bytes por recurso; default é o cap de ZIP compactado do formato. */
  readonly maxBytes?: number;
}

/**
 * Adapter em memória (Map) para testes e sessões voláteis. Isomórfico: sem
 * node builtins. Cópias defensivas na entrada e na saída preservam a integridade
 * dos bytes armazenados; write acima do cap falha sem alterar o valor anterior.
 * Durabilidade real: volátil — não promete persistência entre reinícios.
 */
export function createMemoryProjectStorage(
  options: MemoryProjectStorageOptions = {},
): ProjectStorage {
  const maxBytes = options.maxBytes ?? ARCHIVE_MAX_BYTES;
  const stored = new Map<string, Uint8Array>();
  return {
    read(resourceIdentifier: string): Promise<StorageResult<Uint8Array>> {
      const bytes = stored.get(resourceIdentifier);
      if (bytes === undefined) {
        return Promise.resolve(
          storageFailure(
            "NOT_FOUND",
            resourceIdentifier,
            "recurso não encontrado no storage em memória.",
          ),
        );
      }
      return Promise.resolve({ success: true, value: bytes.slice() });
    },
    write(resourceIdentifier: string, bytes: Uint8Array): Promise<StorageWriteResult> {
      if (bytes.length > maxBytes) {
        return Promise.resolve(
          storageFailure(
            "LIMIT_EXCEEDED",
            resourceIdentifier,
            `bytes excedem o cap de ${maxBytes} do adapter em memória.`,
          ),
        );
      }
      stored.set(resourceIdentifier, bytes.slice());
      return Promise.resolve({ success: true, durability: "volatile" });
    },
  };
}
