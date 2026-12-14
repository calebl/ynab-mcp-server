import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AddressInfo } from "node:net";
import * as ynab from "ynab";

import { createHttpServer } from "../httpServer.js";
import { parseMonth, prompts, registerPrompts } from "../prompts.js";
import { registerAll, tools } from "../registry.js";
import { todayUtc } from "../tools/dates.js";
import { McpApiHandler } from "../worker/mcp.js";
import type { WorkerEnv } from "../worker/env.js";
import { account, category, fakeApis, groups, month, PLAN_ID, scheduled, txn } from "./stubs/ynab-api.js";

const TODAY = "2026-12-13";
const NAMES = ["monthly-review", "overspending-check", "subscription-audit", "cash-flow-check", "spending-trends"];

/** Every `Call <tool> with <json>.` step in a prompt's text, in order. */
function toolCalls(text: string) {
  return [...text.matchAll(/Call (ynab_[a-z_]+)(?: with (\{.*?\}))?(?:, plus the "planId" from step 1)?\./g)].map((match) => ({
    name: match[1],
    args: match[2] ? JSON.parse(match[2]) as Record<string, unknown> : {},
  }));
}

/** A v1 SDK server with the tools and prompts, and a client connected to it in memory. */
async function connect(api: ynab.API = new ynab.API("test-token"), readOnly = true) {
  const server = new McpServer({ name: "ynab-mcp-server", version: "test" });
  registerAll(server, api, { readOnly });
  registerPrompts(server, { today: () => TODAY });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(clientTransport);
  return { client, server };
}

async function promptText(client: Client, name: string, args: Record<string, string> = {}) {
  const result = await client.getPrompt({ name, arguments: args });
  expect(result.messages).toHaveLength(1);
  expect(result.messages[0].role).toBe("user");
  const content = result.messages[0].content;
  if (content.type !== "text") throw new Error("expected text");
  return content.text;
}

describe("parseMonth", () => {
  it.each([
    [undefined, "2026-12-01"],
    ["", "2026-12-01"],
    ["current", "2026-12-01"],
    ["This month", "2026-12-01"],
    ["last month", "2026-11-01"],
    ["previous", "2026-11-01"],
    ["2026-07", "2026-07-01"],
    ["2026-07-19", "2026-07-01"],
    ["November", "2026-11-01"],
    ["nov", "2026-11-01"],
    ["Sept", "2026-09-01"],
    ["December", "2026-12-01"],
    ["march 2025", "2025-03-01"],
    ["Mar. 2025", "2025-03-01"],
    ["October, 2024", "2024-10-01"],
  ])("reads %j as %s", (value, expected) => {
    expect(parseMonth(value, TODAY)).toBe(expected);
  });

  it("takes a month name with no year as its latest occurrence so far", () => {
    expect(parseMonth("December", "2026-11-30")).toBe("2025-12-01");
    expect(parseMonth("january", "2027-01-02")).toBe("2027-01-01");
  });

  it("rolls the year back for last month in January", () => {
    expect(parseMonth("last month", "2027-01-05")).toBe("2026-12-01");
  });

  it.each(["2026-13", "2026-00-01", "ma", "someday", "next month", "11/2026", "2026-1"])("rejects %j", (value) => {
    expect(parseMonth(value, TODAY)).toBeNull();
  });
});

describe("check-up prompts", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("lists every check-up with optional, described arguments", async () => {
    const { client } = await connect();
    const { prompts: listed } = await client.listPrompts();
    expect(listed.map((prompt) => prompt.name)).toEqual(NAMES);
    for (const prompt of listed) {
      expect(prompt.title).toBeTruthy();
      expect(prompt.description).toBeTruthy();
      expect(prompt.arguments?.length).toBeGreaterThan(0);
      for (const argument of prompt.arguments ?? []) {
        expect(argument.required).toBe(false);
        expect(argument.description).toBeTruthy();
      }
    }
    expect(listed.find((prompt) => prompt.name === "cash-flow-check")?.arguments?.map((a) => a.name)).toEqual(["days", "account", "plan"]);
  });

  it("only ever names read-only tools that the server registers", async () => {
    const readTools = new Set(tools.filter((tool) => !tool.writes && !tool.requiresAiCategorization).map((tool) => tool.module.name));
    const variants: Array<Record<string, string>> = [
      {},
      { plan: PLAN_ID },
      { plan: "Household" },
      { account: "Checking", plan: "Household" },
      { account: "8c2b4b4e-1f0a-4c55-9b7e-5a8d3f1e2a10" },
    ];
    for (const prompt of prompts) {
      for (const args of variants) {
        const known = Object.fromEntries(Object.entries(args).filter(([key]) => key in prompt.argsSchema));
        const text = prompt.text(known, TODAY);
        const named = [...text.matchAll(/ynab_[a-z_]+/g)].map((match) => match[0]);
        expect(named.length).toBeGreaterThan(0);
        for (const name of named) expect(readTools, `${prompt.name} names ${name}`).toContain(name);
        expect(text).toMatch(/Don't call any tool that creates, changes or deletes anything in YNAB/);
      }
    }
  });

  it("works the month's dates out for the monthly review", async () => {
    const { client } = await connect();
    const past = await promptText(client, "monthly-review", { month: "October 2026" });
    expect(past).toContain("for October 2026 (2026-10-01 to 2026-10-31)");
    expect(toolCalls(past)).toEqual([
      { name: "ynab_plan_summary", args: { month: "2026-10-01", budgetVsActuals: true } },
      { name: "ynab_spending_by_category", args: { sinceDate: "2026-10-01", untilDate: "2026-10-31", limit: 10 } },
      { name: "ynab_spending_by_payee", args: { sinceDate: "2026-10-01", untilDate: "2026-10-31", limit: 5 } },
    ]);

    const current = await promptText(client, "monthly-review");
    expect(current).toContain("for December 2026 (2026-12-01 to 2026-12-13, the month so far)");
    expect(toolCalls(current)[1].args).toMatchObject({ sinceDate: "2026-12-01", untilDate: "2026-12-13" });
  });

  it("passes a plan id straight to every call", async () => {
    const { client } = await connect();
    const text = await promptText(client, "overspending-check", { plan: PLAN_ID, month: "last month" });
    expect(text).not.toContain("ynab_list_plans.");
    expect(toolCalls(text)).toEqual([
      { name: "ynab_plan_summary", args: { planId: PLAN_ID, month: "2026-11-01", budgetVsActuals: true } },
    ]);
  });

  it("looks a plan name up first, quoting it safely", async () => {
    const { client } = await connect();
    const text = await promptText(client, "subscription-audit", { plan: 'Our "Home"\nbudget' });
    expect(text).toContain('1. Call ynab_list_plans. Take the id of the plan whose name best matches "Our \\"Home\\"\\nbudget"');
    expect(toolCalls(text).map((call) => call.name)).toEqual(["ynab_list_plans", "ynab_detect_recurring", "ynab_list_scheduled_transactions"]);
    expect(text).toContain('2. Call ynab_detect_recurring with {}, plus the "planId" from step 1.');
  });

  it("looks an account name up before the forecast, and passes an account id as is", async () => {
    const { client } = await connect();
    const named = await promptText(client, "cash-flow-check", { account: "checking", days: "45" });
    expect(named).toContain("for the next 45 days in my \"checking\" account");
    expect(named).toMatch(/1\. Call ynab_list_accounts with \{\}\. Take the id of the open account whose name best matches "checking"/);
    expect(toolCalls(named).slice(1)).toEqual([
      { name: "ynab_balance_forecast", args: { days: 45, limit: 100 } },
      { name: "ynab_cash_flow", args: { months: 4 } },
    ]);

    const id = "8c2b4b4e-1f0a-4c55-9b7e-5a8d3f1e2a10";
    const byId = await promptText(client, "cash-flow-check", { account: id });
    expect(toolCalls(byId)[0]).toEqual({ name: "ynab_balance_forecast", args: { days: 30, limit: 100, accountIds: [id] } });
  });

  it("treats a blank optional count as its default, as a form with empty fields sends it", async () => {
    const { client } = await connect();
    const forecast = await promptText(client, "cash-flow-check", { days: "" });
    expect(forecast).toContain('next 30 days');
    const trends = await promptText(client, "spending-trends", { months: " " });
    expect(trends).toContain('last 6 months');
  });

  it("covers the number of months asked for in the trends", async () => {
    const { client } = await connect();
    const text = await promptText(client, "spending-trends", { months: "12" });
    expect(toolCalls(text)).toEqual([
      { name: "ynab_spending_by_category", args: { monthly: true, months: 12, limit: 15 } },
    ]);
  });

  it.each([
    ["monthly-review", { month: "someday" }, /month like 2026-11/],
    ["monthly-review", { month: `${Number(todayUtc().slice(0, 4)) + 1}-01` }, /no later than the current month/],
    ["cash-flow-check", { days: "0" }, /1 to 365/],
    ["cash-flow-check", { days: "a week" }, /1 to 365/],
    ["spending-trends", { months: "1" }, /3 to 24/],
    ["spending-trends", { months: "2" }, /3 to 24/],
  ])("refuses %s with %j", async (name, args, message) => {
    const { client } = await connect();
    await expect(client.getPrompt({ name, arguments: args })).rejects.toThrow(message);
  });

  it("gives tool arguments that every step's tool accepts, on a sample plan", async () => {
    const groceries = category({ name: "Groceries", budgeted: 400_000, activity: -462_300, balance: -62_300 });
    const dining = category({ name: "Dining Out", budgeted: 150_000, activity: -60_000, balance: 90_000 });
    const tv = category({ name: "Subscriptions", budgeted: 20_000, activity: -15_990, balance: 4_010 });
    const transactions = ["2026-08-05", "2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"].flatMap((date) => [
      txn({ date, amount: -15_990, payee_id: "p-tv", payee_name: "StreamFlix", category_id: tv.id, category_name: "Subscriptions", approved: true }),
      txn({ date, amount: -95_000, payee_id: "p-food", payee_name: "Green Grocer", category_id: groceries.id, category_name: "Groceries", approved: true }),
    ]);
    const plan = fakeApis({
      accounts: [account({ balance: 1_250_000 })],
      categoryGroups: groups([groceries, dining, tv]),
      month: month({ month: "2026-11-01", income: 3_000_000, budgeted: 570_000, activity: -537_290, categories: [groceries, dining, tv] }),
      nextMonth: month({ month: "2026-12-01", categories: [groceries, dining, tv] }),
      scheduled: [scheduled({ date_next: "2026-12-20", amount: -1_400_000, payee_name: "Landlord" })],
      transactions,
    });
    // The stub serves single months only; cash flow also reads the month list.
    const months = [month({ month: "2026-10-01", income: 3_000_000, activity: -2_600_000 }), plan.state.month];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) =>
      new URL(String(input)).pathname === `/v1/plans/${PLAN_ID}/months`
        ? new Response(JSON.stringify({ data: { months, server_knowledge: 1 } }), { headers: { "content-type": "application/json" } })
        : plan.fetch(input, init));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("YNAB_API_TOKEN", "test-token");

    const { client } = await connect(new ynab.API("test-token"));
    const runs: Array<[string, Record<string, string>]> = [
      ["monthly-review", { month: "2026-11", plan: PLAN_ID }],
      ["overspending-check", { month: "November", plan: PLAN_ID }],
      ["subscription-audit", { plan: PLAN_ID }],
      ["cash-flow-check", { plan: PLAN_ID, days: "60" }],
      ["spending-trends", { plan: PLAN_ID, months: "3" }],
    ];
    for (const [name, args] of runs) {
      const calls = toolCalls(await promptText(client, name, args));
      expect(calls.length).toBeGreaterThan(0);
      for (const call of calls) {
        const result = await client.callTool({ name: call.name, arguments: call.args });
        const text = (result.content as Array<{ text: string }>)[0].text;
        expect(result.isError, `${name}: ${call.name} ${text}`).toBeFalsy();
        // The registry turns a { success: false } reply into isError; check
        // the reply itself too, so the test holds if that wrapping changes.
        expect(JSON.parse(text), `${name}: ${call.name} ${text}`).not.toMatchObject({ success: false });
      }
    }
    vi.unstubAllEnvs();
  });
});

describe("check-up prompts on the streamable HTTP server", () => {
  it("lists and expands them, read-only mode included", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const server = createHttpServer({ api: new ynab.API("test-token"), version: "test", readOnly: true });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as AddressInfo;
      const client = new Client({ name: "test", version: "1" });
      await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
      expect((await client.listPrompts()).prompts.map((prompt) => prompt.name)).toEqual(NAMES);
      const text = await promptText(client, "spending-trends");
      expect(toolCalls(text)[0].name).toBe("ynab_spending_by_category");
      await client.close();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      vi.restoreAllMocks();
    }
  });
});

describe("check-up prompts on the Worker", () => {
  const env: WorkerEnv = {
    YNAB_API_TOKEN: "test-token",
    GITHUB_CLIENT_ID: "id",
    GITHUB_CLIENT_SECRET: "secret",
    ALLOWED_GITHUB_LOGIN: "someone",
  };

  async function call(body: unknown) {
    const response = await McpApiHandler.fetch(new Request("https://example.com/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify(body),
    }), env);
    const text = await response.text();
    const dataLine = text.split("\n").find((line) => line.startsWith("data:"));
    return JSON.parse(dataLine ? dataLine.slice(5).trim() : text);
  }

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("advertises prompts and lists the same check-ups", async () => {
    const init = await call({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } },
    });
    expect(init.result.capabilities.prompts).toBeDefined();

    const listed = await call({ jsonrpc: "2.0", id: 2, method: "prompts/list" });
    expect(listed.result.prompts.map((prompt: { name: string }) => prompt.name)).toEqual(NAMES);
  });

  it("expands a prompt with its arguments", async () => {
    const result = await call({
      jsonrpc: "2.0",
      id: 3,
      method: "prompts/get",
      params: { name: "overspending-check", arguments: { month: "2026-10", plan: PLAN_ID } },
    });
    const text = result.result.messages[0].content.text as string;
    expect(toolCalls(text)).toEqual([
      { name: "ynab_plan_summary", args: { planId: PLAN_ID, month: "2026-10-01", budgetVsActuals: true } },
    ]);
  });
});
