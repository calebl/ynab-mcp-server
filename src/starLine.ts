// One line on stderr, after the startup message, asking people who run the
// server for a GitHub star. stderr reaches a person's terminal or the client's
// log, never the model: stdout carries only MCP, and no tool result, tool
// description or server instruction mentions it.

export const REPOSITORY_URL = "https://github.com/calebl/ynab-mcp-server";

export const STAR_LINE = `If ynab-mcp-server helps you, a star on GitHub helps other YNAB users find it: ${REPOSITORY_URL}`;

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

/** False when YNAB_HIDE_STAR_LINE is set to a true value (1, true, yes, on; any case). */
export function showStarLine(env: Record<string, string | undefined> = process.env): boolean {
  return !TRUE_VALUES.has(env.YNAB_HIDE_STAR_LINE?.trim().toLowerCase() ?? "");
}
