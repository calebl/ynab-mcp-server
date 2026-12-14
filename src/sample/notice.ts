import { SAMPLE_PLAN_NAME } from "./constants.js";

// Sample mode's switch and the words it shows. The registry imports this
// file, so it stays small and loads neither the sample plan nor its fetch,
// which only the stdio entry loads.

/** Said once in the server's instructions and after every tool reply in sample mode. */
export const SAMPLE_NOTICE =
  `Sample data: "${SAMPLE_PLAN_NAME}" is a made-up plan built into ynab-mcp-server for trying it out. ` +
  "It is not anyone's real budget, nothing here comes from YNAB, and nothing can be changed.";

/** Tells the assistant what sample mode can't do, so it offers only what works. */
export const SAMPLE_READ_ONLY_GUIDANCE =
  "Sample mode is read-only: tools that would change data refuse, so don't offer to create, edit, schedule, " +
  "move, approve or delete anything. Offer more analysis instead.";

export const SAMPLE_INSTRUCTIONS = [
  `This server is running in sample mode. ${SAMPLE_NOTICE}`,
  "When you answer, say that the figures come from made-up sample data, so they are never mistaken for the user's own budget.",
  SAMPLE_READ_ONLY_GUIDANCE,
  "To use their own budget, the user removes --sample (or YNAB_SAMPLE_DATA) from the server's settings and sets YNAB_API_TOKEN.",
].join("\n");

/** Put at the start of each write tool's description in sample mode, so the assistant doesn't offer it. */
export const SAMPLE_WRITE_TOOL_NOTE =
  "Not available in sample mode: the plan is made up and read-only, so this tool refuses and changes nothing. Don't offer it.";

/** Where a YNAB Personal Access Token comes from, worded as in the README. */
export const TOKEN_HOW_TO = "in YNAB, Account Settings → Developer Settings → New Token";

/**
 * Shown to a person who starts the stdio server, or calls one of its tools,
 * with no YNAB token and without sample mode.
 */
export const MISSING_TOKEN_MESSAGE =
  "YNAB API Token is not set. To try the server without a YNAB account, start it with --sample to use made-up sample data. " +
  `To use your own budget, set YNAB_API_TOKEN to a YNAB Personal Access Token (${TOKEN_HOW_TO}).`;

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);

/** True when the `--sample` flag is passed or YNAB_SAMPLE_DATA is set to a true value (1, true, yes, on; any case). */
export function isSampleMode(argv: readonly string[] = process.argv.slice(2), env: Record<string, string | undefined> = process.env): boolean {
  return argv.includes("--sample") || TRUE_VALUES.has(env.YNAB_SAMPLE_DATA?.trim().toLowerCase() ?? "");
}

/** The friendly refusal a write tool gives in sample mode. */
export function sampleWriteRefusal(toolName: string) {
  return {
    content: [{
      type: "text" as const,
      text: JSON.stringify({
        success: false,
        sample_data: true,
        error:
          `${toolName} changes data, and this is a made-up sample plan, so nothing was changed. ` +
          "Connect your own YNAB plan (set YNAB_API_TOKEN and remove --sample) to use it; " +
          "write tools also need YNAB_READ_ONLY=false.",
      }, null, 2),
    }],
    isError: true,
  };
}

/** Adds the sample-data notice after a tool reply's content. */
export function withSampleNotice<T extends { content?: unknown[] }>(result: T): T {
  return { ...result, content: [...(result.content ?? []), { type: "text" as const, text: SAMPLE_NOTICE }] };
}

