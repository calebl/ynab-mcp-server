# ynab-mcp-server plugin for Claude Code

This folder is the Claude Code plugin for
[ynab-mcp-server](https://github.com/calebl/ynab-mcp-server), an open-source
MCP server that lets Claude read your YNAB plan: balances, spending, recurring
charges, cash flow and forecasts. It is read-only unless you opt in.

The plugin holds no code. It starts the published npm package with `npx`,
pinned to an exact version (`npx -y ynab-mcp-server@0.13.2`). Each release
moves the pin and the plugin's version; see [Update](#update) to get it.
The server talks only to the YNAB API (`api.ynab.com`), with your token; `npx`
fetches the package from the npm registry the first time it runs.

## Install

Inside Claude Code:

```text
/plugin marketplace add calebl/ynab-mcp-server
/plugin install ynab-mcp-server@ynab-mcp-server
```

Claude Code then asks for your YNAB Personal Access Token (YNAB → Account
Settings → Developer Settings → New Token), masks it as you type, and keeps it
in its credential store, not in a settings file. The plugin runs the server
with `npx`, so you also need [Node.js](https://nodejs.org) 22 or 24+. Then ask
*"What are my YNAB plans?"* to check it is connected.

From a shell, the same two steps are
`claude plugin marketplace add calebl/ynab-mcp-server` and
`claude plugin install ynab-mcp-server@ynab-mcp-server`; then set the token with
`/plugin configure ynab-mcp-server@ynab-mcp-server` inside Claude Code. Until
the token is set, the server can't read your plan: if it starts without one,
every tool answers that the token is not set and says where to get one.

Optional settings such as `YNAB_PLAN_ID` (a default plan) and
`YNAB_READ_ONLY=false` (turns on the tools that change your plan) are read from
the environment Claude Code starts in; see
[Configuration](https://github.com/calebl/ynab-mcp-server#configuration).

## Update

Claude Code doesn't update this plugin by itself. Auto-update is off by default
for marketplaces outside Anthropic's own, so you stay on the version you
installed until you update. Either:

- Inside Claude Code, run `/plugin`, open the **Marketplaces** tab, select
  `ynab-mcp-server`, and choose **Update marketplace**. That refreshes the
  listing and updates the plugin. Run `/reload-plugins`, or start a new
  session, to load it.
- From a shell, run `claude plugin marketplace update ynab-mcp-server`, then
  `claude plugin update ynab-mcp-server@ynab-mcp-server`.

To get each release automatically, select the marketplace in the same
**Marketplaces** tab and turn auto-update on.

If this plugin saves you time, a
[star on GitHub](https://github.com/calebl/ynab-mcp-server) helps other YNAB
users find it.

Not affiliated with or endorsed by YNAB. YNAB and You Need A Budget are
registered trademarks of YNAB.
