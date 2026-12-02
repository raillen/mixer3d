/**
 * MIX-013 spike — gate puro de Host/Origin/token do bridge loopback.
 * Defesas PRÓPRIAS (pacote MIX-013): a proteção DNS-rebinding embutida do SDK
 * (`enableDnsRebindingProtection`) está marcada deprecated em 1.32.2 (vendor recomenda
 * middleware externo); este gate é a autoridade, validado ANTES do transporte.
 * Funções puras: testáveis sem rede; nenhuma dependência de Node/browser.
 */

export interface BridgeAllowlist {
  readonly hosts: readonly string[];
  readonly origins: readonly string[];
}

/** Allowlist exata de loopback: 127.0.0.1 e localhost na porta real do bind. */
export function createLoopbackAllowlist(port: number): BridgeAllowlist {
  return {
    hosts: [`127.0.0.1:${port}`, `localhost:${port}`],
    origins: [`http://127.0.0.1:${port}`, `http://localhost:${port}`],
  };
}

export interface BridgeGateRejection {
  readonly status: 401 | 403;
  readonly reason: string;
}

/**
 * Host obrigatório e na allowlist (DNS rebinding: conexão loopback com Host de
 * outro domínio é rejeitada). Origin, quando presente, deve estar na allowlist
 * (cross-origin browser); ausente é permitido para clientes não-browser (SDK).
 * Razões são strings fixas: nunca ecoam headers nem tokens.
 */
export function validateBridgeHeaders(
  headers: { readonly host: string | undefined; readonly origin: string | undefined },
  allowlist: BridgeAllowlist,
): BridgeGateRejection | null {
  if (headers.host === undefined || !allowlist.hosts.includes(headers.host)) {
    return { status: 403, reason: "host header outside loopback allowlist" };
  }
  if (headers.origin !== undefined && !allowlist.origins.includes(headers.origin)) {
    return { status: 403, reason: "origin header outside loopback allowlist" };
  }
  return null;
}

/**
 * Token somente via `Authorization: Bearer <64 hex>` (nunca URL/query/log).
 * Formato estrito na fronteira: qualquer desvio → null → 401 sem eco.
 */
export function readBearerToken(authorization: string | undefined): string | null {
  if (authorization === undefined) {
    return null;
  }
  const match = /^Bearer ([0-9a-f]{64})$/.exec(authorization);
  return match?.[1] ?? null;
}
