import { ARCHIVE_MAX_BYTES } from "./mixer3d-format.ts";
import type { ProjectStorage, StorageWriteResult } from "./project-storage.ts";
import { storageFailure, type StorageFailure, type StorageResult } from "./storage-result.ts";

/**
 * Adapter browser de persistência (MIX-010). Isomórfico: tipos estruturais
 * mínimos no lugar de tipos DOM (o módulo é type-checado em Node e browser);
 * a cola DOM concreta (pickers File System Access, input file, download) é
 * injetada pelo composition root (entries/browser.ts).
 *
 * resourceIdentifier é capability OPACA concedida pelo host via picker — nunca
 * caminho cru do payload. Gravação direta (File System Access) confirma e
 * reporta "persistent"; o fallback download reporta "downloadInitiated" e NÃO
 * confirma persistência (o dispatcher não registra checkpoint nem limpa dirty).
 * Limites reais: sem fsync garantido no browser; a confirmação é o close() do
 * writable stream gerenciado pelo navegador.
 */
export interface BrowserFileBlob {
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface BrowserWritableStream {
  write(bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  close(): Promise<void>;
}

export interface BrowserFileHandle {
  readonly name: string;
  getFile(): Promise<BrowserFileBlob>;
  createWritable(): Promise<BrowserWritableStream>;
}

export interface BrowserStoragePlatform {
  /** true quando o host suporta gravação direta (File System Access API). */
  readonly supportsDirectWrite: boolean;
  /** null = usuário cancelou o picker; outros erros propagam para o host. */
  pickSaveFile(suggestedName: string): Promise<BrowserFileHandle | null>;
  pickOpenFile(): Promise<BrowserFileHandle | null>;
  downloadBytes(fileName: string, bytes: Uint8Array<ArrayBuffer>): void;
}

export interface BrowserProjectStorage extends ProjectStorage {
  readonly supportsDirectWrite: boolean;
  /** Prepara o alvo de save (picker ou grant de download); null = cancelado. */
  prepareSaveTarget(suggestedName: string): Promise<string | null>;
  /** Prepara o alvo de open (picker); null = cancelado. */
  prepareOpenTarget(): Promise<string | null>;
}

type Grant =
  | { readonly kind: "file"; readonly handle: BrowserFileHandle }
  | { readonly kind: "download"; readonly fileName: string };

export function createBrowserProjectStorage(
  platform: BrowserStoragePlatform,
): BrowserProjectStorage {
  const grants = new Map<string, Grant>();
  return {
    supportsDirectWrite: platform.supportsDirectWrite,
    async prepareSaveTarget(suggestedName: string): Promise<string | null> {
      if (platform.supportsDirectWrite) {
        const handle = await platform.pickSaveFile(suggestedName);
        if (handle === null) {
          return null;
        }
        return registerGrant(grants, { kind: "file", handle });
      }
      // Fallback explícito: download não confirma gravação (downloadInitiated).
      return registerGrant(grants, {
        kind: "download",
        fileName: sanitizeFileName(suggestedName),
      });
    },
    async prepareOpenTarget(): Promise<string | null> {
      const handle = await platform.pickOpenFile();
      if (handle === null) {
        return null;
      }
      return registerGrant(grants, { kind: "file", handle });
    },
    async read(resourceIdentifier: string): Promise<StorageResult<Uint8Array>> {
      const grant = grants.get(resourceIdentifier);
      if (grant === undefined) {
        return storageFailure(
          "PERMISSION_DENIED",
          resourceIdentifier,
          "resourceIdentifier sem capability concedida pelo host.",
        );
      }
      if (grant.kind !== "file") {
        return storageFailure(
          "PERMISSION_DENIED",
          resourceIdentifier,
          "grant de download não concede leitura.",
        );
      }
      try {
        const blob = await grant.handle.getFile();
        if (blob.size > ARCHIVE_MAX_BYTES) {
          return storageFailure(
            "LIMIT_EXCEEDED",
            resourceIdentifier,
            `arquivo excede o cap de ${ARCHIVE_MAX_BYTES} bytes.`,
          );
        }
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (bytes.length > ARCHIVE_MAX_BYTES) {
          return storageFailure(
            "LIMIT_EXCEEDED",
            resourceIdentifier,
            `arquivo cresceu além do cap de ${ARCHIVE_MAX_BYTES} bytes durante a leitura.`,
          );
        }
        return { success: true, value: bytes };
      } catch (error) {
        return ioFailure("read", error);
      }
    },
    async write(resourceIdentifier: string, bytes: Uint8Array): Promise<StorageWriteResult> {
      if (bytes.length > ARCHIVE_MAX_BYTES) {
        return storageFailure(
          "LIMIT_EXCEEDED",
          resourceIdentifier,
          `bytes excedem o cap de ${ARCHIVE_MAX_BYTES} do adapter browser.`,
        );
      }
      const grant = grants.get(resourceIdentifier);
      if (grant === undefined) {
        return storageFailure(
          "PERMISSION_DENIED",
          resourceIdentifier,
          "resourceIdentifier sem capability concedida pelo host.",
        );
      }
      // Cópia ArrayBuffer-backed: APIs DOM (Blob/writable) rejeitam SharedArrayBuffer-backed.
      const payload = bytes.slice();
      if (grant.kind === "download") {
        platform.downloadBytes(grant.fileName, payload);
        return { success: true, durability: "downloadInitiated" };
      }
      try {
        const writable = await grant.handle.createWritable();
        await writable.write(payload);
        await writable.close();
        return { success: true, durability: "persistent" };
      } catch (error) {
        return ioFailure("write", error);
      }
    },
  };
}

function registerGrant(grants: Map<string, Grant>, grant: Grant): string {
  const resourceIdentifier = crypto.randomUUID();
  grants.set(resourceIdentifier, grant);
  return resourceIdentifier;
}

/** Nome de arquivo seguro para download: sem separadores/controles, sufixo .mixer3d. */
export function sanitizeFileName(name: string): string {
  const forbidden = '/\\:*?"<>|';
  const cleaned = Array.from(name)
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code > 0x1f && code !== 0x7f && !forbidden.includes(character);
    })
    .join("")
    .trim()
    .replace(/^\.+/, "");
  const base = cleaned.length === 0 ? "projeto" : cleaned;
  const suffix = ".mixer3d";
  // F01: reserva o sufixo nos DOIS casos — stem truncado para o nome FINAL caber em 128.
  const stem = base.endsWith(suffix) ? base.slice(0, -suffix.length) : base;
  return `${stem.slice(0, 128 - suffix.length)}${suffix}`;
}

/** Erros sem paths sensíveis: operação + nome do erro; NotAllowed/Security → PERMISSION_DENIED. */
function ioFailure(operation: string, error: unknown): StorageFailure {
  const name = error instanceof Error ? error.name : "unknown";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return storageFailure("PERMISSION_DENIED", "", `acesso negado pelo navegador (${operation}).`);
  }
  return storageFailure("IO_ERROR", "", `falha de IO (${operation}): ${name}`);
}
