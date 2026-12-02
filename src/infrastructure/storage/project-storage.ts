import type { StorageFailure, StorageResult } from "./storage-result.ts";

/**
 * Port de persistência por resourceIdentifier OPACO: capability concedida pelo
 * host fora do payload, nunca um caminho cru vindo de input não confiável.
 * Sucesso de write = gravação confirmada pelo adapter (Node: rename atômico
 * same-filesystem; memory: volátil). O adapter browser futuro (MIX-010) pode reportar
 * `downloadInitiated`: download iniciado SEM confirmação de gravação — a camada de comando
 * não registra checkpoint nem limpa dirty nesse caso (downloadInitiated ≠ confirmed).
 * Memory/Node nunca reportam downloadInitiated.
 */
export interface ProjectStorage {
  read(resourceIdentifier: string): Promise<StorageResult<Uint8Array>>;
  write(resourceIdentifier: string, bytes: Uint8Array): Promise<StorageWriteResult>;
}

export interface StorageWriteSuccess {
  readonly success: true;
  /**
   * "persistent": fsync + rename no Node; "volatile": Map em memória (ambos confirmam a
   * gravação). "downloadInitiated": reservado ao adapter browser (MIX-010) — não confirma
   * persistência; o comando trata como exportado sem checkpoint/dirty clear.
   */
  readonly durability: "persistent" | "volatile" | "downloadInitiated";
}

export type StorageWriteResult = StorageWriteSuccess | StorageFailure;
