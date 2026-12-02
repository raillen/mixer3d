import type { CommandDiagnostic } from "../commands/command-validation.ts";

/**
 * ChangeSet pós-commit imutável e ordenado (dispatcher-and-transactions §ChangeSet).
 * Não é barramento genérico: um único tipo de evento autoral/session, emitido somente
 * após commit. v0.1 emite apenas categorias utilizadas; sem eventos vazios para recursos
 * futuros. Save events chegam com storage (MIX-007), não aqui.
 */
export type ChangeCategory =
  | "objectAdded"
  | "transformChanged"
  | "geometryChanged"
  | "materialChanged"
  | "selectionChanged"
  | "resourceChanged"
  | "documentOpened"
  | "documentClosed"
  | "saved"
  | "historyChanged";

export interface ChangeSet {
  readonly eventIdentifier: string;
  readonly requestIdentifier: string | null;
  readonly documentIdentifier: string;
  readonly previousRevision: number;
  readonly documentRevision: number;
  readonly changedObjectIdentifiers: readonly string[];
  readonly changedGeometryIdentifiers: readonly string[];
  readonly categories: readonly ChangeCategory[];
  readonly diagnostics: readonly CommandDiagnostic[];
}

export type ChangeSetSubscriber = (changeSet: ChangeSet) => void;

export interface ChangeSetEmitter {
  readonly emit: (changeSet: ChangeSet) => void;
}

/**
 * Emissão ordenada por registro. Exceção de subscriber NUNCA desfaz o commit nem
 * interrompe os demais: loga diagnóstico (host) e segue. O host pode resync via query.
 */
export function createChangeSetEmitter(
  subscribers: readonly ChangeSetSubscriber[],
  reportError: (diagnostic: CommandDiagnostic) => void,
): ChangeSetEmitter {
  return {
    emit(changeSet) {
      const frozen = freezeChangeSet(changeSet);
      for (const subscriber of subscribers) {
        try {
          subscriber(frozen);
        } catch (error) {
          reportError({
            code: "INTERNAL_ERROR",
            severity: "error",
            message: `subscriber de ChangeSet falhou: ${error instanceof Error ? error.message : "erro desconhecido"}.`,
            relatedIdentifiers: [frozen.eventIdentifier],
          });
        }
      }
    },
  };
}

export function freezeChangeSet(changeSet: ChangeSet): ChangeSet {
  return Object.freeze({
    ...changeSet,
    changedObjectIdentifiers: Object.freeze([...changeSet.changedObjectIdentifiers]),
    changedGeometryIdentifiers: Object.freeze([...changeSet.changedGeometryIdentifiers]),
    categories: Object.freeze([...changeSet.categories]),
    diagnostics: Object.freeze([...changeSet.diagnostics]),
  });
}
