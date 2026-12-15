import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * .github/workflows/welcome.yml comments on a person's first issue and first
 * pull request. These checks run its inline script against a fake GitHub
 * client, and keep the workflow from gaining a checkout, an unpinned action or
 * wider permissions.
 */

const workflow = readFileSync(new URL("../../.github/workflows/welcome.yml", import.meta.url), "utf8");

/** The `script: |` block scalar, with its indentation removed. */
function inlineScript(text: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => /^\s+script: \|\s*$/.test(line));
  expect(start).toBeGreaterThan(-1);
  const body: string[] = [];
  let indent: number | undefined;
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") {
      body.push("");
      continue;
    }
    const width = line.length - line.trimStart().length;
    indent ??= width;
    if (width < indent) break;
    body.push(line.slice(indent));
  }
  return body.join("\n");
}

type Item = { number: number; pull_request?: object };

async function run({
  event,
  number = 7,
  user = { login: "newcomer", type: "User" },
  pages = [[]],
}: {
  event: "issues" | "pull_request_target";
  number?: number;
  user?: { login: string; type: string };
  pages?: Item[][];
}) {
  const current: Item = event === "pull_request_target" ? { number, pull_request: {} } : { number };
  const createComment = vi.fn().mockResolvedValue({});
  const listForRepo = vi.fn();
  const iterator = vi.fn(async function* (_route: unknown, _params: unknown) {
    // GitHub lists the new item too, on whichever page it falls.
    const withCurrent = pages.map((page, i) => (i === 0 ? [current, ...page] : page));
    for (const data of withCurrent) yield { data };
  });
  const github = { rest: { issues: { listForRepo, createComment } }, paginate: { iterator } };
  const item = { number, user };
  const context = {
    eventName: event,
    repo: { owner: "calebl", repo: "ynab-mcp-server" },
    payload: event === "pull_request_target" ? { pull_request: item } : { issue: item },
  };
  const core = { info: vi.fn() };
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  await new AsyncFunction("github", "context", "core", inlineScript(workflow))(github, context, core);
  return { createComment, iterator, listForRepo };
}

describe("welcome workflow script", () => {
  it("welcomes a first issue, with the star line, and asks the list for that person's items", async () => {
    const { createComment, iterator, listForRepo } = await run({ event: "issues" });
    expect(iterator).toHaveBeenCalledWith(listForRepo, {
      owner: "calebl",
      repo: "ynab-mcp-server",
      creator: "newcomer",
      state: "all",
      per_page: 100,
    });
    expect(createComment).toHaveBeenCalledTimes(1);
    const { issue_number, body } = createComment.mock.calls[0][0];
    expect(issue_number).toBe(7);
    expect(body).toContain("Thanks for opening your first issue here, @newcomer!");
    expect(body).toContain("never paste a YNAB token");
    expect(body).toContain("a star on GitHub helps other YNAB users find it.");
  });

  it("welcomes a first pull request with what happens next", async () => {
    const { createComment } = await run({ event: "pull_request_target", number: 12 });
    const { issue_number, body } = createComment.mock.calls[0][0];
    expect(issue_number).toBe(12);
    expect(body).toContain("Thanks for your first pull request here, @newcomer, and welcome!");
    expect(body).toContain("Node.js 22, 24 and 26");
    expect(body).toContain("Greptile");
    expect(body).toContain("https://github.com/calebl/ynab-mcp-server/blob/main/CONTRIBUTING.md");
    expect(body).toContain("a star on GitHub helps other YNAB users find it.");
  });

  it("stays quiet on a second issue", async () => {
    const { createComment } = await run({ event: "issues", pages: [[{ number: 3 }]] });
    expect(createComment).not.toHaveBeenCalled();
  });

  it("stays quiet on a second pull request, also when the earlier one is on a later page", async () => {
    const { createComment } = await run({
      event: "pull_request_target",
      pages: [[{ number: 5 }], [{ number: 2, pull_request: {} }]],
    });
    expect(createComment).not.toHaveBeenCalled();
  });

  it("still welcomes the first one when a newer one of the same kind is already listed", async () => {
    const firstIssue = await run({ event: "issues", pages: [[{ number: 9 }]] });
    expect(firstIssue.createComment).toHaveBeenCalledTimes(1);
    const firstPr = await run({
      event: "pull_request_target",
      number: 12,
      pages: [[], [{ number: 13, pull_request: {} }]],
    });
    expect(firstPr.createComment).toHaveBeenCalledTimes(1);
    const secondIssue = await run({ event: "issues", number: 9, pages: [[{ number: 7 }]] });
    expect(secondIssue.createComment).not.toHaveBeenCalled();
  });

  it("counts issues and pull requests apart", async () => {
    const firstIssue = await run({ event: "issues", pages: [[{ number: 2, pull_request: {} }]] });
    expect(firstIssue.createComment).toHaveBeenCalledTimes(1);
    const firstPr = await run({ event: "pull_request_target", pages: [[{ number: 2 }]] });
    expect(firstPr.createComment).toHaveBeenCalledTimes(1);
  });

  it("skips bots, without listing anything", async () => {
    for (const user of [
      { login: "dependabot[bot]", type: "Bot" },
      { login: "renovate[bot]", type: "User" },
    ]) {
      const { createComment, iterator } = await run({ event: "pull_request_target", user });
      expect(iterator).not.toHaveBeenCalled();
      expect(createComment).not.toHaveBeenCalled();
    }
  });
});

describe("welcome workflow safety", () => {
  it("never checks out or runs the pull request's code", () => {
    expect(workflow).not.toMatch(/actions\/checkout/);
    expect(workflow).not.toMatch(/^\s+run:/m);
    expect(workflow).not.toMatch(/github\.event\.pull_request\.head/);
  });

  it("puts no expression inside the script", () => {
    expect(inlineScript(workflow)).not.toContain("${{");
  });

  it("pins every action to a full commit", () => {
    const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) expect(ref).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
  });

  it("asks for no permission but issue and pull request writes", () => {
    expect(workflow).toMatch(/^permissions: \{\}$/m);
    const granted = [...workflow.matchAll(/^\s+([a-z-]+): (read|write)$/gm)].map((m) => `${m[1]}: ${m[2]}`);
    expect(granted).toEqual(["issues: write", "pull-requests: write"]);
  });

  it("runs only when an issue or pull request is opened, and skips bots and members", () => {
    expect(workflow).toMatch(/issues:\n\s+types: \[opened\]/);
    expect(workflow).toMatch(/pull_request_target:\n\s+types: \[opened\]/);
    expect(workflow).toContain("!= 'Bot'");
    expect(workflow).toContain(`'["OWNER","MEMBER","COLLABORATOR"]'`);
  });
});
