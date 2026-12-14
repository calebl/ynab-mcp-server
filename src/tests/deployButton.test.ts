import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { GITHUB_SIGN_IN_SETTINGS } from "../worker/github-handler.js";

/**
 * The "Deploy to Cloudflare" button reads wrangler.toml for bindings and plain
 * variables, prompts for each secret named in .dev.vars.example, and shows the
 * descriptions under `cloudflare.bindings` in package.json. These checks keep
 * that setup in step with what the Worker needs before it allows a sign-in.
 */

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

/** Keys assigned in a dotenv or TOML file, ignoring comments and sections. */
function assignedKeys(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && !line.startsWith("["))
    .map((line) => /^([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1])
    .filter((key): key is string => Boolean(key));
}

describe("Deploy to Cloudflare button setup", () => {
  const toml = read("wrangler.toml");
  const devVars = read(".dev.vars.example");
  const packageJson = JSON.parse(read("package.json"));

  it("prompts for every secret GitHub sign-in needs, with no value filled in", () => {
    expect(assignedKeys(devVars)).toEqual([...GITHUB_SIGN_IN_SETTINGS]);
    for (const line of devVars.split("\n").filter((l) => /^[A-Z_]+=/.test(l))) {
      expect(line).toMatch(/^[A-Z_]+=$/);
    }
  });

  it("never sets a sign-in secret as a plain variable", () => {
    for (const name of GITHUB_SIGN_IN_SETTINGS) {
      expect(assignedKeys(toml)).not.toContain(name);
    }
  });

  it("deploys GitHub sign-in, not a half-configured Cloudflare Access", () => {
    expect(toml).not.toMatch(/^\s*CF_ACCESS_/m);
  });

  it("binds the OAuth KV namespace for Cloudflare to create", () => {
    expect(toml).toMatch(/\[\[kv_namespaces\]\]\s*\nbinding = "OAUTH_KV"/);
  });

  it("keeps write tools off by default", () => {
    expect(toml).toMatch(/^YNAB_READ_ONLY = "true"$/m);
  });

  it("serves the Worker entry", () => {
    expect(toml).toMatch(/^main = "src\/worker\/index\.ts"$/m);
  });

  it("describes each secret on the setup page", () => {
    const bindings = packageJson.cloudflare?.bindings ?? {};
    for (const name of GITHUB_SIGN_IN_SETTINGS) {
      expect(bindings[name]?.description, name).toBeTruthy();
    }
  });
});

describe("connector setup wording", () => {
  it("names Claude's current menu, Customize → Connectors, in every setup guide", () => {
    for (const path of ["DEPLOY.md", "docs/deploy-to-cloudflare.md", "docs/public-demo.md"]) {
      const text = read(path);
      expect(text, path).toContain("Customize → Connectors");
      expect(text, path).not.toContain("Settings → Connectors");
    }
  });
});
