import { createHash } from "node:crypto";
import type { Sha256Port } from "./sha256-port.ts";

/** Adapter Node da porta de hash (ADR-005): node:crypto confinado a node-*.ts. */
export function createNodeSha256(): Sha256Port {
  return {
    sha256(bytes: Uint8Array): string {
      return createHash("sha256").update(bytes).digest("hex");
    },
  };
}
