// The stdio server's command line. An MCP client starts the server with no
// arguments or with --sample; a person trying the command in a terminal may
// type --help or --version, which answer on stdout and exit instead of starting
// a server that silently waits for a client.

import { TOKEN_HOW_TO } from "./sample/notice.js";

const KNOWN_FLAGS = new Set(["--sample", "--help", "-h", "--version", "-v"]);

export type CliAction = "help" | "version" | "serve";

/** What the arguments ask for. --help wins over --version; anything else starts the server. */
export function cliAction(argv: readonly string[]): CliAction {
  if (argv.includes("--help") || argv.includes("-h")) return "help";
  if (argv.includes("--version") || argv.includes("-v")) return "version";
  return "serve";
}

/** Options the server doesn't know, which it ignores; said on stderr so a typo such as --samples is noticed. */
export function unknownFlags(argv: readonly string[]): string[] {
  return argv.filter((arg) => arg.startsWith("-") && !KNOWN_FLAGS.has(arg));
}

export function usage(version: string): string {
  return `ynab-mcp-server ${version}: an MCP server for YNAB (not affiliated with YNAB)

An MCP client such as Claude Code, Claude Desktop or Cursor starts this command
and talks to it over stdio. Run on its own in a terminal, it waits for a client.

Usage:
  ynab-mcp-server [--sample]

Options:
  --sample        Answer from a made-up sample plan: no YNAB account or token
                  needed, nothing is sent to YNAB, and tools that change data refuse
  -h, --help      Show this help and exit
  -v, --version   Print the version and exit

Environment:
  YNAB_API_TOKEN     Your YNAB Personal Access Token, required unless --sample
                     (${TOKEN_HOW_TO})
  YNAB_PLAN_ID       Default plan, so tools can omit planId
  YNAB_READ_ONLY     Read-only by default; "false" also offers the tools that
                     change your plan
  YNAB_SAMPLE_DATA   "true" does what --sample does
  YNAB_HIDE_STAR_LINE
                     "true" leaves out the line asking for a GitHub star
                     that the server writes to stderr when it starts
  TYPESAFE_API_KEY, YNAB_AI_CATEGORIZATION, YNAB_AI_TYPICAL_PAYEES
                     Opt-in category suggestions (see the README)

Try it in Claude Code with no YNAB account:
  claude mcp add ynab-sample -s user -- npx -y ynab-mcp-server --sample

More: https://github.com/calebl/ynab-mcp-server#readme
`;
}
