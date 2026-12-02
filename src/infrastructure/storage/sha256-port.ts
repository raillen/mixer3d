/**
 * Porta de hash SHA-256 injetada (ADR-005): o codec isomórfico nunca importa
 * node:crypto nem WebCrypto diretamente. O adapter Node fornece node:crypto;
 * o adapter browser futuro (MIX-010) fornecerá WebCrypto; testes usam Node.
 * O hash é calculado sobre os bytes reais de document.json, não sobre o objeto.
 */
export interface Sha256Port {
  /** Digest SHA-256 em hexadecimal lowercase (64 caracteres). */
  sha256(bytes: Uint8Array): string;
}
