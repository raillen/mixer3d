/** argv do CLI (contrato §CLI): commands list|describe|execute|query|replay. */
export type CliCommand =
  | { readonly kind: "list" }
  | { readonly kind: "describe"; readonly identifier: string }
  | { readonly kind: "execute"; readonly clientIdentifier: string }
  | { readonly kind: "query"; readonly clientIdentifier: string }
  | { readonly kind: "replay" }
  | { readonly kind: "usage"; readonly message: string };

const DEFAULT_CLIENT_IDENTIFIER = "owner";

const USAGE =
  "uso: commands list | commands describe <identifier> | commands execute [--client <id>] | commands query [--client <id>] | commands replay (JSON em stdin).";

/** Traduz argv em comando discriminado; argv inválido vira usage (exit 2), nunca exceção. */
export function parseArgv(argv: readonly string[]): CliCommand {
  const subcommand = argv[1];
  if (argv[0] !== "commands") {
    return { kind: "usage", message: USAGE };
  }
  const rest = argv.slice(2);
  switch (subcommand) {
    case "list":
      return rest.length === 0
        ? { kind: "list" }
        : { kind: "usage", message: `commands list não aceita argumentos. ${USAGE}` };
    case "describe": {
      const identifier = rest[0];
      return rest.length === 1 &&
        identifier !== undefined &&
        identifier.length > 0 &&
        !identifier.startsWith("--")
        ? { kind: "describe", identifier }
        : { kind: "usage", message: `commands describe exige exatamente um identifier. ${USAGE}` };
    }
    case "execute":
    case "query": {
      const clientIdentifier = parseClientFlag(rest);
      return clientIdentifier === null
        ? { kind: "usage", message: `flags inválidas para commands ${subcommand}. ${USAGE}` }
        : { kind: subcommand, clientIdentifier };
    }
    case "replay":
      return rest.length === 0
        ? { kind: "replay" }
        : {
            kind: "usage",
            message: `commands replay não aceita argumentos (fixture em stdin). ${USAGE}`,
          };
    default:
      return {
        kind: "usage",
        message: `subcomando desconhecido: "${String(subcommand)}". ${USAGE}`,
      };
  }
}

/** --client seleciona cliente da config confiável do host; default owner. */
function parseClientFlag(rest: readonly string[]): string | null {
  if (rest.length === 0) {
    return DEFAULT_CLIENT_IDENTIFIER;
  }
  const value = rest[1];
  if (
    rest.length === 2 &&
    rest[0] === "--client" &&
    value !== undefined &&
    !value.startsWith("--")
  ) {
    return value.length > 0 ? value : null;
  }
  return null;
}
