import { afterEach, describe, expect, it, vi } from "vitest";

import type { HttpServerOptions } from "../httpServer.js";

const created: HttpServerOptions[] = [];

vi.mock("../httpServer.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../httpServer.js")>();
  return {
    ...actual,
    createHttpServer: (options: HttpServerOptions) => {
      created.push(options);
      return {
        listen: (_port: number, _host: string, onListening: () => void) => onListening(),
        close: () => {},
      };
    },
  };
});

/** Loads the HTTP entry fresh under the current env; returns its readOnly option and console output. */
async function loadHttpEntry(env: Record<string, string | undefined>) {
  created.length = 0;
  vi.stubEnv("YNAB_API_TOKEN", "test-token");
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.resetModules();
  await import("../http.js");
  return {
    readOnly: created[0]?.readOnly,
    output: error.mock.calls.map((args) => String(args[0])).join("\n"),
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("HTTP entry", () => {
  it.each([undefined, "", "true", "TRUE", " true ", "no"])("serves read-only when YNAB_READ_ONLY is %j", async (value) => {
    const { readOnly, output } = await loadHttpEntry({ YNAB_READ_ONLY: value, YNAB_MCP_HOST: "0.0.0.0" });
    expect(readOnly).toBe(true);
    expect(output).toContain("(read-only)");
    expect(output).not.toContain("Warning");
  });

  it.each(["false", " false "])("serves write tools when YNAB_READ_ONLY is %j", async (value) => {
    const { readOnly, output } = await loadHttpEntry({ YNAB_READ_ONLY: value });
    expect(readOnly).toBe(false);
    expect(output).not.toContain("(read-only)");
    expect(output).not.toContain("Warning");
  });

  it.each([
    ["YNAB_SAMPLE_DATA=true", { YNAB_SAMPLE_DATA: "true" }, []],
    ["--sample", {}, ["--sample"]],
  ])("refuses to start in sample mode (%s), which only the stdio server serves", async (_label, env, args) => {
    const argv = process.argv;
    process.argv = [argv[0], "http.js", ...args];
    const exit = vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
    try {
      await expect(loadHttpEntry(env)).rejects.toThrow("exit 1");
    } finally {
      process.argv = argv;
    }
    expect(exit).toHaveBeenCalledWith(1);
    expect(created).toHaveLength(0);
    expect(vi.mocked(console.error).mock.calls.join("\n")).toContain("only for the stdio server");
  });

  it.each([undefined, ""])("refuses to start when YNAB_API_TOKEN is %j, and points to the stdio server's sample mode", async (token) => {
    const exit = vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
    await expect(loadHttpEntry({ YNAB_API_TOKEN: token })).rejects.toThrow("exit 1");
    expect(exit).toHaveBeenCalledWith(1);
    expect(created).toHaveLength(0);
    const output = vi.mocked(console.error).mock.calls.join("\n");
    expect(output).toContain("YNAB_API_TOKEN is not set; refusing to start");
    expect(output).toContain("npx -y ynab-mcp-server --sample");
    expect(output).toContain("Account Settings → Developer Settings → New Token");
  });

  it("warns when write tools are enabled on a non-loopback address", async () => {
    const { readOnly, output } = await loadHttpEntry({ YNAB_READ_ONLY: "false", YNAB_MCP_HOST: "0.0.0.0" });
    expect(readOnly).toBe(false);
    expect(output).toContain("Warning: listening on 0.0.0.0 with write tools enabled and no authentication.");
    expect(output).toContain("unset YNAB_READ_ONLY to serve read-only");
  });
});
