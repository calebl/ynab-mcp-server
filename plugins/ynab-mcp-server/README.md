# ynab-mcp-server plugin for Claude Code

This folder is the Claude Code plugin for
[ynab-mcp-server](https://github.com/calebl/ynab-mcp-server), an open-source
MCP server that lets Claude read your YNAB plan: balances, spending, recurring
charges, cash flow and forecasts. It is read-only unless you opt in.

The plugin holds no code. It starts the published npm package with `npx`,
pinned to an exact version (`npx -y ynab-mcp-server@0.12.0`). Each release
moves the pin and the plugin's version, and Claude Code then offers the update.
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
in its credential store, not in a settings file. Nothing else is needed: ask
*"What are my YNAB plans?"* to check it is connected.

From a shell, run the same two steps as `claude plugin marketplace add` and
`claude plugin install`, then set the token with
`/plugin configure ynab-mcp-server@ynab-mcp-server` inside Claude Code. Until
the token is set, the server doesn't start.

Optional settings such as `YNAB_PLAN_ID` (a default plan) and
`YNAB_READ_ONLY=false` (turns on the tools that change your plan) are read from
the environment Claude Code starts in; see
[Configuration](https://github.com/calebl/ynab-mcp-server#configuration).

Not affiliated with or endorsed by YNAB. YNAB and You Need A Budget are
registered trademarks of YNAB.
