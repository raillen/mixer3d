import { isRecord } from "../../engine/mathematics/value-guards.ts";

/**
 * Config confiável do host (fixtures README): capabilities por cliente, filas de ID
 * por categoria e storage autorizado. Jamais input público de MCP; no CLI de replay
 * o fixture chega por stdin como dado de teste concedido e é validado na fronteira.
 */
export type TrustedStorageConfig =
  | { readonly kind: "memory"; readonly authorizedResources: readonly string[] }
  | {
      readonly kind: "node";
      readonly rootDirectory: string;
      readonly grants: Readonly<Record<string, string>>;
    };

export interface TrustedHostConfig {
  readonly clients: ReadonlyMap<string, readonly string[]>;
  readonly identifierQueues: Readonly<Record<string, readonly string[]>>;
  readonly storage: TrustedStorageConfig;
}

export type ReplayExpectationStatus = "ok" | "applied" | "noChange" | "rejected" | "cancelled";

export interface ReplayExpectation {
  readonly status: ReplayExpectationStatus;
  readonly revision?: number;
  readonly code?: string;
  readonly outputContains?: unknown;
  readonly history?: { readonly undoCount: number; readonly redoCount: number };
  readonly documentGolden?: string;
  readonly unchangedSincePrevious?: boolean;
  readonly newDocumentSession?: boolean;
}

export interface ReplayStep {
  readonly stepIdentifier: string;
  readonly request: unknown;
  readonly client?: string;
  readonly expect: ReplayExpectation;
}

export interface TrustedReplayFixture {
  readonly identifier: string;
  readonly host: TrustedHostConfig;
  readonly steps: readonly ReplayStep[];
}

const EXPECTATION_KEYS: ReadonlySet<string> = new Set([
  "status",
  "revision",
  "code",
  "outputContains",
  "history",
  "documentGolden",
  "unchangedSincePrevious",
  "newDocumentSession",
]);

const EXPECTATION_STATUSES: readonly string[] = [
  "ok",
  "applied",
  "noChange",
  "rejected",
  "cancelled",
];

/** Lê e valida o host confiável; shape inválido é erro explícito, nunca fallback. */
export function readTrustedHostConfig(host: unknown): TrustedHostConfig {
  if (!isRecord(host)) {
    throw new Error("fixture.host deve ser um objeto.");
  }
  return {
    clients: readClients(host.clients),
    identifierQueues: readStringArrayRecord(host.identifierQueues, "host.identifierQueues"),
    storage: readTrustedStorageConfig(host.storage),
  };
}

export function readTrustedStorageConfig(storage: unknown): TrustedStorageConfig {
  if (!isRecord(storage)) {
    throw new Error("host.storage deve ser um objeto.");
  }
  if (storage.kind === "memory") {
    return {
      kind: "memory",
      authorizedResources: readStringArray(
        storage.authorizedResources,
        "storage.authorizedResources",
      ),
    };
  }
  if (storage.kind === "node") {
    const rootDirectory = storage.rootDirectory;
    if (typeof rootDirectory !== "string" || rootDirectory.length === 0) {
      throw new Error("storage.rootDirectory deve ser string não vazia.");
    }
    return {
      kind: "node",
      rootDirectory,
      grants: readStringRecord(storage.grants, "storage.grants"),
    };
  }
  throw new Error('host.storage.kind deve ser "memory" ou "node".');
}

/** Valida o fixture completo (unknown → tipado); goldens conferidos na leitura. */
export function readReplayFixture(
  fixture: unknown,
  goldens: Readonly<Record<string, string>>,
): TrustedReplayFixture {
  if (!isRecord(fixture)) {
    throw new Error("fixture deve ser um objeto JSON.");
  }
  if (fixture.fixtureVersion !== 1) {
    throw new Error("fixture.fixtureVersion deve ser 1.");
  }
  const identifier = fixture.identifier;
  if (typeof identifier !== "string" || identifier.length === 0) {
    throw new Error("fixture.identifier deve ser string não vazia.");
  }
  if (!Array.isArray(fixture.steps) || fixture.steps.length === 0) {
    throw new Error("fixture.steps deve ser array não vazio.");
  }
  const seen = new Set<string>();
  const steps = fixture.steps.map((entry: unknown) => readStep(entry, seen, goldens));
  return { identifier, host: readTrustedHostConfig(fixture.host), steps };
}

function readStep(
  entry: unknown,
  seen: Set<string>,
  goldens: Readonly<Record<string, string>>,
): ReplayStep {
  if (!isRecord(entry)) {
    throw new Error("step deve ser um objeto.");
  }
  const stepIdentifier = entry.stepIdentifier;
  if (typeof stepIdentifier !== "string" || stepIdentifier.length === 0) {
    throw new Error("step.stepIdentifier deve ser string não vazia.");
  }
  if (seen.has(stepIdentifier)) {
    throw new Error(`stepIdentifier duplicado: "${stepIdentifier}".`);
  }
  seen.add(stepIdentifier);
  if (!isRecord(entry.request)) {
    throw new Error(`step "${stepIdentifier}": request deve ser um objeto.`);
  }
  const client = entry.client;
  if (client !== undefined && (typeof client !== "string" || client.length === 0)) {
    throw new Error(`step "${stepIdentifier}": client deve ser string não vazia.`);
  }
  return {
    stepIdentifier,
    request: entry.request,
    ...(client !== undefined ? { client } : {}),
    expect: readExpectation(entry.expect, stepIdentifier, goldens),
  };
}

function readExpectation(
  expect: unknown,
  stepIdentifier: string,
  goldens: Readonly<Record<string, string>>,
): ReplayExpectation {
  if (!isRecord(expect)) {
    throw new Error(`step "${stepIdentifier}": expect deve ser um objeto.`);
  }
  for (const key of Object.keys(expect)) {
    if (!EXPECTATION_KEYS.has(key)) {
      throw new Error(`step "${stepIdentifier}": expect desconhecido "${key}".`);
    }
  }
  const status = expect.status;
  if (typeof status !== "string" || !EXPECTATION_STATUSES.includes(status)) {
    throw new Error(`step "${stepIdentifier}": expect.status inválido.`);
  }
  const revision = expect.revision;
  if (revision !== undefined && !isCount(revision)) {
    throw new Error(`step "${stepIdentifier}": expect.revision deve ser inteiro seguro >= 0.`);
  }
  const code = expect.code;
  if (code !== undefined && (typeof code !== "string" || code.length === 0)) {
    throw new Error(`step "${stepIdentifier}": expect.code deve ser string não vazia.`);
  }
  const history = readHistoryExpectation(expect.history, stepIdentifier);
  const documentGolden = expect.documentGolden;
  if (documentGolden !== undefined) {
    if (typeof documentGolden !== "string" || goldens[documentGolden] === undefined) {
      const label = typeof documentGolden === "string" ? documentGolden : "(não-string)";
      throw new Error(`step "${stepIdentifier}": documentGolden "${label}" ausente nos goldens.`);
    }
  }
  const unchanged = expect.unchangedSincePrevious;
  if (unchanged !== undefined && typeof unchanged !== "boolean") {
    throw new Error(`step "${stepIdentifier}": unchangedSincePrevious deve ser boolean.`);
  }
  const newSession = expect.newDocumentSession;
  if (newSession !== undefined && typeof newSession !== "boolean") {
    throw new Error(`step "${stepIdentifier}": newDocumentSession deve ser boolean.`);
  }
  return {
    status: status as ReplayExpectationStatus,
    ...(revision !== undefined ? { revision } : {}),
    ...(code !== undefined ? { code } : {}),
    ...(expect.outputContains !== undefined ? { outputContains: expect.outputContains } : {}),
    ...(history !== undefined ? { history } : {}),
    ...(documentGolden !== undefined ? { documentGolden } : {}),
    ...(unchanged !== undefined ? { unchangedSincePrevious: unchanged } : {}),
    ...(newSession !== undefined ? { newDocumentSession: newSession } : {}),
  };
}

function readHistoryExpectation(
  history: unknown,
  stepIdentifier: string,
): { readonly undoCount: number; readonly redoCount: number } | undefined {
  if (history === undefined) {
    return undefined;
  }
  if (!isRecord(history) || !isCount(history.undoCount) || !isCount(history.redoCount)) {
    throw new Error(
      `step "${stepIdentifier}": expect.history exige undoCount/redoCount inteiros >= 0.`,
    );
  }
  return { undoCount: history.undoCount, redoCount: history.redoCount };
}

function readClients(clients: unknown): ReadonlyMap<string, readonly string[]> {
  if (!isRecord(clients)) {
    throw new Error("host.clients deve ser um objeto.");
  }
  const entries = Object.entries(clients).map(([identifier, client]) => {
    if (!isRecord(client)) {
      throw new Error(`client "${identifier}" deve ser um objeto.`);
    }
    return [
      identifier,
      readStringArray(client.capabilities, `client "${identifier}".capabilities`),
    ] as const;
  });
  return new Map(entries);
}

function readStringArray(value: unknown, label: string): readonly string[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} deve ser array de strings.`);
  }
  const elements: readonly unknown[] = value;
  return elements.map((element) => {
    if (typeof element !== "string" || element.length === 0) {
      throw new Error(`${label} deve conter strings não vazias.`);
    }
    return element;
  });
}

function readStringArrayRecord(
  value: unknown,
  label: string,
): Readonly<Record<string, readonly string[]>> {
  if (!isRecord(value)) {
    throw new Error(`${label} deve ser um objeto.`);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, element]) => [
      key,
      readStringArray(element, `${label}.${key}`),
    ]),
  );
}

function readStringRecord(value: unknown, label: string): Readonly<Record<string, string>> {
  if (!isRecord(value)) {
    throw new Error(`${label} deve ser um objeto.`);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, element]) => {
      if (typeof element !== "string" || element.length === 0) {
        throw new Error(`${label}.${key} deve ser string não vazia.`);
      }
      return [key, element];
    }),
  );
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
