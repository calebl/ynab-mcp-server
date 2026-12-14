import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cliAction, unknownFlags, usage } from "../cli.js";

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };

const serverInfos: unknown[] = [];
const registered: string[] = [];
let connected = 0;

vi.mock("@modelcontextprotocol/sdk/server/mcp.js", () => ({
  McpServer: class {
    constructor(info: unknown) {
      serverInfos.push(info);
    }
    registerTool(name: string) {
      registered.push(name);
    }
    registerPrompt() {}
    async connect() {
      connected++;
    }
  },
}));
vi.mock("@modelcontextprotocol/sdk/server/stdio.js", () => ({
  StdioServerTransport: class {
    async send() {}
  },
}));

const argv = process.argv;

/** Loads the stdio entry fresh with these arguments; returns what it wrote to stdout. */
async function runStdioEntry(args: string[]) {
  serverInfos.length = 0;
  registered.length = 0;
  connected = 0;
  process.argv = [argv[0], "index.js", ...args];
  vi.stubEnv("YNAB_SAMPLE_DATA", undefined);
  // Sample mode rewrites these two; stubbing them lets afterEach put them back.
  vi.stubEnv("YNAB_PLAN_ID", undefined);
  if (process.env.YNAB_API_TOKEN === undefined) vi.stubEnv("YNAB_API_TOKEN", undefined);
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await import("../index.js");
  return write.mock.calls.map((call) => String(call[0])).join("");
}

afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("cliAction", () => {
  it.each([
    [[], "serve"],
    [["--sample"], "serve"],
    [["--samples"], "serve"],
    [["--help"], "help"],
    [["-h"], "help"],
    [["--sample", "--help"], "help"],
    [["--version"], "version"],
    [["-v"], "version"],
    [["--version", "--help"], "help"],
  ])("reads %j as %s", (args, action) => {
    expect(cliAction(args)).toBe(action);
  });
});

describe("unknownFlags", () => {
  it("names options the server doesn't take, and nothing else", () => {
    expect(unknownFlags(["--sample", "-h", "--help", "-v", "--version"])).toEqual([]);
    expect(unknownFlags(["--samples", "--sample", "-x", "plain"])).toEqual(["--samples", "-x"]);
  });
});

describe("usage", () => {
  const text = usage("1.2.3");

  it("names the version, the flags and the settings the README documents for the stdio server", () => {
    expect(text).toContain("ynab-mcp-server 1.2.3");
    for (const word of [
      "--sample",
      "--help",
      "--version",
      "YNAB_API_TOKEN",
      "YNAB_PLAN_ID",
      "YNAB_READ_ONLY",
      "YNAB_SAMPLE_DATA",
      "TYPESAFE_API_KEY",
      "YNAB_AI_CATEGORIZATION",
      "YNAB_AI_TYPICAL_PAYEES",
    ]) {
      expect(text).toContain(word);
    }
  });

  it("says where a token comes from and how to try it without one", () => {
    expect(text).toContain("Account Settings → Developer Settings → New Token");
    expect(text).toContain("npx -y ynab-mcp-server --sample");
    expect(text).toContain("not affiliated with YNAB");
  });

  it("names only settings the README's configuration table lists", () => {
    const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
    const named = text.match(/\b[A-Z][A-Z0-9_]*_[A-Z0-9_]+\b/g) ?? [];
    expect(named.length).toBeGreaterThan(0);
    for (const name of named) expect(readme, name).toContain(`| \`${name}\``);
  });
});

describe("stdio entry's command line", () => {
  it.each([["--help"], ["-h"], ["--sample", "--help"]])("prints usage for %s and starts no server", async (...args) => {
    const out = await runStdioEntry(args);
    expect(out).toBe(usage(pkg.version));
    expect(serverInfos).toHaveLength(0);
    expect(registered).toHaveLength(0);
    expect(connected).toBe(0);
  });

  it.each([["--version"], ["-v"]])("prints the package version for %s and starts no server", async (flag) => {
    const out = await runStdioEntry([flag]);
    expect(out).toBe(`${pkg.version}\n`);
    expect(serverInfos).toHaveLength(0);
    expect(connected).toBe(0);
  });

  it.each([[[]], [["--sample"]]])("starts the server and writes nothing to stdout with %j", async (args) => {
    vi.stubEnv("YNAB_API_TOKEN", "a-token");
    const out = await runStdioEntry(args);
    expect(out).toBe("");
    expect(serverInfos).toEqual([{ name: "ynab-mcp-server", version: pkg.version }]);
    expect(registered).toContain("ynab_list_plans");
    await vi.waitFor(() => expect(connected).toBe(1));
    expect(console.error).not.toHaveBeenCalledWith(expect.stringContaining("Unknown option"));
  });

  it("warns on stderr about an unknown option and still starts the server", async () => {
    vi.stubEnv("YNAB_API_TOKEN", "a-token");
    const out = await runStdioEntry(["--samples"]);
    expect(out).toBe("");
    expect(console.error).toHaveBeenCalledWith(
      "Unknown option --samples, ignored (ynab-mcp-server --help lists the options)",
    );
    await vi.waitFor(() => expect(connected).toBe(1));
  });
});
