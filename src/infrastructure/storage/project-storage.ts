import type { StorageFailure, StorageResult } from "./storage-result.ts";

/**
 * Port de persistência por resourceIdentifier OPACO: capability concedida pelo
 * host fora do payload, nunca um caminho cru vindo de input não confiável.
 * Sucesso de write = gravação confirmada pelo adapter (Node: rename atômico
 * same-filesystem; memory: volátil). Não há semântica de download aqui;
 * downloadInitiated ≠ confirmed pertence ao adapter browser (MIX-010).
 */
export interface ProjectStorage {
  read(resourceIdentifier: string): Promise<StorageResult<Uint8Array>>;
  write(resourceIdentifier: string, bytes: Uint8Array): Promise<StorageWriteResult>;
}

export interface StorageWriteSuccess {
  readonly success: true;
  /** "persistent": fsync + rename no Node; "volatile": Map em memória. */
  readonly durability: "persistent" | "volatile";
}

export type StorageWriteResult = StorageWriteSuccess | StorageFailure;
