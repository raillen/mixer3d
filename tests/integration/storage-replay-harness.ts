import { createFoundationStorageRegistry } from "../../src/application/commands/command-registry.ts";
import type { CommandDiagnostic } from "../../src/application/commands/command-validation.ts";
import {
  createCommandDispatcher,
  type CommandDispatcher,
  type DirtyReplacementRequest,
} from "../../src/application/transactions/command-dispatcher.ts";
import type { ChangeSet, ChangeSetSubscriber } from "../../src/application/events/change-set.ts";
import { createMemoryProjectStorage } from "../../src/infrastructure/storage/memory-project-storage.ts";
import { createNodeSha256 } from "../../src/infrastructure/storage/node-sha256.ts";
import type { ProjectStorage } from "../../src/infrastructure/storage/project-storage.ts";
import type { Sha256Port } from "../../src/infrastructure/storage/sha256-port.ts";
import { HOST_CLIENTS, makeIdentifierGenerator, replayFixture } from "./dispatcher-harness.ts";

export interface StorageHarnessOptions {
  readonly storage?: ProjectStorage;
  readonly hash?: Sha256Port;
  readonly clients?: Readonly<Record<string, readonly string[]>>;
  readonly identifierQueues?: Readonly<Record<string, readonly string[]>>;
  readonly confirmDirtyReplacement?: (request: DirtyReplacementRequest) => boolean;
  readonly subscribers?: readonly ChangeSetSubscriber[];
}

export interface StorageHarness {
  readonly dispatcher: CommandDispatcher;
  readonly events: ChangeSet[];
  readonly errors: CommandDiagnostic[];
  readonly storage: ProjectStorage;
}

/**
 * Harness da fatia MIX-007 fase 2: dispatcher vivo com a composição de storage (18 handlers,
 * save/open disponíveis) e ports injetados. Default memory adapter + hash Node (fixture
 * host.storage.kind "memory"). clients/queues/confirmações são configuração confiável do
 * harness, jamais do payload. Reusa os helpers puros do dispatcher-harness (resolveFrom,
 * matchesPartial, goldenOf, authoringFingerprint) sem alterá-los.
 */
export function createStorageHarness(options: StorageHarnessOptions = {}): StorageHarness {
  const events: ChangeSet[] = [];
  const errors: CommandDiagnostic[] = [];
  const storage = options.storage ?? createMemoryProjectStorage();
  const hash = options.hash ?? createNodeSha256();
  const clients = new Map(Object.entries(options.clients ?? HOST_CLIENTS));
  const dispatcher = createCommandDispatcher({
    registry: createFoundationStorageRegistry(storage, hash),
    clients,
    createIdentifier: makeIdentifierGenerator(
      options.identifierQueues ?? replayFixture.host.identifierQueues,
    ),
    reportError: (diagnostic) => errors.push(diagnostic),
    subscribers: [(event) => events.push(event), ...(options.subscribers ?? [])],
    // P2-F01: o mesmo hash do registry alimenta o dirty content-based do dispatcher.
    hash,
    ...(options.confirmDirtyReplacement !== undefined
      ? { confirmDirtyReplacement: options.confirmDirtyReplacement }
      : {}),
  });
  return { dispatcher, events, errors, storage };
}
