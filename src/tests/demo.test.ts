import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { addNoticeToToolErrors, demoWorker, MAX_REQUEST_BODY_SIZE, readBoundedBody, refuseOutboundFetch, type DemoEnv } from "../worker/demo/handler.js";
import { clearDemoCache, createDemoServer, DEMO_INSTRUCTIONS, demoToolRegistrations, DemoResultCache, prepareDemo, rememberJsonSchema, REPOSITORY_URL, resetDemoEnvironment, SELF_CONTAINED_INSTRUCTIONS_LENGTH } from "../worker/demo/server.js";
import { demoHomePage } from "../worker/demo/page.js";
import { registerAll, tools } from "../registry.js";
import { SAMPLE_PLAN_ID } from "../sample/constants.js";
import { SAMPLE_NOTICE, SAMPLE_WRITE_TOOL_NOTE } from "../sample/notice.js";
import { SAMPLE_TOKEN, SampleYnabApi } from "../sample/sampleApi.js";

/**
 * The public demo Worker (wrangler.demo.toml, src/worker/demo/): the sample
 * plan for anyone, with no sign-in. These check that it can only ever serve
 * the sample plan, whatever is configured, and that it stays apart from the
 * real Worker the Deploy to Cloudflare button deploys.
 */

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
};

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://demo.example.workers.dev/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function readResult(response: Response) {
  const text = await response.text();
  const dataLine = text.split("\n").find((line) => line.startsWith("data:"));
  return JSON.parse(dataLine ? dataLine.slice(5).trim() : text);
}

async function rpc(body: unknown, env: DemoEnv = {}) {
  return readResult(await demoWorker.fetch(post(body), env));
}

const callTool = (name: string, args: Record<string, unknown> = {}, id = 7) =>
  rpc({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

// The demo wipes process.env on every request; put this process's back for the test files after this one.
let savedEnv: Record<string, string | undefined>;
beforeAll(() => {
  savedEnv = { ...process.env };
});
afterAll(() => {
  for (const key of Object.keys(process.env)) delete process.env[key];
  Object.assign(process.env, savedEnv);
});

const lastText = (result: { content: Array<{ text: string }> }) => result.content[result.content.length - 1].text;

describe("public demo Worker", () => {
  // Each test runs its tools for real, not from an earlier test's cached answer.
  beforeEach(() => clearDemoCache());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("introduces itself as the demo, with the sample-data notice in its instructions", async () => {
    const { result } = await rpc(initialize);
    expect(result.serverInfo.name).toBe("ynab-mcp-server-demo");
    expect(result.instructions).toContain(SAMPLE_NOTICE);
    expect(result.instructions).toContain("not affiliated with");
  });

  it("says what matters in whole lines within the first 512 characters of its instructions, as ChatGPT asks", async () => {
    const { result } = await rpc(initialize);
    expect(result.instructions).toBe(DEMO_INSTRUCTIONS);
    expect(SELF_CONTAINED_INSTRUCTIONS_LENGTH).toBe(512);
    const head = result.instructions.slice(0, SELF_CONTAINED_INSTRUCTIONS_LENGTH);
    // The cut falls at a line break, not mid-sentence.
    const firstLines = head.slice(0, head.lastIndexOf("\n") + 1);
    expect(result.instructions.length).toBeGreaterThan(SELF_CONTAINED_INSTRUCTIONS_LENGTH);
    expect(result.instructions.slice(0, result.instructions.indexOf("Offer more analysis instead.") + "Offer more analysis instead.".length).length)
      .toBeLessThanOrEqual(SELF_CONTAINED_INSTRUCTIONS_LENGTH);
    for (const must of [
      "public demo of ynab-mcp-server",
      "not YNAB's own server",
      SAMPLE_NOTICE,
      "made-up sample data",
      "read-only",
      "don't offer to create, edit, schedule, move, approve or delete anything",
    ]) expect(firstLines, must).toContain(must);
  });

  it("tells the assistant not to offer changes, which the demo refuses, and says so on each write tool", async () => {
    const { result } = await rpc(initialize);
    expect(result.instructions).toContain("don't offer to create, edit, schedule, move, approve or delete anything");

    const listed = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const writes = new Set(tools.filter((tool) => tool.writes).map((tool) => tool.module.name));
    for (const tool of listed.result.tools as Array<{ name: string; description: string }>) {
      if (writes.has(tool.name)) expect(tool.description.startsWith(SAMPLE_WRITE_TOOL_NOTE), tool.name).toBe(true);
      else expect(tool.description, tool.name).not.toContain(SAMPLE_WRITE_TOOL_NOTE);
    }
  });

  it("lists every tool but AI categorization, each advertised as read-only, and the check-ups", async () => {
    const { result } = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const names = result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toHaveLength(tools.filter((tool) => !tool.requiresAiCategorization).length);
    expect(names).not.toContain("ynab_suggest_categories");
    expect(names).toContain("ynab_create_transaction");
    for (const tool of result.tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    }

    const prompts = await rpc({ jsonrpc: "2.0", id: 3, method: "prompts/list" });
    expect(prompts.result.prompts.map((p: { name: string }) => p.name)).toContain("monthly-review");
  });

  it("answers reads from the sample plan, with the notice, ignoring any token, plan or key that is set, and fetching nothing", async () => {
    vi.stubEnv("YNAB_API_TOKEN", "a-real-looking-token");
    vi.stubEnv("YNAB_PLAN_ID", "11111111-2222-4333-8444-555555555555");
    vi.stubEnv("TYPESAFE_API_KEY", "key");
    vi.stubEnv("YNAB_AI_CATEGORIZATION", "true");
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    for (const name of ["ynab_list_plans", "ynab_plan_summary", "ynab_spending_by_category", "ynab_detect_recurring", "ynab_year_in_review"]) {
      const { result } = await callTool(name);
      expect(result.isError, name).toBeFalsy();
      expect(lastText(result), name).toBe(SAMPLE_NOTICE);
    }
    const plans = await callTool("ynab_list_plans", {}, 8);
    expect(JSON.parse(plans.result.content[0].text)[0].id).toBe(SAMPLE_PLAN_ID);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(process.env.YNAB_API_TOKEN).toBe(SAMPLE_TOKEN);
    expect(process.env.YNAB_PLAN_ID).toBe(SAMPLE_PLAN_ID);
    expect(process.env.TYPESAFE_API_KEY).toBeUndefined();
  });

  it("refuses every write tool without running it, saying nothing changed", async () => {
    const executes = tools.filter((tool) => tool.writes).map((tool) => vi.spyOn(tool.module, "execute"));
    const { result } = await callTool("ynab_create_transaction", { accountName: "Checking", payeeName: "Shop", amount: 1, date: "2026-12-01" });
    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toMatchObject({ success: false, sample_data: true });
    expect(result.content[0].text).toContain("nothing was changed");
    // The demo's own wording, not the stdio sample mode's "remove --sample".
    expect(result.content[0].text).toContain(REPOSITORY_URL);
    expect(result.content[0].text).not.toContain("--sample");
    expect(lastText(result)).toBe(SAMPLE_NOTICE);

    const deleted = await callTool("ynab_delete_transaction", { transactionId: "txn-1" });
    expect(deleted.result.isError).toBe(true);
    for (const execute of executes) expect(execute).not.toHaveBeenCalled();
  });

  it("adds the notice to input errors the SDK gives before a tool runs", async () => {
    const { result } = await callTool("ynab_get_transactions", { sinceDate: 12345 });
    expect(result.isError).toBe(true);
    expect(lastText(result)).toBe(SAMPLE_NOTICE);
  });

  it("ends each check-up's request with the notice", async () => {
    const { result } = await rpc({ jsonrpc: "2.0", id: 5, method: "prompts/get", params: { name: "monthly-review", arguments: {} } });
    const text: string = result.messages[result.messages.length - 1].content.text;
    expect(text.endsWith(SAMPLE_NOTICE)).toBe(true);
    expect(text).toContain("ynab_plan_summary");
  });

  it("refuses a batch, so one request can't carry many tool calls", async () => {
    const execute = vi.spyOn(tools.find((tool) => tool.module.name === "ynab_list_plans")!.module, "execute");
    const batch = Array.from({ length: 3 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "tools/call", params: { name: "ynab_list_plans", arguments: {} } }));
    const response = await demoWorker.fetch(post(batch), {});
    expect(response.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it("stops reading a chunked body with no length as soon as it passes 64 KiB", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(16 * 1024).fill(32);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        if (pulled > 1_000) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const request = new Request("https://demo.example.workers.dev/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body,
      duplex: "half",
    } as RequestInit);
    const response = await demoWorker.fetch(request, {});
    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(10);
  });

  it("reads a body within the limit whole", async () => {
    const text = JSON.stringify({ a: "é".repeat(100) });
    expect(await readBoundedBody(new Request("https://x.example/", { method: "POST", body: text }))).toBe(text);
    expect(await readBoundedBody(new Request("https://x.example/", { method: "POST", body: "x".repeat(11) }), 10)).toBeNull();
  });

  it("refuses a request body over 64 KiB", async () => {
    const response = await demoWorker.fetch(post({
      jsonrpc: "2.0", id: 4, method: "tools/list", params: { padding: "x".repeat(MAX_REQUEST_BODY_SIZE) },
    }), {});
    expect(response.status).toBe(413);
  });

  it("refuses deeply nested tool input before validation", async () => {
    const { result } = await callTool("ynab_get_transactions", { accountId: Array.from({ length: 2_000 }, () => "a") });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("maximum of 1000 elements");
  });

  it("rate-limits by the client's address when the binding is present", async () => {
    const limit = vi.fn(async ({ key }: { key: string }) => ({ success: key !== "203.0.113.9" }));
    const env: DemoEnv = { DEMO_RATE_LIMITER: { limit } };

    const allowed = await demoWorker.fetch(post(initialize, { "cf-connecting-ip": "198.51.100.1" }), env);
    expect(allowed.status).toBe(200);

    const limited = await demoWorker.fetch(post(initialize, { "cf-connecting-ip": "203.0.113.9" }), env);
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("60");
    expect(limit).toHaveBeenCalledWith({ key: "203.0.113.9" });
  });

  it("shows a home page with the connector address and the notices, and nothing else", async () => {
    const page = await demoWorker.fetch(new Request("https://demo.example.workers.dev/"), {});
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await page.text();
    expect(html).toContain("https://demo.example.workers.dev/mcp");
    expect(html).toContain("made-up sample data");
    expect(html).toContain("not affiliated with");
    expect(html).not.toContain("<script");

    for (const path of ["/authorize", "/token", "/register", "/callback", "/.well-known/oauth-authorization-server"]) {
      expect((await demoWorker.fetch(new Request(`https://demo.example.workers.dev${path}`), {})).status, path).toBe(404);
    }
  });

  it("shows the page to a browser that opens the connector address, and MCP's own answer to an MCP client", async () => {
    const browserAccept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    const browser = await demoWorker.fetch(new Request("https://demo.example.workers.dev/mcp", { headers: { accept: browserAccept } }), {});
    expect(browser.status).toBe(200);
    expect(browser.headers.get("content-type")).toContain("text/html");
    expect(browser.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(browser.headers.get("vary")).toBe("accept");
    expect(await browser.text()).toContain("https://demo.example.workers.dev/mcp");
    const head = await demoWorker.fetch(new Request("https://demo.example.workers.dev/mcp", { method: "HEAD", headers: { accept: browserAccept } }), {});
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");

    // A client's GET for a server-sent event stream, or one with no Accept, gets
    // MCP's answer as before: the SDK's 405, as the demo keeps no stream open.
    for (const accept of ["text/event-stream", "application/json, text/event-stream", "text/html, text/event-stream", "*/*", undefined]) {
      const answer = await demoWorker.fetch(new Request("https://demo.example.workers.dev/mcp", { headers: accept ? { accept } : {} }), {});
      expect(answer.status, accept).toBe(405);
      expect(answer.headers.get("content-type"), accept).toContain("application/json");
      expect((await answer.json()).error.message, accept).toBe("Method not allowed.");
    }

    // A POST is always MCP, whatever it accepts.
    const posted = await demoWorker.fetch(post(initialize, { accept: `${browserAccept}, application/json, text/event-stream` }), {});
    expect((await readResult(posted)).result.serverInfo.name).toBe("ynab-mcp-server-demo");
  });

  it("answers MCP at the page address too, exactly as at /mcp, while a browser there still gets the page", async () => {
    const at = (path: string, init: RequestInit = {}) => demoWorker.fetch(new Request(`https://demo.example.workers.dev${path}`, init), {});
    const postAt = (path: string, body: unknown, headers: Record<string, string> = {}) =>
      at(path, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });

    // Connecting, listing and calling tools: the same answers at / as at /mcp.
    const init = await readResult(await postAt("/", initialize));
    expect(init.result.serverInfo.name).toBe("ynab-mcp-server-demo");
    expect(init).toEqual(await readResult(await postAt("/mcp", initialize)));
    const list = { jsonrpc: "2.0", id: 2, method: "tools/list" };
    const listed = await readResult(await postAt("/", list));
    expect(listed.result.tools.length).toBeGreaterThan(10);
    expect(listed).toEqual(await readResult(await postAt("/mcp", list)));
    const review = { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "ynab_get_transactions", arguments: {} } };
    const read = await readResult(await postAt("/", review));
    expect(read.result.isError).toBeFalsy();
    expect(lastText(read.result)).toBe(SAMPLE_NOTICE);

    // Writes are refused there too, and run nothing.
    const executes = tools.filter((tool) => tool.writes).map((tool) => vi.spyOn(tool.module, "execute"));
    const write = await readResult(await postAt("/", { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "ynab_delete_transaction", arguments: { transactionId: "txn-1" } } }));
    expect(write.result.isError).toBe(true);
    expect(write.result.content[0].text).toContain("nothing was changed");
    for (const execute of executes) expect(execute).not.toHaveBeenCalled();

    // The same limits: no batches, no oversized bodies, the same rate limit.
    expect((await postAt("/", [initialize, initialize])).status).toBe(400);
    expect((await postAt("/", "x".repeat(MAX_REQUEST_BODY_SIZE + 1))).status).toBe(413);
    const limit = vi.fn(async () => ({ success: false }));
    const limited = await demoWorker.fetch(new Request("https://demo.example.workers.dev/", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "cf-connecting-ip": "203.0.113.9" },
      body: JSON.stringify(initialize),
    }), { DEMO_RATE_LIMITER: { limit } });
    expect(limited.status).toBe(429);
    expect(limit).toHaveBeenCalledWith({ key: "203.0.113.9" });

    // A client's GET for an event stream, a DELETE, an OPTIONS preflight and any
    // other method get /mcp's own answer, headers and all.
    const requests: Array<RequestInit> = [
      { headers: { accept: "text/event-stream" } },
      { headers: { accept: "application/json, text/event-stream" } },
      { headers: { accept: "text/html, text/event-stream" } },
      { method: "HEAD", headers: { accept: "text/event-stream" } },
      { method: "DELETE", headers: { "mcp-session-id": "abc" } },
      { method: "OPTIONS", headers: { origin: "https://claude.ai", "access-control-request-method": "POST" } },
      { method: "PUT", body: "{}" },
    ];
    for (const init of requests) {
      const label = `${init.method ?? "GET"} ${JSON.stringify(init.headers ?? {})}`;
      const root = await at("/", init);
      const mcp = await at("/mcp", init);
      expect(root.status, label).toBe(mcp.status);
      expect([...root.headers], label).toEqual([...mcp.headers]);
      expect(await root.text(), label).toBe(await mcp.text());
      expect(root.headers.get("content-type") ?? "", label).not.toContain("text/html");
    }

    // A browser, a link preview or curl at / still gets the page.
    const browserAccept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    for (const init of [{ headers: { accept: browserAccept } }, { headers: { accept: "*/*" } }, {}, { method: "HEAD", headers: { accept: browserAccept } }] as RequestInit[]) {
      const page = await at("/", init);
      const label = `${init.method ?? "GET"} ${JSON.stringify(init.headers ?? {})}`;
      expect(page.status, label).toBe(200);
      expect(page.headers.get("content-type"), label).toContain("text/html");
      expect(page.headers.get("vary"), label).toBe("accept");
      if (init.method !== "HEAD") expect(await page.text(), label).toContain("https://demo.example.workers.dev/mcp");
    }

    // Other paths are still not found.
    expect((await postAt("/other", initialize)).status).toBe(404);
  });

  it("says on the page what the project is, how to add the demo, and what it can and can't do", () => {
    const html = demoHomePage("https://demo.example.workers.dev/mcp", new Date(Date.UTC(2026, 11, 20)));
    expect(html).toContain(`<a href="${REPOSITORY_URL}">${REPOSITORY_URL}</a>`);
    expect(html).toMatch(/open-source MCP server/);
    expect(html).toMatch(/a star there helps other people find it/);
    expect(html).toContain("Customize → Connectors");
    expect(html).toContain("Add custom connector");
    expect(html).not.toContain("Settings → Connectors");
    expect(html).toContain("No sign-in");
    expect(html).toContain('<span class="address">https://demo.example.workers.dev/mcp</span>');
    expect(html).toContain("Give me my 2026 year in review");
    expect(html).toContain("Forecast my cash flow");
    expect(html).toContain("Claude asks before it uses each tool");
    expect(html).toContain("can't change anything");
    expect(html).toContain("a free account can have one custom connector");
    // ChatGPT's steps, in OpenAI's words for its custom MCP server form.
    expect(html).toContain("<h2>Try it in ChatGPT</h2>");
    for (const label of ["Add custom MCP server", "Server URL", "No authentication", "I understand and want to continue", "Create as a plugin"]) {
      expect(html, label).toContain(label);
    }
    expect(html).toContain("ChatGPT asks you to confirm only tools that aren't marked read-only");
    // Who can add a custom MCP server, as OpenAI's help center names the
    // plans, before the steps, and where everyone else goes instead.
    const plans = html.indexOf("ChatGPT Pro (read/fetch only), Business and Enterprise/Edu, on the web only");
    expect(plans).toBeGreaterThan(html.indexOf("<h2>Try it in ChatGPT</h2>"));
    expect(plans).toBeLessThan(html.indexOf("Add custom MCP server"));
    expect(html).toContain("only admins and owners can add one");
    expect(html).toContain("On Free, Go or Plus");
    expect(html).toContain("npx -y ynab-mcp-server --sample");
    expect(html).toContain('href="https://github.com/calebl/ynab-mcp-server#try-it-with-sample-data-no-ynab-account"');
    expect(html).toContain("not YNAB's own server");
    // The address is shown once, for both apps.
    expect(html.match(/class="address"/g)).toHaveLength(1);
    expect(html).not.toMatch(/<script|<img|<iframe|<link|https?:\/\/(?!demo\.example|github\.com\/calebl|www\.ynab\.com)/);
    // In January the suggested year is the one just ended, as the tool's default.
    expect(demoHomePage("https://x.example/mcp", new Date(Date.UTC(2027, 0, 10)))).toContain("Give me my 2026 year in review");
    expect(demoHomePage("https://x.example/mcp", new Date(Date.UTC(2027, 1, 10)))).toContain("Give me my 2027 year in review");
  });

  it("escapes the address it shows", () => {
    expect(demoHomePage('https://x.example/"><b>/mcp')).not.toContain('"><b>');
  });

  it("refuses every outbound request", async () => {
    await expect(refuseOutboundFetch("https://api.ynab.com/v1/plans")).rejects.toThrow(/no outbound requests/);
    await expect(globalThis.fetch("https://api.ynab.com/v1/plans")).rejects.toThrow(/no outbound requests/);
  });
});

describe("demo environment and answers", () => {
  it("wipes every variable but the sample plan and placeholder token", () => {
    const env: Record<string, string | undefined> = { YNAB_API_TOKEN: "t", GITHUB_CLIENT_SECRET: "s", YNAB_BUDGET_ID: "b" };
    resetDemoEnvironment(env);
    expect(env).toEqual({ YNAB_PLAN_ID: SAMPLE_PLAN_ID, YNAB_API_TOKEN: SAMPLE_TOKEN });
  });

  it("builds a server without reading any setting, so YNAB_READ_ONLY can't hide the write tools", async () => {
    vi.stubEnv("YNAB_READ_ONLY", "true");
    const server = createDemoServer();
    expect(process.env.YNAB_READ_ONLY).toBeUndefined();
    await server.close();
    vi.unstubAllEnvs();

    vi.stubEnv("YNAB_READ_ONLY", "true");
    const { result } = await rpc({ jsonrpc: "2.0", id: 9, method: "tools/list" });
    expect(result.tools.map((tool: { name: string }) => tool.name)).toContain("ynab_delete_transaction");
    vi.unstubAllEnvs();
  });

  // Each request gets a new server; building every tool's schema, and turning it
  // into JSON Schema on every tools/list, used most of the free plan's 10 ms of
  // CPU per request. Both are now done once per isolate.
  it("builds the tools' schemas once per isolate, and lists exactly what a fresh conversion gives, every time", async () => {
    expect(demoToolRegistrations()).toBe(demoToolRegistrations());

    const first = await rpc({ jsonrpc: "2.0", id: 10, method: "tools/list" });
    const second = await rpc({ jsonrpc: "2.0", id: 11, method: "tools/list" });
    expect(second.result).toEqual(first.result);

    const fresh = new Map<string, any>();
    registerAll({ registerTool: (name, config) => fresh.set(name, config.inputSchema) }, new SampleYnabApi(), { readOnly: false, sampleData: true });
    expect(first.result.tools).toHaveLength(fresh.size);
    for (const tool of first.result.tools) {
      const schema = fresh.get(tool.name);
      expect(tool.inputSchema, tool.name).toEqual({ type: "object", ...schema["~standard"].jsonSchema.input({ target: "draft-2020-12" }) });
    }
  });

  it("still validates tool input against the shared schemas", async () => {
    const { result } = await callTool("ynab_year_in_review", { year: "not a year" });
    expect(result.isError).toBe(true);
    expect(lastText(result)).toBe(SAMPLE_NOTICE);
  });

  it("remembers a schema's JSON Schema per target, and leaves validation alone", () => {
    const input = vi.fn(({ target }: { target: string }) => ({ target }));
    const output = vi.fn(() => ({}));
    const validate = () => ({ value: 1 });
    const schema: any = { "~standard": { vendor: "test", version: 1, validate, jsonSchema: { input, output } } };
    expect(rememberJsonSchema(schema)).toBe(schema);
    const a = schema["~standard"].jsonSchema.input({ target: "draft-2020-12" });
    expect(schema["~standard"].jsonSchema.input({ target: "draft-2020-12" })).toBe(a);
    schema["~standard"].jsonSchema.input({ target: "draft-07" });
    expect(input).toHaveBeenCalledTimes(2);
    expect(schema["~standard"].validate).toBe(validate);
    expect(rememberJsonSchema(undefined)).toBeUndefined();
  });

  it("prepares at load without touching the environment, so loading the Worker reads no setting", async () => {
    vi.stubEnv("YNAB_API_TOKEN", "real-token");
    expect(() => prepareDemo()).not.toThrow();
    expect(process.env.YNAB_API_TOKEN).toBe("real-token");
    vi.unstubAllEnvs();
    const { result } = await rpc({ jsonrpc: "2.0", id: 12, method: "tools/list" });
    expect(result.tools.length).toBeGreaterThan(0);
  });

  it("reuses an answer for the same call on the same day only, and never keeps an error", async () => {
    const cache = new DemoResultCache(2);
    const day = new Date("2026-12-13T10:00:00Z");
    const run = vi.fn(async () => ({ content: [] }));
    await cache.get("a", {}, run, day);
    await cache.get("a", {}, run, new Date("2026-12-13T23:00:00Z"));
    expect(run).toHaveBeenCalledTimes(1);
    await cache.get("a", {}, run, new Date("2026-12-14T01:00:00Z"));
    expect(run).toHaveBeenCalledTimes(2);

    const failing = vi.fn(async () => ({ isError: true }));
    await cache.get("b", {}, failing, day);
    await cache.get("b", {}, failing, day);
    expect(failing).toHaveBeenCalledTimes(2);

    await cache.get("c", { x: 1 }, run, day);
    await cache.get("d", { x: 1 }, run, day);
    expect(cache.size).toBe(2);
  });

  it("keeps the cache within its size, and never stores one oversized answer", async () => {
    const cache = new DemoResultCache(100, 1_000, 600);
    const big = vi.fn(async () => ({ content: [{ type: "text", text: "x".repeat(700) }] }));
    await cache.get("big", {}, big);
    await cache.get("big", {}, big);
    expect(big).toHaveBeenCalledTimes(2);
    expect(cache.size).toBe(0);

    const mid = async () => ({ content: [{ type: "text", text: "x".repeat(300) }] });
    for (const key of ["a", "b", "c", "d"]) await cache.get(key, {}, mid);
    expect(cache.totalBytes).toBeLessThanOrEqual(1_000);
    expect(cache.size).toBeLessThan(4);
  });

  it("counts an answer's size once when overlapping calls miss the same key", async () => {
    const cache = new DemoResultCache();
    const day = new Date("2026-12-13T10:00:00Z");
    const answer = { content: [{ type: "text", text: "x".repeat(300) }] };
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const run = vi.fn(async () => { await gate; return answer; });
    const both = Promise.all([cache.get("a", {}, run, day), cache.get("a", {}, run, day)]);
    release();
    await both;
    expect(run).toHaveBeenCalledTimes(2);
    expect(cache.size).toBe(1);

    const single = new DemoResultCache();
    await single.get("a", {}, async () => answer, day);
    expect(cache.totalBytes).toBe(single.totalBytes);
  });

  it("adds the notice to a tool error in a JSON answer too, and leaves other answers alone", async () => {
    const error = { jsonrpc: "2.0", id: 1, result: { isError: true, content: [{ type: "text", text: "bad" }] } };
    const ok = { jsonrpc: "2.0", id: 2, result: { content: [{ type: "text", text: "fine" }] } };
    const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
    const rewritten = await (await addNoticeToToolErrors(json(error))).json();
    expect(rewritten.result.content.map((c: { text: string }) => c.text)).toEqual(["bad", SAMPLE_NOTICE]);
    expect(await (await addNoticeToToolErrors(json(ok))).json()).toEqual(ok);
  });

  it("leaves answers other than JSON or SSE as they are, and tool errors gain the notice once", async () => {
    const plain = new Response("hi", { headers: { "content-type": "text/plain" } });
    expect(await (await addNoticeToToolErrors(plain)).text()).toBe("hi");

    const error = { jsonrpc: "2.0", id: 1, result: { isError: true, content: [{ type: "text", text: "bad" }] } };
    const sse = new Response(`event: message\ndata: ${JSON.stringify(error)}\n\n`, { headers: { "content-type": "text/event-stream" } });
    const rewritten = await readResult(await addNoticeToToolErrors(sse));
    expect(rewritten.result.content.map((c: { text: string }) => c.text)).toEqual(["bad", SAMPLE_NOTICE]);
  });
});

describe("demo deploy config", () => {
  const demoToml = read("wrangler.demo.toml");
  const buttonToml = read("wrangler.toml");

  it("deploys the demo entry as its own Worker, with no storage, schedule, vars or secrets", () => {
    expect(demoToml).toMatch(/^main = "src\/worker\/demo\/index\.ts"$/m);
    expect(demoToml).toMatch(/^name = "ynab-mcp-demo"$/m);
    expect(demoToml).not.toMatch(/kv_namespaces|d1_databases|triggers|crons|^\[vars\]/m);
    expect(demoToml).toContain("nodejs_compat_do_not_populate_process_env");
  });

  it("keeps the Deploy to Cloudflare button on the real Worker", () => {
    expect(buttonToml).toMatch(/^main = "src\/worker\/index\.ts"$/m);
    expect(buttonToml).not.toContain("demo");
  });

  it("never loads the real Worker's sign-in, token or settings code", () => {
    for (const file of ["index.ts", "handler.ts", "server.ts", "page.ts"]) {
      const source = read(`src/worker/demo/${file}`);
      const imports = [...source.matchAll(/from "([^"]+)"/g)].map((match) => match[1]);
      for (const path of imports) {
        expect(path, `${file} imports ${path}`).not.toMatch(/^\.\.\/(index|mcp|env|access|github-handler|nag|autobudget)/);
      }
      expect(source).not.toMatch(/\benv\.YNAB_|GITHUB_CLIENT|ynab\.API\(/);
    }
  });
});
