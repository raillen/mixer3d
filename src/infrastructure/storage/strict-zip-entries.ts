import { Unzip, UnzipInflate, UnzipPassThrough } from "fflate/browser";
import {
  DOCUMENT_ENTRY_NAME,
  DOCUMENT_MAX_BYTES,
  MANIFEST_ENTRY_NAME,
  UNCOMPRESSED_TOTAL_MAX_BYTES,
  ZIP_MAX_ENTRIES,
} from "./mixer3d-format.ts";
import { storageFailure, type StorageFailure, type StorageResult } from "./storage-result.ts";

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

/**
 * Chunk pequeno de entrada comprimida: cada push do Inflate produz no máximo
 * ~chunk × razão de expansão, limitando o overshoot além do cap quando um zip
 * bomb é abortado. O output real é acumulado com caps rígidos; o tamanho
 * declarado no cabeçalho nunca é usado para alocar nem para aceitar.
 */
const DECOMPRESSION_CHUNK_BYTES = 4096;

interface CollectedEntry {
  readonly name: string;
  readonly chunks: Uint8Array[];
  byteLength: number;
  complete: boolean;
}

/**
 * Leitor strict de entradas ZIP: streaming fflate com caps antes E durante a
 * descompressão, nomes exatos do subset v1, sem duplicatas, sem traversal e
 * sem extração para filesystem. Nunca muta o arquivo de entrada.
 */
export function readStrictZipEntries(archive: Uint8Array): StorageResult<readonly ZipEntry[]> {
  const collected: CollectedEntry[] = [];
  const seenNames = new Set<string>();
  let totalBytes = 0;
  // Array (não let nullable): callbacks do fflate mutam o estado de forma síncrona
  // durante push; TS não rastreia atribuições em closures para narrowing de let.
  const failures: StorageFailure[] = [];

  const unzip = new Unzip((file) => {
    if (failures.length > 0) {
      file.terminate();
      return;
    }
    const nameFailure = checkEntryName(file.name, seenNames, collected.length);
    if (nameFailure !== null) {
      failures.push(nameFailure);
      file.terminate();
      return;
    }
    seenNames.add(file.name);
    const entry: CollectedEntry = { name: file.name, chunks: [], byteLength: 0, complete: false };
    collected.push(entry);
    file.ondata = (error, data, final) => {
      if (failures.length > 0) {
        return;
      }
      if (error !== null) {
        failures.push(
          storageFailure("INVALID_ARCHIVE", entry.name, `falha de descompressão: ${error.message}`),
        );
        return;
      }
      if (data.length > 0) {
        entry.byteLength += data.length;
        totalBytes += data.length;
        const limitFailure = checkByteLimits(entry.name, entry.byteLength, totalBytes);
        if (limitFailure !== null) {
          failures.push(limitFailure);
          file.terminate();
          return;
        }
        entry.chunks.push(data);
      }
      if (final) {
        entry.complete = true;
      }
    };
    file.start();
  });
  unzip.register(UnzipPassThrough);
  unzip.register(UnzipInflate);

  try {
    for (let offset = 0; offset < archive.length; offset += DECOMPRESSION_CHUNK_BYTES) {
      const end = Math.min(offset + DECOMPRESSION_CHUNK_BYTES, archive.length);
      unzip.push(archive.subarray(offset, end), end === archive.length);
      if (failures.length > 0) {
        break;
      }
    }
  } catch (error) {
    failures.push(
      storageFailure(
        "INVALID_ARCHIVE",
        "",
        `ZIP inválido ou truncado: ${error instanceof Error ? error.message : "erro desconhecido"}`,
      ),
    );
  }
  const firstFailure = failures[0];
  if (firstFailure !== undefined) {
    return firstFailure;
  }
  const incomplete = collected.find((entry) => !entry.complete);
  if (incomplete !== undefined) {
    return storageFailure(
      "INVALID_ARCHIVE",
      incomplete.name,
      "entrada truncada: stream de descompressão não terminou.",
    );
  }
  return { success: true, value: collected.map(concatenateEntry) };
}

function concatenateEntry(entry: CollectedEntry): ZipEntry {
  const bytes = new Uint8Array(entry.byteLength);
  let offset = 0;
  for (const chunk of entry.chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { name: entry.name, bytes };
}

/** Nomes exatos do subset v1; qualquer desvio (traversal, NUL, duplicata, extra) rejeita. */
function checkEntryName(
  name: string,
  seenNames: ReadonlySet<string>,
  count: number,
): StorageFailure | null {
  if (count >= ZIP_MAX_ENTRIES) {
    return storageFailure(
      "LIMIT_EXCEEDED",
      name,
      `ZIP excede o cap de ${ZIP_MAX_ENTRIES} entradas.`,
    );
  }
  if (name.includes("\0")) {
    return storageFailure("UNSAFE_ENTRY", name, "nome de entrada contém NUL.");
  }
  if (name.includes("\\")) {
    return storageFailure(
      "UNSAFE_ENTRY",
      name,
      "nome de entrada contém separador inconsistente (backslash).",
    );
  }
  if (name.startsWith("/")) {
    return storageFailure("UNSAFE_ENTRY", name, "nome de entrada é caminho absoluto.");
  }
  if (name.split("/").includes("..")) {
    return storageFailure("UNSAFE_ENTRY", name, "nome de entrada contém traversal (..).");
  }
  if (seenNames.has(name)) {
    return storageFailure("UNSAFE_ENTRY", name, "nome de entrada duplicado.");
  }
  if (name !== MANIFEST_ENTRY_NAME && name !== DOCUMENT_ENTRY_NAME) {
    return storageFailure(
      "UNSAFE_ENTRY",
      name,
      `entrada fora do subset estrito v1: apenas ${MANIFEST_ENTRY_NAME} e ${DOCUMENT_ENTRY_NAME} são aceitos.`,
    );
  }
  return null;
}

function checkByteLimits(
  name: string,
  entryBytes: number,
  totalBytes: number,
): StorageFailure | null {
  if (name === DOCUMENT_ENTRY_NAME && entryBytes > DOCUMENT_MAX_BYTES) {
    return storageFailure(
      "LIMIT_EXCEEDED",
      name,
      `document.json descomprimido excede ${DOCUMENT_MAX_BYTES} bytes.`,
    );
  }
  if (totalBytes > UNCOMPRESSED_TOTAL_MAX_BYTES) {
    return storageFailure(
      "LIMIT_EXCEEDED",
      name,
      `total descomprimido excede ${UNCOMPRESSED_TOTAL_MAX_BYTES} bytes.`,
    );
  }
  return null;
}
