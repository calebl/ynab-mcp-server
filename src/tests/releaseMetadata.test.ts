import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The MCP registry entry (server.json) and the Claude Desktop extension manifest
// (mcpb/manifest.json) repeat facts from package.json. A release bumps
// package.json, so these checks catch a version or name left behind.
const readJson = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));

const pkg = readJson("package.json");
const server = readJson("server.json");
const manifest = readJson("mcpb/manifest.json");
const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");

describe("MCP registry metadata (server.json)", () => {
  const npmPackage = server.packages.find((p: { registryType: string }) => p.registryType === "npm");

  it("uses the name package.json declares as mcpName", () => {
    expect(pkg.mcpName).toBe("io.github.calebl/ynab-mcp-server");
    expect(server.name).toBe(pkg.mcpName);
  });

  it("describes the npm package at the package.json version", () => {
    expect(server.version).toBe(pkg.version);
    expect(npmPackage).toBeDefined();
    expect(npmPackage.identifier).toBe(pkg.name);
    expect(npmPackage.version).toBe(pkg.version);
    expect(npmPackage.transport).toEqual({ type: "stdio" });
  });

  it("keeps the description within the registry's 100 characters", () => {
    expect(server.description.length).toBeGreaterThan(0);
    expect(server.description.length).toBeLessThanOrEqual(100);
  });

  it("marks the YNAB token as a required secret", () => {
    const token = npmPackage.environmentVariables.find((v: { name: string }) => v.name === "YNAB_API_TOKEN");
    expect(token).toMatchObject({ isRequired: true, isSecret: true });
  });

  it("only lists environment variables the README documents", () => {
    for (const { name } of npmPackage.environmentVariables) {
      expect(readme, `${name} is not in the README's environment table`).toContain(`\`${name}\``);
    }
  });
});

describe("Claude Desktop extension manifest (mcpb/manifest.json)", () => {
  it("matches package.json's name and version", () => {
    expect(manifest.name).toBe(pkg.name);
    expect(manifest.version).toBe(pkg.version);
  });

  it("starts the stdio entry point that the build produces", () => {
    expect(manifest.server.entry_point).toBe("dist/index.js");
    expect(manifest.server.mcp_config.args).toEqual(["${__dirname}/dist/index.js"]);
  });

  it("stores the token as a required, sensitive setting", () => {
    expect(manifest.user_config.ynab_api_token).toMatchObject({ type: "string", sensitive: true, required: true });
    expect(manifest.server.mcp_config.env.YNAB_API_TOKEN).toBe("${user_config.ynab_api_token}");
  });

  it("defaults to read-only, as the server does", () => {
    expect(manifest.user_config.read_only).toMatchObject({ type: "boolean", default: true });
    expect(manifest.server.mcp_config.env.YNAB_READ_ONLY).toBe("${user_config.read_only}");
  });

  it("gives every optional setting a default, so no ${user_config.*} placeholder reaches the server", () => {
    // Claude Desktop leaves a placeholder as literal text when an optional value is unset and has no default.
    for (const [key, option] of Object.entries<{ required?: boolean; default?: unknown }>(manifest.user_config)) {
      if (!option.required) expect(option.default, `${key} needs a default`).toBeDefined();
    }
  });

  it("only passes environment variables the registry entry also describes", () => {
    const described = new Set(server.packages[0].environmentVariables.map((v: { name: string }) => v.name));
    for (const name of Object.keys(manifest.server.mcp_config.env)) expect(described).toContain(name);
  });
});
