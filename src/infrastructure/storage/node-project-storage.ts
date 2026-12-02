import { randomUUID } from "node:crypto";
import { constants as fsConstants, promises as fs } from "node:fs";
import path from "node:path";
import { ARCHIVE_MAX_BYTES } from "./mixer3d-format.ts";
import type { ProjectStorage, StorageWriteResult } from "./project-storage.ts";
import { storageFailure, type StorageFailure, type StorageResult } from "./storage-result.ts";

export interface NodeProjectStorageOptions {
  /** Root autorizado pelo host; todo grant precisa resolver dentro dele. */
  readonly rootDirectory: string;
  /** Capabilities concedidas pelo host: resourceIdentifier opaco → caminho do arquivo. */
  readonly grants: ReadonlyMap<string, string>;
  /** Cap de bytes por recurso; default é o cap de ZIP compactado do formato. */
  readonly maxBytes?: number;
}

/**
 * Adapter Node de persistência. Limites reais declarados:
 * - write: arquivo temporário no MESMO diretório (same-filesystem) com
 *   O_CREAT|O_EXCL 0600, fsync do arquivo e rename sobre o alvo. O rename é
 *   atômico em POSIX no mesmo filesystem; em filesystems sem rename atômico a
 *   substituição é best-effort — não há promessa universal de atomicidade.
 *   Não há fsync do diretório: a entrada de diretório não tem durabilidade
 *   garantida contra queda de energia após o rename.
 * - Qualquer falha antes do rename preserva o arquivo anterior; o temporário é
 *   removido best-effort. read: O_NOFOLLOW rejeita symlink no alvo, fstat no
 *   mesmo fd limita bytes antes de ler, e realpath do diretório pai no momento
 *   do IO bloqueia escape por symlink para fora do root.
 * - node:fs/path/crypto confinados a este adapter (D-M7-2); o codec é isomórfico.
 */
export function createNodeProjectStorage(options: NodeProjectStorageOptions): ProjectStorage {
  const maxBytes = options.maxBytes ?? ARCHIVE_MAX_BYTES;
  return {
    read(resourceIdentifier: string): Promise<StorageResult<Uint8Array>> {
      return readGranted(options, maxBytes, resourceIdentifier);
    },
    write(resourceIdentifier: string, bytes: Uint8Array): Promise<StorageWriteResult> {
      return writeGranted(options, maxBytes, resourceIdentifier, bytes);
    },
  };
}

async function readGranted(
  options: NodeProjectStorageOptions,
  maxBytes: number,
  resourceIdentifier: string,
): Promise<StorageResult<Uint8Array>> {
  const grant = resolveGrant(options, resourceIdentifier);
  if (!grant.success) {
    return grant;
  }
  const escape = await verifyParentWithinRoot(options.rootDirectory, grant.value);
  if (escape !== null) {
    return escape;
  }
  try {
    const handle = await fs.open(grant.value, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
    try {
      const status = await handle.stat();
      if (!status.isFile()) {
        return storageFailure(
          "IO_ERROR",
          resourceIdentifier,
          "alvo do grant não é arquivo regular.",
        );
      }
      if (status.size > maxBytes) {
        return storageFailure(
          "LIMIT_EXCEEDED",
          resourceIdentifier,
          `arquivo excede o cap de ${maxBytes} bytes.`,
        );
      }
      const bytes = await handle.readFile();
      if (bytes.length > maxBytes) {
        return storageFailure(
          "LIMIT_EXCEEDED",
          resourceIdentifier,
          `arquivo cresceu além do cap de ${maxBytes} bytes durante a leitura.`,
        );
      }
      return { success: true, value: new Uint8Array(bytes) };
    } finally {
      await handle.close();
    }
  } catch (error) {
    return ioFailure("read", error);
  }
}

async function writeGranted(
  options: NodeProjectStorageOptions,
  maxBytes: number,
  resourceIdentifier: string,
  bytes: Uint8Array,
): Promise<StorageWriteResult> {
  if (bytes.length > maxBytes) {
    return storageFailure(
      "LIMIT_EXCEEDED",
      resourceIdentifier,
      `bytes excedem o cap de ${maxBytes} do adapter Node.`,
    );
  }
  const grant = resolveGrant(options, resourceIdentifier);
  if (!grant.success) {
    return grant;
  }
  const escape = await verifyParentWithinRoot(options.rootDirectory, grant.value);
  if (escape !== null) {
    return escape;
  }
  const target = grant.value;
  let temporaryPath: string | null = null;
  try {
    const symlinkFailure = await rejectSymlinkTarget(target, resourceIdentifier);
    if (symlinkFailure !== null) {
      return symlinkFailure;
    }
    temporaryPath = `${target}.tmp-${randomUUID()}`;
    const handle = await fs.open(
      temporaryPath,
      fsConstants.O_WRONLY | fsConstants.O_CREAT | fsConstants.O_EXCL,
      0o600,
    );
    try {
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(temporaryPath, target);
    temporaryPath = null;
    return { success: true, durability: "persistent" };
  } catch (error) {
    return ioFailure("write", error);
  } finally {
    if (temporaryPath !== null) {
      try {
        await fs.unlink(temporaryPath);
      } catch {
        // Limpeza best-effort: não mascarar o erro original que preservou o arquivo anterior.
      }
    }
  }
}

/** Grant é capability do host; o payload nunca fornece caminho. Contenção lexical + NUL. */
function resolveGrant(
  options: NodeProjectStorageOptions,
  resourceIdentifier: string,
): StorageResult<string> {
  const granted = options.grants.get(resourceIdentifier);
  if (granted === undefined) {
    return storageFailure(
      "PERMISSION_DENIED",
      resourceIdentifier,
      "resourceIdentifier sem capability concedida pelo host.",
    );
  }
  if (granted.includes("\0")) {
    return storageFailure("PERMISSION_DENIED", resourceIdentifier, "grant contém NUL.");
  }
  const resolved = path.resolve(options.rootDirectory, granted);
  const relative = path.relative(options.rootDirectory, resolved);
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) {
    return storageFailure(
      "PERMISSION_DENIED",
      resourceIdentifier,
      "grant resolve fora do root autorizado.",
    );
  }
  return { success: true, value: resolved };
}

/** Checks no momento do IO: realpath do pai precisa estar dentro do realpath do root. */
async function verifyParentWithinRoot(
  rootDirectory: string,
  target: string,
): Promise<StorageFailure | null> {
  try {
    const rootReal = await fs.realpath(rootDirectory);
    const parentReal = await fs.realpath(path.dirname(target));
    const relative = path.relative(rootReal, parentReal);
    if (relative.startsWith("..") || path.isAbsolute(relative)) {
      return storageFailure(
        "PERMISSION_DENIED",
        "",
        "diretório do alvo escapa do root autorizado via symlink.",
      );
    }
    return null;
  } catch (error) {
    return ioFailure("realpath", error);
  }
}

async function rejectSymlinkTarget(
  target: string,
  resourceIdentifier: string,
): Promise<StorageFailure | null> {
  try {
    const status = await fs.lstat(target);
    if (status.isSymbolicLink()) {
      return storageFailure(
        "PERMISSION_DENIED",
        resourceIdentifier,
        "alvo do grant é symlink; substituição recusada.",
      );
    }
    return null;
  } catch (error) {
    if (isErrno(error, "ENOENT")) {
      return null;
    }
    return ioFailure("lstat", error);
  }
}

/** Erros sem paths sensíveis: apenas operação e errno. */
function ioFailure(operation: string, error: unknown): StorageFailure {
  const code =
    error instanceof Error && "code" in error && typeof error.code === "string"
      ? error.code
      : "unknown";
  return storageFailure("IO_ERROR", "", `falha de IO (${operation}): ${code}`);
}

function isErrno(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}
