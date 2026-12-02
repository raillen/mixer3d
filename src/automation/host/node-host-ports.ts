// Import attributes `with { type: "json" }`: exigência do Node ESM nativo (MIX-004
// diferido, resolvido em MIX-008). Vite 8/vitest/tsc aceitam a sintaxe; o bundle
// browser nunca importa este módulo (guarda mixer3d-reject-server-only-modules).
import replayFixture from "../../../docs/10-contracts/fixtures/foundation-replay.json" with { type: "json" };
import documentFixture from "../../../docs/10-contracts/fixtures/document-v1.json" with { type: "json" };
import type { CliHostPorts } from "../cli/run-cli.ts";
import type { TrustedStorageConfig } from "../cli/replay-fixture.ts";
import type { ProjectStorage } from "../../infrastructure/storage/project-storage.ts";

/**
 * Composição explícita do host Node: adapters concretos + config confiável do fixture.
 * Compartilhada pelos entries CLI (node.ts) e MCP (mcp.ts) — MIX-009 extraiu de node.ts
 * sem alterar comportamento; os imports dinâmicos mantêm a ordem hook→contratos do entry.
 */
export async function composeCliPorts(): Promise<CliHostPorts> {
  const { readTrustedHostConfig } = await import("../cli/replay-fixture.ts");
  const { createMemoryProjectStorage } =
    await import("../../infrastructure/storage/memory-project-storage.ts");
  const { createNodeProjectStorage } =
    await import("../../infrastructure/storage/node-project-storage.ts");
  const { createNodeSha256 } = await import("../../infrastructure/storage/node-sha256.ts");
  const createStorage = (config: TrustedStorageConfig): ProjectStorage =>
    config.kind === "memory"
      ? createMemoryProjectStorage()
      : createNodeProjectStorage({
          rootDirectory: config.rootDirectory,
          grants: new Map(Object.entries(config.grants)),
        });
  return {
    hash: createNodeSha256(),
    createStorage,
    trustedHost: readTrustedHostConfig(replayFixture.host),
    goldens: Object.fromEntries(
      documentFixture.validCases.map((testCase) => [testCase.identifier, testCase.canonicalJson]),
    ),
  };
}
