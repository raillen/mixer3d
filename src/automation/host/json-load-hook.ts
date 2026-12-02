import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Os 3 contratos canônicos abaixo são importados por src/application SEM import
 * attributes (escopo congelado de MIX-004/007); o Node ESM nativo exige o atributo.
 * Este hook síncrono traduz SOMENTE essa whitelist (dado confiável do repo, validado
 * por JSON.parse) em módulo ES com default export — mesma tradução que Vite/vitest já
 * fazem. Qualquer outra URL (fora do repo, node_modules, require() CJS, .json
 * arbitrário) e imports COM atributo caem no loader nativo. Dados de fixture/envelope
 * nunca viram módulo: entram por stdin e são parseados como dados pelo CLI.
 *
 * Compartilhado pelos entries Node (CLI) e MCP (MIX-009): ambos registram o hook
 * ANTES de importar dynamicamente módulos que carregam os contratos sem atributo.
 */
const CONTRACT_JSON_URLS: ReadonlySet<string> = new Set(
  [
    "../../../docs/10-contracts/foundation-commands.json",
    "../../../docs/10-contracts/command-envelope.schema.json",
    "../../../src/application/commands/draft-2020-12-meta-schema.bundle.json",
  ].map((relativePath) => new URL(relativePath, import.meta.url).href),
);

export function registerJsonLoadHook(): void {
  registerHooks({
    load(url, context, nextLoad) {
      // No require() CJS o hook também dispara com importAttributes undefined em
      // runtime (o tipo @types/node declara o campo obrigatório). O cast alarga para
      // o union real e o optional chain cobre o caminho CJS (review F01, sondado).
      const importAttributes = context.importAttributes as
        Record<string, string | undefined> | undefined;
      if (CONTRACT_JSON_URLS.has(url) && importAttributes?.type !== "json") {
        const text = readFileSync(fileURLToPath(url), "utf8");
        JSON.parse(text);
        return { format: "module", source: `export default ${text};`, shortCircuit: true };
      }
      return nextLoad(url, context);
    },
  });
}
