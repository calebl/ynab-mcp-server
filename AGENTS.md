# AGENTS.md

This is the shared instructions file for coding agents working in this repository (CLAUDE.md points here).

## Development Commands

```bash
npm install          # Install dependencies
npm run build        # Compile TypeScript to ./dist
npm start            # Start the server
npm run watch        # Development build with file watching
npm run debug        # Debug with MCP inspector
npm test             # Run tests (watch mode)
npm run test:run     # Run tests once
npm run typecheck    # Typecheck both node and Worker targets
npm run dev:worker   # Run the Cloudflare Worker locally
npm run deploy       # Deploy the Worker
npm run test:watch   # Run tests with file watching
npm run test:coverage # Run tests with coverage report
```

## Git Best Practices

ALWAYS use conventional commits format (Refer to https://www.conventionalcommits.org/en/v1.0.0/) when creating git commit messages.

Put temporary probes, scratch tests and generated output under `/tmp` or a gitignored directory, and make sure `git status` is clean of them before reporting work done.

## Architecture Overview

This is a **Model Context Protocol (MCP) server** that provides AI tools for interacting with YNAB (You Need A Budget) plans. Built with `@modelcontextprotocol/sdk`.

### Core Structure
- **Tool registry**: `src/registry.ts` - the single list of tools, shared by all four entry points below
- **stdio entry**: `src/index.ts` - local server for Claude Code / Claude Desktop
- **HTTP entry**: `src/http.ts` (server in `src/httpServer.ts`) - stateless streamable HTTP for self-hosting behind a proxy or gateway; no auth of its own, so it refuses foreign `Origin` (and foreign `Host` on loopback) against DNS rebinding
- **Worker entry**: `src/worker/` - Cloudflare Worker serving the same tools over HTTP behind GitHub OAuth or Cloudflare Access (see `DEPLOY.md`)
- **Public demo Worker**: `src/worker/demo/` with `wrangler.demo.toml` - the sample plan for anyone, no sign-in, no token, no outbound requests (see `docs/public-demo.md`); kept apart from the real Worker
- **Auto-budget service**: `src/worker/autobudget/` - Worker-only scheduled job and its MCP tools, with D1 schema in `migrations/` (see `DEPLOY.md`)
- **Tools**: `src/tools/*.ts` - Each tool is a separate module exporting `name`, `description`, `inputSchema`, and `execute` function
- **Prompts**: `src/prompts.ts` - the ready-made check-ups (`monthly-review` and others) served as MCP prompts by every entry point; they name only read tools
- **Sample mode**: `src/sample/` - `--sample` / `YNAB_SAMPLE_DATA=true` swap in a YNAB client that answers the API's GET routes from a made-up plan (`sampleApi.ts`, `samplePlan.ts`); write tools refuse, and the public demo Worker serves the same plan. A read tool that calls a route `sampleApi.ts` doesn't serve fails in sample mode
- **Tests**: `src/tests/*.test.ts` - Vitest tests for each tool

### Tool Module Pattern
Each tool in `src/tools/` exports:
- `name`: Tool identifier (snake_case)
- `description`: Tool description
- `inputSchema`: Zod schema object for input validation
- `execute(input, api)`: Async handler receiving input and YNAB API client; it returns JSON text, and on failure `toolError(getErrorMessage(error))` from `src/tools/errorUtils.ts`, which sets `isError: true`
- Amounts: the API works in milliunits; tools answer in the plan's currency with `toDollars`/`toMilliunits` and `getDecimalDigits` from `src/tools/money.ts`

Tools are listed in `src/registry.ts`; `registerAll` passes the shared YNAB `api` instance to each handler. The full template is in `.agents/skills/ynab-tool-development/SKILL.md`.

### Environment Variables

The user-facing configuration is owned by the environment-variable table in
`README.md` and the Worker-specific settings in `DEPLOY.md`.

The tool modules read `process.env` directly. The Worker has no ambient
environment, so `src/worker/mcp.ts` mirrors its bindings onto `process.env`
before building the server.

## Maintaining this file

Keep this file for knowledge useful to almost every future agent session in this project.
Do not repeat what the codebase already shows; point to the authoritative file or command instead.
Prefer rewriting or pruning existing entries over appending new ones.
When updating this file, preserve this bar for all agents and keep entries concise.
