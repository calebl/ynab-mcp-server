import { afterEach, describe, expect, it, vi } from "vitest";

import type { HttpServerOptions } from "../httpServer.js";
import { REPOSITORY_URL, showStarLine, STAR_LINE } from "../starLine.js";

// What the stdio entry hands the MCP SDK: anything here can reach the model.
const toModel: unknown[] = [];
let connected = 0;

vi.mock("@modelcontextprotocol/sdk/server/mcp.js", () => ({
  McpServer: class {
    constructor(info: unknown, options?: unknown) {
      toModel.push(info, options);
    }
    registerTool(name: string, config: unknown) {
      toModel.push(name, config);
    }
    registerPrompt(name: string, config: unknown) {
      toModel.push(name, config);
    }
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
vi.mock("../httpServer.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../httpServer.js")>();
  return {
    ...actual,
    createHttpServer: (_options: HttpServerOptions) => ({
      listen: (_port: number, _host: string, onListening: () => void) => onListening(),
      close: () => {},
    }),
  };
});

const argv = process.argv;

/** Loads an entry fresh with these arguments and env; returns what it wrote to stdout and to stderr. */
async function runEntry(entry: "../index.js" | "../http.js", args: string[], env: Record<string, string | undefined>) {
  toModel.length = 0;
  connected = 0;
  process.argv = [argv[0], entry, ...args];
  for (const key of ["YNAB_SAMPLE_DATA", "YNAB_PLAN_ID", "YNAB_API_TOKEN", "YNAB_READ_ONLY", "YNAB_MCP_HOST", "YNAB_HIDE_STAR_LINE"]) {
    vi.stubEnv(key, undefined);
  }
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.resetModules();
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  await import(entry);
  if (entry === "../index.js") await vi.waitFor(() => expect(connected).toBe(1));
  // The stdio entry logs after connect resolves; let that settle.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return {
    stdout: write.mock.calls.map((call) => String(call[0])).join(""),
    stderr: error.mock.calls.map((call) => call.map(String).join(" ")),
  };
}

afterEach(() => {
  process.argv = argv;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("star line", () => {
  it("is one line that points at the repository", () => {
    expect(STAR_LINE).not.toContain("\n");
    expect(STAR_LINE).toContain(REPOSITORY_URL);
    expect(REPOSITORY_URL).toBe("https://github.com/calebl/ynab-mcp-server");
  });

  it.each([
    [undefined, true],
    ["", true],
    ["false", true],
    ["no", true],
    ["true", false],
    [" TRUE ", false],
    ["1", false],
    ["yes", false],
    ["on", false],
  ])("YNAB_HIDE_STAR_LINE=%j shows it: %s", (value, shown) => {
    expect(showStarLine({ YNAB_HIDE_STAR_LINE: value })).toBe(shown);
  });
});

describe("stdio entry's star line", () => {
  it.each([
    ["with a token", [], { YNAB_API_TOKEN: "a-token" }],
    ["with a token and write tools", [], { YNAB_API_TOKEN: "a-token", YNAB_READ_ONLY: "false" }],
    ["in sample mode", ["--sample"], {}],
  ])("is written once to stderr, last, and never to stdout or the model, %s", async (_label, args, env) => {
    const { stdout, stderr } = await runEntry("../index.js", args, env);
    expect(stdout).toBe("");
    expect(stderr.filter((line) => line === STAR_LINE)).toHaveLength(1);
    expect(stderr.at(-1)).toBe(STAR_LINE);
    const seenByModel = JSON.stringify(toModel);
    expect(seenByModel).not.toContain(STAR_LINE);
    expect(seenByModel).not.toContain(REPOSITORY_URL);
  });

  it("is left out while the token is missing, so that message stands alone", async () => {
    const { stdout, stderr } = await runEntry("../index.js", [], {});
    expect(stdout).toBe("");
    expect(stderr.join("\n")).toContain("YNAB API Token is not set");
    expect(stderr).not.toContain(STAR_LINE);
  });

  it.each([[[]], [["--sample"]]])("is left out with YNAB_HIDE_STAR_LINE=true (%j)", async (args) => {
    const { stdout, stderr } = await runEntry("../index.js", args, { YNAB_API_TOKEN: "a-token", YNAB_HIDE_STAR_LINE: "true" });
    expect(stdout).toBe("");
    expect(stderr.length).toBeGreaterThan(0);
    expect(stderr).not.toContain(STAR_LINE);
  });
});

describe("HTTP entry's star line", () => {
  it.each([
    ["read-only", { YNAB_API_TOKEN: "a-token" }],
    ["read-only on an open address", { YNAB_API_TOKEN: "a-token", YNAB_MCP_HOST: "0.0.0.0" }],
    ["with write tools on loopback", { YNAB_API_TOKEN: "a-token", YNAB_READ_ONLY: "false" }],
  ])("is written once to stderr, last, and never to stdout, %s", async (_label, env) => {
    const { stdout, stderr } = await runEntry("../http.js", [], env);
    expect(stdout).toBe("");
    expect(stderr.filter((line) => line === STAR_LINE)).toHaveLength(1);
    expect(stderr.at(-1)).toBe(STAR_LINE);
  });

  it("is left out after the warning about write tools on an open address", async () => {
    const { stderr } = await runEntry("../http.js", [], {
      YNAB_API_TOKEN: "a-token",
      YNAB_READ_ONLY: "false",
      YNAB_MCP_HOST: "0.0.0.0",
    });
    expect(stderr.join("\n")).toContain("Warning");
    expect(stderr).not.toContain(STAR_LINE);
  });

  it("is left out with YNAB_HIDE_STAR_LINE=true", async () => {
    const { stderr } = await runEntry("../http.js", [], { YNAB_API_TOKEN: "a-token", YNAB_HIDE_STAR_LINE: "on" });
    expect(stderr.length).toBeGreaterThan(0);
    expect(stderr).not.toContain(STAR_LINE);
  });
});
