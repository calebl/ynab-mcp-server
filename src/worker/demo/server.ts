import { McpServer } from "@modelcontextprotocol/server";

import { registerAll, tools, type ToolRegistrar } from "../../registry.js";
import { registerPrompts } from "../../prompts.js";
import { SAMPLE_PLAN_ID } from "../../sample/constants.js";
import { SAMPLE_NOTICE, withSampleNotice } from "../../sample/notice.js";
import { SAMPLE_TOKEN, SampleYnabApi } from "../../sample/sampleApi.js";
import { sampleToday } from "../../sample/samplePlan.js";

/**
 * The public demo's MCP server: the made-up sample plan, nothing else.
 *
 * It takes no settings. Whatever bindings or secrets the Worker has, none is
 * read: the environment the tool modules look at is wiped and refilled with
 * the sample plan's id and a placeholder token on every request, the YNAB
 * client answers from the sample plan in memory, write tools refuse before
 * they run, and AI categorization (the one tool that calls another service)
 * is left out.
 */

export const DEMO_VERSION = "0.13.0";

/** Where to go for the real thing. */
export const REPOSITORY_URL = "https://github.com/calebl/ynab-mcp-server";

export const NOT_AFFILIATED =
  "ynab-mcp-server is an open-source project, not affiliated with, endorsed by or supported by YNAB. " +
  "YNAB and You Need A Budget are trademarks of YNAB.";

export const DEMO_INSTRUCTIONS = [
  `This is the public demo of ynab-mcp-server. ${SAMPLE_NOTICE}`,
  "When you answer, say that the figures come from made-up sample data, so they are never mistaken for the user's own budget.",
  "Tools that would change data refuse here. To use their own YNAB budget, the user runs ynab-mcp-server themselves " +
    `(for example \`npx -y ynab-mcp-server\` with their own YNAB token) or deploys their own copy; see ${REPOSITORY_URL}.`,
  NOT_AFFILIATED,
].join("\n");

/** Adds the notice to the end of a check-up's request text. */
export function withPromptNotice<T extends { messages?: Array<{ content?: { type?: string; text?: string } }> }>(result: T): T {
  const messages = result.messages ?? [];
  if (messages.length === 0) return result;
  return {
    ...result,
    messages: messages.map((message, i) =>
      i === messages.length - 1 && message.content?.type === "text"
        ? { ...message, content: { ...message.content, text: `${message.content.text}\n\n${SAMPLE_NOTICE}` } }
        : message),
  };
}

/** Tool calls beyond this many nested input elements are refused before validation. */
const MAX_TOOL_INPUT_ELEMENTS = 1_000;

const WRITE_TOOLS = new Set(tools.filter((tool) => tool.writes).map((tool) => tool.module.name));

/** The refusal a write tool gives in the demo, worded for someone who has nothing installed. */
export function demoWriteRefusal(toolName: string) {
  return withSampleNotice({
    content: [{
      type: "text" as const,
      text: JSON.stringify({
        success: false,
        sample_data: true,
        error:
          `${toolName} changes data, and this public demo runs on a made-up sample plan, so nothing was changed. ` +
          `To use it on your own YNAB budget, run ynab-mcp-server yourself with your own token: ${REPOSITORY_URL}`,
      }, null, 2),
    }],
    isError: true,
  });
}

/**
 * Leaves the tool modules nothing to read but the sample plan's id and a
 * placeholder token. With `nodejs_compat`, Cloudflare can copy a Worker's
 * vars and secrets into `process.env` (the demo's wrangler config turns that
 * off too); this runs before every request, so a YNAB token, a plan id or a
 * TypeSafe key set on the demo Worker by mistake is never seen.
 */
export function resetDemoEnvironment(target: Record<string, string | undefined> = process.env) {
  for (const key of Object.keys(target)) delete target[key];
  target.YNAB_PLAN_ID = SAMPLE_PLAN_ID;
  target.YNAB_API_TOKEN = SAMPLE_TOKEN;
}

/**
 * Answers to read tools, kept while the isolate lives. The sample plan only
 * changes when the UTC day does, so the same call on the same day gets the
 * same answer, and many visitors running the same check-up cost one run.
 * Bounded by count and by size, so varied calls can't fill the isolate's memory.
 */
export class DemoResultCache {
  private readonly entries = new Map<string, { result: unknown; bytes: number }>();
  private bytes = 0;

  constructor(
    private readonly maxEntries = 200,
    private readonly maxBytes = 4 * 1024 * 1024,
    private readonly maxEntryBytes = 64 * 1024,
    private readonly maxKeyLength = 2_000,
  ) {}

  async get<T>(tool: string, input: unknown, run: () => Promise<T>, now: Date = new Date()): Promise<T> {
    const key = `${sampleToday(now).toISOString().slice(0, 10)} ${tool} ${JSON.stringify(input ?? {})}`;
    if (key.length > this.maxKeyLength) return run();
    const hit = this.entries.get(key);
    if (hit) {
      // Refresh its place, so the least recently used answer goes first.
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.result as T;
    }
    const result = await run();
    if ((result as { isError?: unknown } | undefined)?.isError === true) return result;
    const bytes = key.length + JSON.stringify(result).length;
    if (bytes > this.maxEntryBytes) return result;
    this.entries.set(key, { result, bytes });
    this.bytes += bytes;
    while (this.entries.size > this.maxEntries || this.bytes > this.maxBytes) {
      const [oldest, entry] = this.entries.entries().next().value as [string, { bytes: number }];
      this.entries.delete(oldest);
      this.bytes -= entry.bytes;
    }
    return result;
  }

  get size() {
    return this.entries.size;
  }

  get totalBytes() {
    return this.bytes;
  }
}

/** One sample client and one answer cache per isolate; both are rebuilt by the isolate, never shared between accounts. */
const sharedApi = new SampleYnabApi();
let sharedCache = new DemoResultCache();

/** Empties the isolate's answer cache; for tests. */
export function clearDemoCache() {
  sharedCache = new DemoResultCache();
}

export interface DemoServerOptions {
  api?: SampleYnabApi;
  cache?: DemoResultCache;
}

/** Builds the demo's MCP server for one request. */
export function createDemoServer(options: DemoServerOptions = {}) {
  resetDemoEnvironment();
  const api = options.api ?? sharedApi;
  const cache = options.cache ?? sharedCache;

  const server = new McpServer(
    { name: "ynab-mcp-server-demo", version: DEMO_VERSION },
    { instructions: DEMO_INSTRUCTIONS, maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS },
  );

  // Write tools are listed, so visitors see what the server offers, and refuse
  // here before the registry's own sample-mode refusal; reads are cached.
  const registrar: ToolRegistrar = {
    registerTool(name, config, callback) {
      return server.registerTool(name, config as any, async (input: unknown) => {
        if (WRITE_TOOLS.has(name)) return demoWriteRefusal(name);
        return cache.get(name, input, () => callback(input));
      });
    },
  };
  registerAll(registrar, api, { readOnly: false, sampleData: true });
  // The check-ups say, in the request they hand the assistant, that the plan is made up.
  registerPrompts({
    registerPrompt(name, config, callback) {
      return server.registerPrompt(name, config as any, (args: unknown) => withPromptNotice(callback(args)));
    },
  });
  return server;
}
