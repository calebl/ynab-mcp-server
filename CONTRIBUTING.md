# Contributing

Thanks for helping. Outside contributors have written a good share of this
server's tools, and this page is what it takes to land a change. The
[vision](./VISION.md) says what the project is for and what it won't do.

For a new tool or a larger change, please
[open an issue](https://github.com/calebl/ynab-mcp-server/issues/new/choose)
first so we can agree on the scope. Small fixes and docs can go straight to a
pull request. Issues labelled
[`good first issue`](https://github.com/calebl/ynab-mcp-server/labels/good%20first%20issue)
are a good place to start.

Please report security problems privately, as [SECURITY.md](./SECURITY.md)
says, not in an issue.

## Set up

You need Node.js 22, or 24 and later (`.tool-versions` pins 24.6.0).

```bash
git clone https://github.com/<you>/ynab-mcp-server.git
cd ynab-mcp-server
npm install            # also builds dist/ through the prepare script
npm run build          # rebuild after a change
```

To try your checkout in an MCP client, point the client at the built file
instead of `npx`: `"command": "node"` with
`"args": ["/absolute/path/to/ynab-mcp-server/dist/index.js"]`, and
`YNAB_API_TOKEN` in its environment. `npm run debug` opens the MCP inspector
on the same build; set `YNAB_API_TOKEN` under its environment variables
before you connect. The server is read-only unless you set
`YNAB_READ_ONLY=false`; use a throwaway plan when you try write tools.

Never commit a YNAB token, and never paste one into an issue, a pull request
or a log. Keep local Worker secrets in `.dev.vars`; it is gitignored, as is a
local `wrangler.jsonc`.

## Test and typecheck

```bash
npm run test:run       # vitest, single run (npm test watches)
npm run typecheck      # both the Node and the Worker targets
```

There is no separate linter: `strict` TypeScript and the tests are the
checks. Tests live in `src/tests/` and mock the YNAB SDK, so they need no
token and no network. The typecheck covers `src/` but not `src/tests/`,
which vitest runs without checking types.

Every pull request into `main` runs the tests and the typecheck on Node.js 22, 24 and 26,
builds the Claude Desktop extension, and gets an automated code review. The
test jobs and the review must pass, and review conversations must be
resolved, before a pull request can be merged.

## What a good pull request looks like

- **One focused change.** Two unrelated fixes are two pull requests. They
  are reviewed and merged faster that way.
- **Branch from `main`**, and merge or rebase `main` in if it has moved on.
- **Tests that fail without the change.** For a bug, add the case that
  shows it. For a new option, cover each branch of it.
- **A line in [CHANGELOG.md](./CHANGELOG.md)** under `## [Unreleased]`, in
  the matching `Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` or
  `Security` section, written for someone who uses the server.
- **Docs that match.** If a tool's inputs or output change, update its row in
  the README's tool tables too.
- **[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)**
  for commit messages and the pull request title, for example
  `fix(tools): return ynab_get_transactions newest first`.

### Adding or changing a tool

Read [Adding a tool](./README.md#adding-a-tool) and the
[ynab-tool-development notes](./.agents/skills/ynab-tool-development/SKILL.md)
first. In short:

- Check whether the behaviour fits as an option on an existing tool. A few
  strong tools beat many overlapping ones. If you add a new tool, say in the
  pull request which existing tools you considered and why they didn't fit.
- Register it in `src/registry.ts`, with `writes: true` if it changes
  anything in YNAB. `YNAB_READ_ONLY` filters on that flag.
- Take and return plain currency amounts, never YNAB's milliunits. Convert
  with `src/tools/money.ts`, passing the plan's digits from
  `await getDecimalDigits(api, planId)` to `toDollars`, `roundAmount` and
  `formatAmount`: they default to two decimals, and some currencies use three.
- Mocked tests can't catch everything the real API does. Before you ask for
  review on a write tool, run it once against the real YNAB API, on a plan
  you can throw away rather than your own budget, and say so in the pull
  request.

## Coding agents

`AGENTS.md` (which `CLAUDE.md` points to) holds the instructions for coding
agents. A pull request written with an agent is welcome on the same terms as
any other: you have read the change, run the checks, and can answer
questions about it.

## Conduct

Everyone taking part is expected to follow the
[Code of Conduct](./CODE_OF_CONDUCT.md).

By contributing, you agree that your contribution is licensed under the
project's [MIT license](./LICENSE).
