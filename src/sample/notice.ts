import { SAMPLE_PLAN_NAME } from "./constants.js";

// Sample mode's switch and the words it shows. The registry imports this
// file, so it stays small and loads neither the sample plan nor its fetch,
// which only the stdio entry loads.

/** Said once in the server's instructions and after every tool reply in sample mode. */
export const SAMPLE_NOTICE =
  `Sample data: "${SAMPLE_PLAN_NAME}" is a made-up plan built into ynab-mcp-server for trying it out. ` +
  "It is not anyone's real budget, nothing here comes from YNAB, and nothing can be changed.";

export const SAMPLE_INSTRUCTIONS = [
  `This server is running in sample mode. ${SAMPLE_NOTICE}`,
  "When you answer, say that the figures come from made-up sample data, so they are never mistaken for the user's own budget.",
  "Tools that would change data refuse in sample mode. To use their own budget, the user removes --sample (or YNAB_SAMPLE_DATA) from the server's settings and sets YNAB_API_TOKEN.",
].join("\n");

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

