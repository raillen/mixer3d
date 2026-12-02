import type { ProjectStorage } from "../../infrastructure/storage/project-storage.ts";
import { storageFailure } from "../../infrastructure/storage/storage-result.ts";
import type { TrustedStorageConfig } from "./replay-fixture.ts";

/**
 * Grant do host sobre o port de storage: resourceIdentifier opaco precisa estar no
 * conjunto autorizado (config confiável do fixture, nunca input público). O adapter
 * em memória não conhece grants; esta camada aplica a declaração do host. O adapter
 * Node já impõe seus próprios grants (root + mapa), dispensando esta camada.
 */
export function withAuthorizedResources(
  storage: ProjectStorage,
  authorizedResources: ReadonlySet<string>,
): ProjectStorage {
  function guard(resourceIdentifier: string) {
    if (!authorizedResources.has(resourceIdentifier)) {
      return storageFailure(
        "PERMISSION_DENIED",
        resourceIdentifier,
        "resourceIdentifier sem capability concedida pelo host.",
      );
    }
    return null;
  }
  return {
    read(resourceIdentifier) {
      const denied = guard(resourceIdentifier);
      return denied === null ? storage.read(resourceIdentifier) : Promise.resolve(denied);
    },
    write(resourceIdentifier, bytes) {
      const denied = guard(resourceIdentifier);
      return denied === null ? storage.write(resourceIdentifier, bytes) : Promise.resolve(denied);
    },
  };
}

/**
 * Compõe o storage do host confiável: o factory injetado cria o adapter concreto
 * (memory/Node — construção de adapter Node vive no entry, não na automation);
 * memory ganha a camada de grants declarada; Node já impõe root + grants.
 */
export function composeTrustedStorage(
  config: TrustedStorageConfig,
  createStorage: (config: TrustedStorageConfig) => ProjectStorage,
): ProjectStorage {
  const storage = createStorage(config);
  return config.kind === "memory"
    ? withAuthorizedResources(storage, new Set(config.authorizedResources))
    : storage;
}
