import { afterEach, describe, expect, it, vi } from "vitest";

import { tools } from "../registry.js";
import { MISSING_TOKEN_MESSAGE, SAMPLE_INSTRUCTIONS, SAMPLE_NOTICE } from "../sample/notice.js";
import { SAMPLE_PLAN_ID } from "../sample/constants.js";

const registered = new Map<string, (input: any) => Promise<any>>();
const serverOptions: unknown[] = [];

vi.mock("@modelcontextprotocol/sdk/server/mcp.js", () => ({
  McpServer: class {
    constructor(_info: unknown, options?: unknown) {
      serverOptions.push(options);
    }
    registerTool(name: string, _config: unknown, callback: (input: any) => Promise<any>) {
      registered.set(name, callback);
    }
    registerPrompt() {}
    async connect() {}
  },
}));
vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: class {
    async send() {}
  },
}));

const argv = process.argv;

/** Loads the stdio entry fresh under the current env and argv. */
async function loadStdioEntry(args: string[] = []) {
  registered.clear();
  serverOptions.length = 0;
  process.argv = [argv[0], "index.js", ...args];
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  await import("../index.js");
}

const writeTools = tools.filter((t) => t.writes).map((t) => t.module.name);

afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("stdio entry in sample mode", () => {
  it.each([
    ["the --sample flag", ["--sample"], undefined],
    ["YNAB_SAMPLE_DATA=true", [], "true"],
  ])("serves the sample plan with %s, ignoring a configured token and plan", async (_label, args, envValue) => {
    vi.stubEnv("YNAB_SAMPLE_DATA", envValue);
    vi.stubEnv("YNAB_API_TOKEN", "a-real-token");
    vi.stubEnv("YNAB_PLAN_ID", "11111111-2222-3333-4444-555555555555");
    vi.stubEnv("YNAB_READ_ONLY", undefined);
    const networkFetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network used"));
    await loadStdioEntry(args);

    expect(serverOptions[0]).toEqual({ instructions: SAMPLE_INSTRUCTIONS });
    expect(process.env.YNAB_PLAN_ID).toBe(SAMPLE_PLAN_ID);
    expect(process.env.YNAB_API_TOKEN).not.toBe("a-real-token");
    for (const name of writeTools) expect([...registered.keys()]).toContain(name);

    const plans = await registered.get("ynab_list_plans")!({});
    expect(JSON.parse(plans.content[0].text).map((p: any) => p.id)).toEqual([SAMPLE_PLAN_ID]);
    expect(plans.content.at(-1).text).toBe(SAMPLE_NOTICE);

    const write = await registered.get("ynab_create_transaction")!({});
    expect(write.isError).toBe(true);
    expect(networkFetch).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(console.error).toHaveBeenCalledWith(expect.stringContaining("made-up sample data")),
    );
  });

  it("passes no instructions and stays as before when sample mode is off", async () => {
    vi.stubEnv("YNAB_SAMPLE_DATA", undefined);
    vi.stubEnv("YNAB_READ_ONLY", undefined);
    vi.stubEnv("YNAB_API_TOKEN", "a-real-token");
    vi.stubEnv("YNAB_PLAN_ID", "11111111-2222-3333-4444-555555555555");
    await loadStdioEntry();
    expect(serverOptions[0]).toBeUndefined();
    expect(process.env.YNAB_API_TOKEN).toBe("a-real-token");
    expect(process.env.YNAB_PLAN_ID).toBe("11111111-2222-3333-4444-555555555555");
    for (const name of writeTools) expect([...registered.keys()]).not.toContain(name);
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith("YNAB MCP server running on stdio (read-only)"));
    expect(console.error).not.toHaveBeenCalledWith(MISSING_TOKEN_MESSAGE);
    const plans = await registered.get("ynab_list_plans")!({});
    expect(JSON.stringify(plans)).not.toContain("--sample");
  });
});

describe("stdio entry without a YNAB token", () => {
  it.each([undefined, "", "  "])("points to --sample when YNAB_API_TOKEN is %j, at start and from every tool", async (token) => {
    vi.stubEnv("YNAB_SAMPLE_DATA", undefined);
    vi.stubEnv("YNAB_READ_ONLY", undefined);
    vi.stubEnv("YNAB_API_TOKEN", token);
    vi.stubEnv("YNAB_PLAN_ID", "11111111-2222-3333-4444-555555555555");
    const networkFetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network used"));
    await loadStdioEntry();

    expect(MISSING_TOKEN_MESSAGE).toMatch(/^YNAB API Token is not set\. .*--sample/);
    // ...and says where a token for their own budget comes from.
    expect(MISSING_TOKEN_MESSAGE).toContain("YNAB_API_TOKEN");
    expect(MISSING_TOKEN_MESSAGE).toContain("Personal Access Token (in YNAB, Account Settings → Developer Settings → New Token)");
    for (const name of ["ynab_list_plans", "ynab_list_accounts", "ynab_detect_recurring"]) {
      const result = await registered.get(name)!({});
      expect(result.isError, name).toBe(true);
      expect(JSON.parse(result.content[0].text).error, name).toBe(MISSING_TOKEN_MESSAGE);
    }
    expect(networkFetch).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(console.error).toHaveBeenCalledWith(MISSING_TOKEN_MESSAGE));
    expect(console.error).toHaveBeenCalledWith("YNAB MCP server running on stdio (read-only)");
  });
});
