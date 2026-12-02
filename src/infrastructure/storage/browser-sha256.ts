import { sha256 } from "js-sha256/build/sha256.min.mjs";
import type { Sha256Port } from "./sha256-port.ts";

/**
 * Adapter browser da porta de hash (MIX-010, decisão D-M10-1 do orquestrador):
 * js-sha256 (MIT, zero transitivos) satisfaz o contrato SÍNCRONO de Sha256Port.
 * WebCrypto é async-only — incompatível com o codec e com o contentDirty síncrono
 * do dispatcher; a porta compartilhada NÃO foi alterada. node:crypto segue
 * confinado a node-sha256.ts. O subpath ESM puro garante a mesma implementação
 * em Node e no browser (ver browser-sha256-subpath.d.ts).
 */
export function createBrowserSha256(): Sha256Port {
  return {
    sha256(bytes: Uint8Array): string {
      return sha256(bytes);
    },
  };
}
