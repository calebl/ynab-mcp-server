import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * A YNAB_API_TOKEN is most often kept in a local .env file. These checks ask
 * git itself whether a path is ignored, so a token file in a checkout can't be
 * committed by accident while the tracked example files stay tracked.
 */

const root = fileURLToPath(new URL("../..", import.meta.url));

function isIgnored(path: string): boolean {
  try {
    execFileSync("git", ["check-ignore", "--quiet", "--no-index", path], {
      cwd: root,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

describe(".gitignore", () => {
  it.each([".env", ".env.local", ".env.production", ".envrc", ".dev.vars"])(
    "ignores %s",
    (path) => {
      expect(isIgnored(path)).toBe(true);
    },
  );

  it.each([".dev.vars.example", "wrangler.example.jsonc"])(
    "keeps %s tracked",
    (path) => {
      expect(isIgnored(path)).toBe(false);
    },
  );
});
