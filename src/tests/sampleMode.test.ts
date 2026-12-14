import { afterEach, describe, expect, it, vi } from "vitest";
import * as ynab from "ynab";

import { registerAll, tools, type ToolRegistrar } from "../registry.js";
import { isSampleMode, MISSING_TOKEN_MESSAGE, SAMPLE_INSTRUCTIONS, SAMPLE_NOTICE, SAMPLE_WRITE_TOOL_NOTE, sampleWriteRefusal } from "../sample/notice.js";
import { createSampleFetch, SAMPLE_API_BASE, SAMPLE_TOKEN, SampleYnabApi } from "../sample/sampleApi.js";
import { buildSamplePlan, SAMPLE_PLAN_ID, SAMPLE_PLAN_NAME } from "../sample/samplePlan.js";

interface RegisteredTool {
  config: Record<string, any>;
  callback: (input: any) => Promise<any>;
}

function register(api: ynab.API, options?: Parameters<typeof registerAll>[2]) {
  const registered = new Map<string, RegisteredTool>();
  const server: ToolRegistrar = {
    registerTool(name, config, callback) {
      registered.set(name, { config, callback });
    },
  };
  registerAll(server, api, options);
  return registered;
}

const firstJson = (result: any) => JSON.parse(result.content[0].text);
const lastText = (result: any) => result.content[result.content.length - 1].text;

/** Minimal arguments for each read tool, beyond the plan, which sample mode fills in. */
const READ_TOOL_ARGS: Record<string, Record<string, unknown>> = {
  ynab_get_transactions: { sinceDate: "2026-01-01" },
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("isSampleMode", () => {
  it("is off by default", () => {
    expect(isSampleMode([], {})).toBe(false);
    expect(isSampleMode(["--other"], { YNAB_API_TOKEN: "x" })).toBe(false);
  });

  it("turns on with the --sample flag", () => {
    expect(isSampleMode(["--sample"], {})).toBe(true);
  });

  it.each(["1", "true", "TRUE", " yes ", "on"])("turns on with YNAB_SAMPLE_DATA=%j", (value) => {
    expect(isSampleMode([], { YNAB_SAMPLE_DATA: value })).toBe(true);
  });

  it.each(["", "0", "false", "no", "off", "sample"])("stays off with YNAB_SAMPLE_DATA=%j", (value) => {
    expect(isSampleMode([], { YNAB_SAMPLE_DATA: value })).toBe(false);
  });
});

describe("sample plan", () => {
  const today = new Date(Date.UTC(2026, 11, 13));

  it("is the same for the same day and moves with the day", () => {
    expect(buildSamplePlan(today)).toEqual(buildSamplePlan(today));
    const later = buildSamplePlan(new Date(Date.UTC(2027, 2, 1)));
    expect(later.months[later.months.length - 1].month).toBe("2027-03-01");
    expect(later.transactions.every((t) => t.date <= "2027-03-01")).toBe(true);
  });

  it("names itself as made-up data", () => {
    const plan = buildSamplePlan(today);
    expect(plan.plan.name).toBe(SAMPLE_PLAN_NAME);
    expect(SAMPLE_PLAN_NAME).toMatch(/made-up/);
  });

  it("gives every category in a month its group, and payees for every transaction", () => {
    const plan = buildSamplePlan(today);
    const payeeIds = new Set(plan.payees.map((payee) => payee.id));
    for (const transaction of plan.transactions) expect(payeeIds.has(transaction.payee_id)).toBe(true);
    for (const month of plan.months) {
      expect(month.categories.length).toBeGreaterThan(10);
      for (const category of month.categories) expect(category.category_group_name).toBeTruthy();
      expect(month.to_be_budgeted).toBeGreaterThanOrEqual(0);
    }
  });

  it("adds up the way YNAB does: the accounts hold Ready to Assign plus every category's balance", () => {
    // Any day of the year, the month's last day and a January included.
    for (const day of [today, new Date(Date.UTC(2026, 11, 31)), new Date(Date.UTC(2027, 0, 1)), new Date(Date.UTC(2027, 5, 15))]) {
      const plan = buildSamplePlan(day);
      const current = plan.months[plan.months.length - 1];
      const inAccounts = plan.accounts.reduce((sum, account) => sum + (account.balance as number), 0);
      const inCategories = current.categories.reduce((sum, category) => sum + category.balance, 0);
      expect(current.categories.find((category) => category.id === "cat-rta")?.balance).toBe(current.to_be_budgeted);
      expect(inAccounts, day.toISOString()).toBe(inCategories);
      // The cash accounts hold at least what the categories hold, and every balance is whole cents.
      const cash = plan.accounts.filter((account) => account.type !== "creditCard").reduce((sum, account) => sum + (account.balance as number), 0);
      expect(cash).toBeGreaterThanOrEqual(inCategories);
      for (const account of plan.accounts) {
        expect(Math.abs((account.balance as number) % 10)).toBe(0);
        expect(account.cleared_balance).toBe(account.balance);
      }
    }
  });
});

describe("sample fetch", () => {
  const fetchSample = createSampleFetch(() => new Date(Date.UTC(2026, 11, 13, 15)));
  const get = async (path: string) => {
    const response = await fetchSample(`${SAMPLE_API_BASE}${path}`);
    return { status: response.status, body: await response.json() };
  };

  it("serves the plan list with the sample plan only", async () => {
    const { status, body } = await get("/plans");
    expect(status).toBe(200);
    expect(body.data.plans.map((p: any) => p.id)).toEqual([SAMPLE_PLAN_ID]);
  });

  it.each([SAMPLE_PLAN_ID, "last-used", "default"])("answers to plan id %s", async (planId) => {
    const { status, body } = await get(`/plans/${planId}/accounts`);
    expect(status).toBe(200);
    expect(body.data.accounts.length).toBe(3);
  });

  it("refuses another plan id", async () => {
    const { status, body } = await get("/plans/11111111-2222-3333-4444-555555555555/accounts");
    expect(status).toBe(404);
    expect(body.error.detail).toContain(SAMPLE_PLAN_NAME);
  });

  it("filters transactions as the API does", async () => {
    const since = await get(`/plans/${SAMPLE_PLAN_ID}/transactions?since_date=2026-12-01&until_date=2026-12-10`);
    expect(since.body.data.transactions.length).toBeGreaterThan(0);
    for (const t of since.body.data.transactions) {
      expect(t.date >= "2026-12-01" && t.date <= "2026-12-10").toBe(true);
    }
    const uncategorized = await get(`/plans/${SAMPLE_PLAN_ID}/transactions?type=uncategorized`);
    expect(uncategorized.body.data.transactions.map((t: any) => t.payee_name)).toEqual(["Hardware Haven"]);
    const unapproved = await get(`/plans/${SAMPLE_PLAN_ID}/transactions?type=unapproved`);
    expect(unapproved.body.data.transactions.every((t: any) => t.approved === false)).toBe(true);
  });

  it("serves a month's categories, and 'current' as the latest month", async () => {
    const { body } = await get(`/plans/${SAMPLE_PLAN_ID}/months/current`);
    expect(body.data.month.month).toBe("2026-12-01");
    expect(body.data.month.categories.some((c: any) => c.name === "Groceries")).toBe(true);
    expect((await get(`/plans/${SAMPLE_PLAN_ID}/months/2026-11-15`)).body.data.month.month).toBe("2026-11-01");
    expect((await get(`/plans/${SAMPLE_PLAN_ID}/months/1999-01-01`)).status).toBe(404);
  });

  it("refuses every write as read-only", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      const response = await fetchSample(`${SAMPLE_API_BASE}/plans/${SAMPLE_PLAN_ID}/transactions`, { method, body: "{}" });
      expect(response.status).toBe(403);
      expect((await response.json()).error.detail).toMatch(/read-only/);
    }
  });

  it("answers a malformed path with not found instead of throwing", async () => {
    expect((await get("/plans/%E0%A4%A/accounts")).status).toBe(404);
    expect((await get(`/plans/${SAMPLE_PLAN_ID}/accounts/%E0%A4%A`)).status).toBe(404);
    expect((await get(`/plans/${SAMPLE_PLAN_ID}/money_movements`)).status).toBe(404);
  });

  it("never fetches another host", async () => {
    await expect(fetchSample("https://api.ynab.com/v1/plans")).rejects.toThrow(/refused/);
  });
});

describe("sample mode tools", () => {
  it("answers every read tool from the sample plan without touching the network, each with the notice", async () => {
    vi.stubEnv("YNAB_PLAN_ID", SAMPLE_PLAN_ID);
    vi.stubEnv("YNAB_API_TOKEN", SAMPLE_TOKEN);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const networkFetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network used"));
    const registered = register(new SampleYnabApi(), { sampleData: true });

    for (const tool of tools.filter((t) => !t.writes && !t.requiresAiCategorization)) {
      const result = await registered.get(tool.module.name)!.callback(READ_TOOL_ARGS[tool.module.name] ?? {});
      expect(result.isError, `${tool.module.name}: ${result.content[0].text}`).toBeFalsy();
      expect(lastText(result)).toBe(SAMPLE_NOTICE);
    }
    expect(networkFetch).not.toHaveBeenCalled();
  });

  it("lists the write tools, and each refuses without calling the API", async () => {
    const api = new SampleYnabApi(vi.fn(async () => {
      throw new Error("the API was called");
    }));
    const registered = register(api, { sampleData: true });

    for (const tool of tools.filter((t) => t.writes)) {
      const entry = registered.get(tool.module.name);
      expect(entry, tool.module.name).toBeDefined();
      const result = await entry!.callback({});
      expect(result.isError).toBe(true);
      expect(firstJson(result)).toMatchObject({ success: false, sample_data: true });
      expect(firstJson(result).error).toContain("made-up sample plan");
      expect(lastText(result)).toBe(SAMPLE_NOTICE);
    }
  });

  it("says on each write tool, and in its instructions, that changes aren't on offer", () => {
    expect(SAMPLE_INSTRUCTIONS).toContain("don't offer to create, edit, schedule, move, approve or delete anything");
    const sample = register(new SampleYnabApi(), { sampleData: true });
    const normal = register(new SampleYnabApi(), { readOnly: false });
    for (const tool of tools.filter((t) => !t.requiresAiCategorization)) {
      const { description } = sample.get(tool.module.name)!.config;
      if (tool.writes) expect(description, tool.module.name).toBe(`${SAMPLE_WRITE_TOOL_NOTE} ${tool.module.description}`);
      else expect(description, tool.module.name).toBe(tool.module.description);
      expect(normal.get(tool.module.name)!.config.description, tool.module.name).toBe(tool.module.description);
    }
  });

  it("advertises every tool as read-only, since none can change anything", () => {
    const registered = register(new SampleYnabApi(), { sampleData: true });
    for (const [name, { config }] of registered) {
      expect(config.annotations.readOnlyHint, name).toBe(true);
      expect(config.annotations.destructiveHint, name).toBe(false);
    }
    const normal = register(new SampleYnabApi());
    expect(normal.get("ynab_delete_transaction")!.config.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it("leaves out AI categorization, which would send data to an outside service", () => {
    vi.stubEnv("YNAB_AI_CATEGORIZATION", "true");
    vi.stubEnv("TYPESAFE_API_KEY", "test-key");
    expect(register(new SampleYnabApi(), { sampleData: true }).has("ynab_suggest_categories")).toBe(false);
    expect(register(new SampleYnabApi()).has("ynab_suggest_categories")).toBe(true);
  });

  it("changes nothing when sample mode is off", async () => {
    vi.stubEnv("YNAB_API_TOKEN", "a-real-token");
    const getPlans = vi.fn(async () => ({ data: { plans: [], default_plan: null } }));
    const registered = register({ plans: { getPlans } } as unknown as ynab.API, { readOnly: true });
    expect(tools.filter((t) => t.writes).some((t) => registered.has(t.module.name))).toBe(false);

    const result = await registered.get("ynab_list_plans")!.callback({});
    expect(getPlans).toHaveBeenCalledTimes(1);
    expect(result.content).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain("Sample data");
  });

  it("answers every tool with the missing-token error, naming --sample, without calling the API, when there is no token", async () => {
    const api = new SampleYnabApi(vi.fn(async () => {
      throw new Error("the API was called");
    }));
    const registered = register(api, { readOnly: false, missingTokenError: MISSING_TOKEN_MESSAGE });
    expect(MISSING_TOKEN_MESSAGE).toContain("--sample");
    for (const [name, { callback }] of registered) {
      const result = await callback({});
      expect(result.isError, name).toBe(true);
      expect(firstJson(result), name).toEqual({ success: false, error: MISSING_TOKEN_MESSAGE });
    }
  });

  it("keeps the refusal short and names how to use a real plan", () => {
    const { error } = firstJson(sampleWriteRefusal("ynab_create_transaction"));
    expect(error).toContain("YNAB_API_TOKEN");
    expect(error.length).toBeLessThan(300);
  });
});
