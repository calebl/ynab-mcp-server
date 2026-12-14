import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEMO_VERSION } from "../worker/demo/server.js";

// The MCP registry entry (server.json), the Claude Desktop extension manifest
// (mcpb/manifest.json) and the Claude Code plugin repeat facts from package.json.
// A release bumps package.json, so these checks catch a version or name left behind.
const readJson = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));

const pkg = readJson("package.json");
const server = readJson("server.json");
const manifest = readJson("mcpb/manifest.json");
const marketplace = readJson(".claude-plugin/marketplace.json");
const plugin = readJson("plugins/ynab-mcp-server/.claude-plugin/plugin.json");
const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
const workerMcp = readFileSync(new URL("../worker/mcp.ts", import.meta.url), "utf8");
const pluginReadme = readFileSync(new URL("../../plugins/ynab-mcp-server/README.md", import.meta.url), "utf8");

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

  it("allows the same Node.js versions as package.json", () => {
    expect(manifest.compatibility.runtimes.node).toBe(pkg.engines.node);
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

describe("Workers' reported versions", () => {
  // The stdio server reads package.json; the Workers can't, so a release bumps them by hand (RELEASING.md).
  it("reports the package.json version from the Worker", () => {
    expect(workerMcp).toMatch(/name: "ynab-mcp-server",\s*version: "([^"]+)"/);
    expect(workerMcp.match(/name: "ynab-mcp-server",\s*version: "([^"]+)"/)![1]).toBe(pkg.version);
  });

  it("reports the package.json version from the public demo Worker", () => {
    expect(DEMO_VERSION).toBe(pkg.version);
  });
});

describe("Claude Code plugin (.claude-plugin/marketplace.json and plugins/ynab-mcp-server)", () => {
  const entry = marketplace.plugins.find((p: { name: string }) => p.name === plugin.name);
  const server = plugin.mcpServers.ynab;

  it("lists the plugin in the repository's marketplace, by the install id the README gives", () => {
    expect(entry).toMatchObject({ name: pkg.name, source: "./plugins/ynab-mcp-server" });
    expect(readme).toContain(`/plugin install ${entry.name}@${marketplace.name}`);
    expect(pluginReadme).toContain(`/plugin install ${entry.name}@${marketplace.name}`);
    expect(pluginReadme).toContain(`claude plugin install ${entry.name}@${marketplace.name}`);
  });

  it("is named after the package", () => {
    expect(plugin.name).toBe(pkg.name);
  });

  it("starts the published npm package at an exact version, never a local build", () => {
    // Anthropic's plugin directory refuses a launcher pinned to a range or `@latest`.
    expect(server.command).toBe("npx");
    expect(server.args).toEqual(["-y", `${pkg.name}@${plugin.version}`]);
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("never pins a version ahead of package.json", () => {
    // The pin moves only after npm serves the release (RELEASING.md, step 4).
    // The plugin pin is always a plain x.y.z; package.json may carry a prerelease such as
    // 0.13.0-rc.1, which comes before 0.13.0.
    const [core, pre] = pkg.version.split("-");
    const [a, b] = [plugin.version.split(".").map(Number), core.split(".").map(Number)];
    const cmp = a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || (pre ? 1 : 0);
    expect(cmp, `plugin ${plugin.version} is ahead of package.json ${pkg.version}`).toBeLessThanOrEqual(0);
  });

  it("names the pinned version in both READMEs", () => {
    expect(readme).toContain(`npx -y ${pkg.name}@${plugin.version}`);
    expect(pluginReadme).toContain(`npx -y ${pkg.name}@${plugin.version}`);
  });

  it("asks for the token as a required, masked setting and passes it only to the server", () => {
    // Sensitive options go to Claude Code's credential store, never settings.json.
    expect(plugin.userConfig.ynab_api_token).toMatchObject({ type: "string", required: true, sensitive: true });
    expect(plugin.userConfig.ynab_api_token.default).toBeUndefined();
    expect(server.env).toEqual({ YNAB_API_TOKEN: "${user_config.ynab_api_token}" });
  });

  it("says it is not affiliated with YNAB", () => {
    expect(plugin.description).toMatch(/not affiliated with or endorsed by YNAB/);
    expect(marketplace.description).toMatch(/Not affiliated with or endorsed by YNAB/);
  });
});
