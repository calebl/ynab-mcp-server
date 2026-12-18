import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * A YNAB_API_TOKEN is most often kept in a local .env file. These checks ask
 * git itself whether a path is ignored, so a token file in a checkout can't be
 * committed by accident while the tracked example files stay tracked.
 *
 * They run in a throwaway repository holding only this repository's
 * .gitignore, with the global and system git settings turned off, so a
 * developer's own ignore rules can't change the result.
 */

const gitignore = fileURLToPath(new URL("../../.gitignore", import.meta.url));
let repo: string;

function git(args: string[]): void {
  execFileSync(
    "git",
    ["-c", `core.excludesFile=${join(repo, "no-global-excludes")}`, ...args],
    {
      cwd: repo,
      stdio: "ignore",
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: join(repo, "no-global-config"),
      },
    },
  );
}

function isIgnored(path: string): boolean {
  try {
    git(["check-ignore", "--quiet", "--no-index", path]);
    return true;
  } catch {
    return false;
  }
}

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "gitignore-test-"));
  git(["init", "--quiet"]);
  copyFileSync(gitignore, join(repo, ".gitignore"));
});

afterAll(() => {
  rmSync(repo, { recursive: true, force: true });
});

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
