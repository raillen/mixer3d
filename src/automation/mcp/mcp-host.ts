import {
  createFoundationStorageRegistry,
  type CommandRegistry,
} from "../../application/commands/command-registry.ts";
import type { CommandDiagnostic } from "../../application/commands/command-validation.ts";
import {
  createCommandDispatcher,
  type CommandDispatcher,
} from "../../application/transactions/command-dispatcher.ts";
import type { CliHostPorts } from "../cli/run-cli.ts";
import { composeTrustedStorage } from "../cli/granted-storage.ts";
import { createQueueIdentifierGenerator } from "../cli/identifier-queue.ts";

export interface McpDispatcherComposition {
  readonly registry: CommandRegistry;
  readonly dispatcher: CommandDispatcher;
  readonly hostDiagnostics: readonly CommandDiagnostic[];
}

/**
 * Composição do host MCP (mesmos ports do CLI — CliHostPorts como está): registry de
 * storage completo (18 handlers) + dispatcher vivo pela lifetime da conexão. O mapa
 * `clients` é o grant store do host: uma referência mutável do lado do host permite
 * revogação efetiva no próximo dispatch (auth-before-cache do dispatcher, sem lógica
 * nova). clients/queues/storage vêm da config confiável, nunca do payload.
 */
export function composeMcpDispatcher(ports: CliHostPorts): McpDispatcherComposition {
  const registry = createFoundationStorageRegistry(
    composeTrustedStorage(ports.trustedHost.storage, ports.createStorage),
    ports.hash,
  );
  const hostDiagnostics: CommandDiagnostic[] = [];
  const dispatcher = createCommandDispatcher({
    registry,
    clients: ports.trustedHost.clients,
    createIdentifier: createQueueIdentifierGenerator(ports.trustedHost.identifierQueues),
    reportError: (diagnostic) => {
      hostDiagnostics.push(diagnostic);
      // stdout é protocol-only; logs de host vão para stderr.
      console.error(`mcp: host ${diagnostic.code}: ${diagnostic.message}`);
    },
    hash: ports.hash,
  });
  return { registry, dispatcher, hostDiagnostics };
}
