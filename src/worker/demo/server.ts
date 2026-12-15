import { McpServer } from "@modelcontextprotocol/server";

import { registerAll, tools } from "../../registry.js";
import { registerPrompts } from "../../prompts.js";
import { SAMPLE_PLAN_ID } from "../../sample/constants.js";
import { SAMPLE_NOTICE, withSampleNotice } from "../../sample/notice.js";
import { SAMPLE_TOKEN, SampleYnabApi } from "../../sample/sampleApi.js";
import { buildSamplePlan, sampleToday } from "../../sample/samplePlan.js";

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

export const DEMO_VERSION = "0.13.2";

/** Where to go for the real thing. */
export const REPOSITORY_URL = "https://github.com/calebl/ynab-mcp-server";

export const NOT_AFFILIATED =
  "ynab-mcp-server is an open-source project, not affiliated with, endorsed by or supported by YNAB. " +
  "YNAB and You Need A Budget are trademarks of YNAB.";

/**
 * The server's instructions to the assistant. ChatGPT asks for the first 512
 * characters of a server's instructions to stand on their own (OpenAI's "Add
 * custom MCP server" guide), so what the assistant must never get wrong comes
 * first, in whole lines that fit in 512 characters: that this is
 * ynab-mcp-server's demo, not YNAB's own server; that the data is made up; and
 * that it can't change anything. The rest only adds detail.
 */
export const DEMO_INSTRUCTIONS = [
  "This is the public demo of ynab-mcp-server, an open-source project, not YNAB's own server. " + SAMPLE_NOTICE,
  "Say in answers that the figures are made-up sample data.",
  "The demo is read-only: tools that would change data refuse, so don't offer to create, edit, schedule, move, " +
    "approve or delete anything. Offer more analysis instead.",
  "To use their own YNAB budget, the user runs ynab-mcp-server themselves " +
    `(for example \`npx -y ynab-mcp-server\` with their own YNAB token) or deploys their own copy; see ${REPOSITORY_URL}.`,
  NOT_AFFILIATED,
].join("\n");

/** How much of the instructions ChatGPT asks to be self-contained. */
export const SELF_CONTAINED_INSTRUCTIONS_LENGTH = 512;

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
    // Two calls that missed the same key while both ran: the later one replaces
    // the earlier entry, so take that entry's size off before adding its own.
    const earlier = this.entries.get(key);
    if (earlier) {
      this.entries.delete(key);
      this.bytes -= earlier.bytes;
    }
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

interface ToolRegistration {
  name: string;
  config: Record<string, unknown>;
  callback: (input: any) => Promise<any>;
}

/**
 * The tools' names, configs (input schemas included) and callbacks, built once
 * per isolate and sample client. Building the input schemas was most of each
 * request's CPU time (the server is new on every request); the schemas are
 * read-only once built, so every request's server can share them. On the free
 * Workers plan each request may use 10 ms of CPU.
 */
const registrationsByApi = new WeakMap<SampleYnabApi, ToolRegistration[]>();

type JsonSchemaConverter = (options: { target: string }) => Record<string, unknown>;
interface StandardJsonSchema {
  "~standard"?: { jsonSchema?: { input: JsonSchemaConverter; output: JsonSchemaConverter } };
}

/**
 * Makes a schema keep its JSON Schema once converted. The SDK converts every
 * tool's input schema on every tools/list, and that conversion was most of a
 * tools/list's CPU time. Zod lets `~standard` be replaced for exactly this.
 * The JSON Schema is only serialized, never changed, so sharing it is safe.
 */
export function rememberJsonSchema<T>(schema: T): T {
  const standard = (schema as StandardJsonSchema | undefined)?.["~standard"];
  if (!standard?.jsonSchema) return schema;
  const { input, output } = standard.jsonSchema;
  const remember = (convert: JsonSchemaConverter): JsonSchemaConverter => {
    const byTarget = new Map<string, Record<string, unknown>>();
    return (options) => {
      let json = byTarget.get(options.target);
      if (!json) {
        json = convert(options);
        byTarget.set(options.target, json);
      }
      return json;
    };
  };
  (schema as StandardJsonSchema)["~standard"] = {
    ...standard,
    jsonSchema: { input: remember(input), output: remember(output) },
  };
  return schema;
}

export function demoToolRegistrations(api: SampleYnabApi = sharedApi): ToolRegistration[] {
  let registrations = registrationsByApi.get(api);
  if (!registrations) {
    const built: ToolRegistration[] = [];
    registerAll({
      registerTool(name, config, callback) {
        built.push({ name, config: { ...config, inputSchema: rememberJsonSchema(config.inputSchema) }, callback });
      },
    }, api, { readOnly: false, sampleData: true });
    registrations = built;
    registrationsByApi.set(api, registrations);
  }
  return registrations;
}

/** The JSON Schema draft the MCP SDK asks for when it lists tools. */
const LISTED_SCHEMA_TARGET = "draft-2020-12";

/**
 * Work done once, when Cloudflare loads the Worker, instead of in the first
 * request a new isolate serves: the tools' schemas and their JSON Schema, one
 * throwaway server, and one throwaway sample plan, so their code is compiled
 * before a visitor waits on it. Cloudflare gives loading its own limit (1 s
 * of CPU); a request on the free plan gets 10 ms.
 *
 * Only synchronous work is allowed here: Cloudflare refuses timers, random
 * numbers and I/O while loading a Worker, and its clock reads 1970 then, so
 * today's plan is still built by the first request of each day.
 */
export function prepareDemo() {
  for (const { config } of demoToolRegistrations()) {
    const schema = config.inputSchema as StandardJsonSchema | undefined;
    try {
      schema?.["~standard"]?.jsonSchema?.input({ target: LISTED_SCHEMA_TARGET });
    } catch {
      // The SDK reports a schema it can't convert when it lists tools.
    }
  }
  new McpServer({ name: "warm-up", version: DEMO_VERSION }).registerTool("warm-up", {}, async () => ({ content: [] }));
  buildSamplePlan(new Date(Date.UTC(2026, 0, 1)));
}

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
  for (const { name, config, callback } of demoToolRegistrations(api)) {
    server.registerTool(name, config as any, async (input: unknown) => {
      if (WRITE_TOOLS.has(name)) return demoWriteRefusal(name);
      return cache.get(name, input, () => callback(input));
    });
  }
  // The check-ups say, in the request they hand the assistant, that the plan is made up.
  registerPrompts({
    registerPrompt(name, config, callback) {
      return server.registerPrompt(name, config as any, (args: unknown) => withPromptNotice(callback(args)));
    },
  });
  return server;
}
