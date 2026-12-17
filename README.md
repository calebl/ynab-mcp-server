# YNAB MCP Server

**Ask Claude, ChatGPT, Gemini or another AI assistant that speaks [MCP](https://modelcontextprotocol.io) about your [YNAB](https://ynab.com) budget in plain English, and let it make changes only when you say so.** The [ChatGPT and Gemini steps](./docs/chatgpt-and-gemini.md) are built from those apps' own docs, but [not yet tried end to end](./docs/chatgpt-and-gemini.md#what-this-page-was-checked-against) with a real account.

**Read-only by default.** It can't change your budget unless you set `YNAB_READ_ONLY=false`: until then, the 15 tools that write to YNAB aren't offered to the assistant at all.

**Your token stays where you put it.** Your YNAB token is kept in your app's MCP config or environment, the Claude Code plugin's or Desktop extension's settings, or a secret on your own Cloudflare Worker. The server sends it only to YNAB's API (`api.ynab.com`) and no tool returns it, so the server never shows it to the model ([FAQ](./docs/faq.md#where-is-my-ynab-token-kept-and-what-can-it-do)).

**Using YNAB with ChatGPT, Claude or Gemini?** YNAB runs its own hosted MCP server for those apps ([does YNAB have an AI assistant?](./docs/faq.md#does-ynab-have-an-ai-assistant)). This one is an independent, open-source MCP server that you run yourself, not YNAB's official server ([notice](#not-affiliated-with-ynab)). [How to use YNAB with Claude, ChatGPT, Gemini or another AI assistant](./docs/ynab-with-ai.md) compares the two and shows how to connect each app, and [Use YNAB with ChatGPT or Gemini](./docs/chatgpt-and-gemini.md) has the steps for those two.

No YNAB account? Try it on a made-up budget: `npx -y ynab-mcp-server --sample` ([how](#try-it-with-sample-data-no-ynab-account)).

[![npm version](https://img.shields.io/npm/v/ynab-mcp-server)](https://www.npmjs.com/package/ynab-mcp-server)
[![npm downloads](https://img.shields.io/npm/dm/ynab-mcp-server)](https://www.npmjs.com/package/ynab-mcp-server)
[![License: MIT](https://img.shields.io/github/license/calebl/ynab-mcp-server)](./LICENSE)
[![Tests](https://github.com/calebl/ynab-mcp-server/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/calebl/ynab-mcp-server/actions/workflows/test.yml)
[![GitHub stars](https://img.shields.io/github/stars/calebl/ynab-mcp-server?style=flat)](https://github.com/calebl/ynab-mcp-server/stargazers)

<p align="center"><img src="docs/demo/demo.gif" alt="The server answering four questions about a made-up YNAB plan: spending trends, recurring charges, a balance forecast and cash flow" width="720"></p>
<p align="center"><sub>The real server on a made-up sample plan, not anyone's budget. <a href="docs/demo/README.md">How the demo was made</a>.</sub></p>

## What you can ask

- "Which categories am I overspent in this month, and what's left in Ready to Assign?"
- "How much did I spend on dining out each month this year, and is it going up?"
- "What subscriptions and bills am I paying, and what do they cost me a year?"
- "Will my checking account dip below $500 in the next 30 days?"
- "Show me this week's uncategorized transactions."
- "Give me my 2026 budget year in review."
- With changes turned on: "Move $50 from Groceries to Dining Out" or "Add a $12.40 coffee at Blue Bottle on my Chase card."
- Or skip the typing: pick a ready-made check-up from the / menu in Claude Code or the + menu in Claude Desktop: Monthly review, Overspending check, Subscription audit, Cash-flow check or Spending trends.

A sample exchange, on the built-in made-up sample plan:

> **You:** What am I paying for on repeat?
>
> **Claude:** *(calls `ynab_detect_recurring`)* From the made-up sample plan: 9 active recurring charges, about $23,400 a year, most of it rent. Subscriptions come to $41.47 a month: StreamBox $15.49, Daily Ledger News $12, TuneWave Music $10.99 and CloudVault Storage $2.99. None of them is scheduled in YNAB, so they won't show in a forecast. PuzzleDaily ($4.99 a month) looks cancelled: its last charge was months ago.

## Try it with sample data, no YNAB account

No YNAB account or token? Add `--sample` and the server answers from a made-up
plan built into the package: about 13 months of paychecks, bills,
subscriptions and everyday spending, with dates that move with today. Nothing
is sent to YNAB. The tools that would change data are listed so you can see
them, but each one refuses, and every answer says the figures are made up.
You need [Node.js](https://nodejs.org) 22 or 24+ and version 0.13.0 or newer of
this package (`npx -y` fetches the newest).

**Claude Code**:

```bash
claude mcp add ynab-sample -s user -- npx -y ynab-mcp-server --sample
```

Then start a new Claude Code session: one that is already open doesn't load a newly added server.

**Claude Desktop**: open Settings → Developer → Edit Config, add this (or
just the `ynab-sample` entry, if you already have `mcpServers`), and restart Claude:

```json
{
  "mcpServers": {
    "ynab-sample": { "command": "npx", "args": ["-y", "ynab-mcp-server", "--sample"] }
  }
}
```

**Any other MCP client**: point your client at `npx -y ynab-mcp-server --sample`,
or set `YNAB_SAMPLE_DATA=true` in its environment. On its own in a terminal it
just waits for a client; `npx -y ynab-mcp-server --help` lists its options.

**claude.ai or ChatGPT on the web**: these take a remote server. Deploy this
project's [demo Worker](./docs/public-demo.md) to a free Cloudflare account of
your own: it serves the same made-up plan with no sign-in ([ChatGPT steps](./docs/chatgpt-and-gemini.md#try-it-in-chatgpt-on-sample-data)).
In ChatGPT that takes Pro, Business or Enterprise/Edu, as OpenAI's help center
says; on Free, Go or Plus, use `--sample` above. It is part of this
open-source project, not YNAB's own server.

Then ask *"What am I paying for on repeat?"* or pick **Monthly review** from
the / menu (Claude Code) or + menu (Claude Desktop).

**Switch to your own budget**: remove the sample server (`claude mcp remove
ynab-sample` in Claude Code, or delete its entry from the Desktop config) and
follow [Quick start](#quick-start) with your token. Sample mode ignores a token
while `--sample` is passed or `YNAB_SAMPLE_DATA` is set to `true`.

## Quick start

You need [Node.js](https://nodejs.org) 22 or 24+ and a YNAB
[Personal Access Token](https://api.ynab.com/#personal-access-tokens)
(YNAB → Account Settings → Developer Settings → New Token). Nothing to clone or build.

**Claude Code**, in one line:

```bash
claude mcp add ynab -s user -e YNAB_API_TOKEN=your-token -- npx -y ynab-mcp-server
```

Or as a **Claude Code plugin**, which asks for your token and keeps it in
Claude Code's credential store. Inside Claude Code:

```text
/plugin marketplace add calebl/ynab-mcp-server
/plugin install ynab-mcp-server@ynab-mcp-server
```

**Claude Desktop**: open Settings → Developer → Edit Config
(`claude_desktop_config.json`), add this, and restart Claude:

```json
{
  "mcpServers": {
    "ynab": {
      "command": "npx",
      "args": ["-y", "ynab-mcp-server"],
      "env": {
        "YNAB_API_TOKEN": "your-token"
      }
    }
  }
}
```

Or install it as a **Claude Desktop extension**, with no config file: download
`ynab-mcp-server-<version>.mcpb` from the
[latest release](https://github.com/calebl/ynab-mcp-server/releases/latest),
open it in Claude Desktop (double-click it, or Settings → Extensions), then
enter your token in the extension's settings. It starts read-only, like the
server.

0.13.1 has no `.mcpb`: the release was published before its bundle could be
attached. If the latest release lists none, use
[0.13.0's bundle](https://github.com/calebl/ynab-mcp-server/releases/download/0.13.0/ynab-mcp-server-0.13.0.mcpb),
which lacks 0.13.1's fixes (the `npx` setup above has them), or, on macOS or
Linux, build 0.13.1's yourself with Node.js 22:
`git clone --branch 0.13.1 https://github.com/calebl/ynab-mcp-server && cd ynab-mcp-server && npm ci && npm run pack:mcpb`
writes `build/ynab-mcp-server-0.13.1.mcpb`. (On Windows the build's `chmod`
step fails; use the `npx` setup above.)

<details>
<summary><b>Cursor, VS Code and other MCP clients</b></summary>

**Cursor**: put the same `mcpServers` block as Claude Desktop in
`~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project).

**VS Code** (Copilot): put the same `mcpServers` block in
`~/.copilot/mcp-config.json`, or in `.mcp.json` at the root of a workspace.
To keep the token out of the file, set `YNAB_API_TOKEN` in the environment
VS Code runs in and refer to it:

```json
{
  "mcpServers": {
    "ynab": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "ynab-mcp-server"],
      "env": { "YNAB_API_TOKEN": "${YNAB_API_TOKEN}" }
    }
  }
}
```

The older `.vscode/mcp.json` file, with a top-level `servers` key, still
works but VS Code now marks it deprecated.

**Any other client** that runs local (stdio) MCP servers: the command is
`npx -y ynab-mcp-server`, with `YNAB_API_TOKEN` in its environment.

</details>

Then ask your assistant *"What are my YNAB plans?"* to check it is connected.

**Optional settings**, in the same `env` block:

- `"YNAB_PLAN_ID": "your-plan-id"` sets a default plan. Without it the
  assistant finds your plans with `ynab_list_plans` and passes a plan ID itself.
- `"YNAB_READ_ONLY": "false"` turns on the 15 tools that change your plan
  (create, edit and categorize transactions, move money, and so on). Leave it
  out to stay read-only.

Every setting is in [Configuration](#configuration). To use it from claude.ai
or your phone, see [Remote: Cloudflare Worker](#remote-cloudflare-worker),
which has a one-click Deploy to Cloudflare button.

**ChatGPT or Gemini?** See [Use YNAB with ChatGPT or Gemini](./docs/chatgpt-and-gemini.md):
Antigravity, Gemini CLI, Codex and the ChatGPT desktop app run it locally; ChatGPT and Gemini on the web use your own Cloudflare copy.

**Questions?** The [FAQ](./docs/faq.md) covers where your token goes, what leaves your computer, read-only mode, whether YNAB has its own AI assistant, and how this differs from YNAB's own server.

If this server helps you, a star on GitHub helps others find it. If you'd like to support its development, you can [buy me a coffee](https://buymeacoffee.com/caleblenoir).

### Claude Code plugin

The repository is also a Claude Code plugin marketplace. The plugin holds no
code of its own: it starts the published package with `npx`, pinned to the
latest release (`npx -y ynab-mcp-server@0.13.2`), and each release moves the
pin.

1. Inside Claude Code, run `/plugin marketplace add calebl/ynab-mcp-server`,
   then `/plugin install ynab-mcp-server@ynab-mcp-server`.
2. Enter your YNAB token when Claude Code asks. It is masked as you type and
   kept in Claude Code's credential store, not in a settings file.
3. `/mcp` lists the server as `plugin:ynab-mcp-server:ynab`.

From a shell, the same steps are `claude plugin marketplace add
calebl/ynab-mcp-server` and `claude plugin install
ynab-mcp-server@ynab-mcp-server`; then set the token with
`/plugin configure ynab-mcp-server@ynab-mcp-server` inside Claude Code. Until
the token is set, the server can't read your plan: if it starts without one,
every tool answers that the token is not set and says where to get one.
Optional settings such as `YNAB_PLAN_ID` and `YNAB_READ_ONLY` are read from the
environment Claude Code starts in.
`/plugin uninstall ynab-mcp-server@ynab-mcp-server` removes the plugin and its
stored token.

Claude Code doesn't update plugins from this marketplace by itself: auto-update
is off by default for marketplaces outside Anthropic's own. To update, run
`/plugin`, open **Marketplaces**, select `ynab-mcp-server` and choose
**Update marketplace**, or turn auto-update on in the same menu. From a shell,
run `claude plugin marketplace update ynab-mcp-server`, then
`claude plugin update ynab-mcp-server@ynab-mcp-server`.

## Why this one

**Why this server, and not YNAB's own?** For most people, YNAB's hosted [MCP server](https://api.ynab.com/#mcp-tools) is the simpler pick:
you sign in with YNAB in Claude, ChatGPT or Gemini, with nothing to install. Use this one for what its tool list doesn't show
(a balance forecast, recurring charges found in your history, a year in review, reconciling an account), to run
open-source code yourself, or to try a made-up budget first. It is a community project, **not YNAB's official server**,
and is not affiliated with or endorsed by YNAB ([notice](#not-affiliated-with-ynab)).

[How to use YNAB with Claude, ChatGPT, Gemini or another AI assistant](./docs/ynab-with-ai.md)
compares the two and shows how to connect each app. You can use both. In more
detail, this server is for when you want:

- **Open source and under your control.** MIT licensed, and it runs on your
  own machine with `npx`, or as your own Cloudflare Worker. Your YNAB token
  stays in your environment (or a Worker secret) and goes only to YNAB's API,
  never to the model.
- **Reports built in.** Spending by category or payee with monthly trends,
  cash flow, a balance forecast from your scheduled transactions, detection
  of subscriptions and bills, and a year in review, on top of plans,
  accounts, categories and transactions, plus five ready-made check-ups.
  YNAB's own server gives monthly and per-payee totals, but
  [its tool list](https://api.ynab.com/#mcp-tools) (read 14 December 2026)
  doesn't list a balance forecast or a recurring-charge finder.
- **Any MCP client.** Claude Desktop, Claude Code, Cursor, VS Code or any
  other client that runs MCP servers, locally or, through your Worker,
  remotely. Not tied to one AI vendor.
- **Read-only by default.** The tools that change your plan are not even
  offered to the assistant until you set `YNAB_READ_ONLY=false`, and every tool
  tells the client whether it reads, writes, or can't be undone.
- **Speaks money and names.** Amounts go in and out as plain currency, never
  YNAB's milliunits, and adding a transaction or a category takes names like
  "Ally Checking" or "Groceries", not just IDs.
- **Actively maintained.** A release every week or two since October 2026; see
  the [changelog](./CHANGELOG.md).

## Tools

| Group | Tools |
| --- | --- |
| **Reading** (8) | `ynab_list_plans`, `ynab_plan_summary`, `ynab_list_accounts`, `ynab_list_categories`, `ynab_list_payees`, `ynab_list_months`, `ynab_list_scheduled_transactions`, `ynab_get_transactions` |
| **Reports** (6) | `ynab_spending_by_category`, `ynab_spending_by_payee`, `ynab_cash_flow`, `ynab_balance_forecast`, `ynab_detect_recurring`, `ynab_year_in_review` |
| **Changes** (15, only with `YNAB_READ_ONLY=false`) | `ynab_create_transaction`, `ynab_update_transaction`, `ynab_delete_transaction`, `ynab_bulk_update_transactions`, `ynab_bulk_approve_transactions` (deprecated), `ynab_update_payee`, `ynab_reconcile_account`, `ynab_manage_scheduled_transaction`, `ynab_import_transactions` (deprecated, imports nothing), `ynab_update_category_budget`, `ynab_move_money`, `ynab_auto_assign`, `ynab_create_category`, `ynab_update_category`, `ynab_apply_category_suggestions` |
| **AI category suggestions** (1, opt-in) | `ynab_suggest_categories`, see [Category suggestions](#category-suggestions-optional) |

Where is your balance heading, and what do you pay for on repeat?
[See where your YNAB balance is heading, and every recurring charge](./docs/balance-forecast-and-recurring-charges.md)
shows `ynab_balance_forecast` and `ynab_detect_recurring` answering both on the made-up sample budget.

The server also offers five **check-ups**, MCP prompts that tell the
assistant which tools to call and how to sum up the result:
`monthly-review`, `overspending-check`, `subscription-audit`,
`cash-flow-check` and `spending-trends`. Each of their settings, such as the
month or the account, can be left out, and they only read, so they work in
read-only mode.

Plan-scoped tools take an optional `planId` that falls back to
`YNAB_PLAN_ID`. Optional tool inputs may be `null`; the server treats `null`
the same as omitting that input. All monetary values — in both directions — are
plain currency amounts, never YNAB's milliunits. Reported amounts use the
plan currency's precision (three decimals for currencies such as the Kuwaiti
dinar) and fall back to two decimals if its settings cannot be read; conversion
happens in `src/tools/money.ts`.

<details>
<summary><b>Full tool reference</b>: every input and behaviour</summary>

### Reading

| Tool | What it does |
| --- | --- |
| `ynab_list_plans` | Every plan on the account, with `id`, `name` and the metadata YNAB returns: `last_modified_on`, `first_month`, `last_month`, `date_format` and `currency_format`. Run this first to find a plan ID. |
| `ynab_plan_summary` | A month at a glance: income, budgeted, activity, Ready to Assign, plus categories split into `overspent`, `underfunded` (goal not yet met) and `positive_balance`. Hidden and deleted categories are excluded. `budgetVsActuals: true` adds a `budget_vs_actuals` block: `budgeted`, `activity`, `balance`, `variance` (budgeted plus activity) and `percent_used` (null when nothing was assigned) per category, subtotalled per category group and in `totals`. Credit Card Payments is listed as its own group but left out of `totals`, since its activity is card spending moving in minus payments going out. YNAB's internal Inflow: Ready to Assign category (whose activity is the month's income) is skipped; other internal categories, such as Uncategorized, are listed and counted when they have activity. `goalSummary: true` adds a `goal_summary` block for categories with a goal: `goal_count`, `total_under_funded`, `average_percentage_complete` (categories without a percentage are left out of the average) and `by_goal_type` with a `count` and `under_funded` per goal type. Snoozed goals are skipped there and left out of `underfunded`, as the auto-budget service skips them. |
| `ynab_list_accounts` | Accounts with balances, note, direct-import status (`direct_import_linked`, `direct_import_in_error`) and `last_reconciled_at`. `includeClosedAccounts` to see closed ones. |
| `ynab_list_categories` | Categories grouped by category group, with goal info (type, target, target date, percentage complete, underfunded, cadence). `month` for that month's numbers, `includeHidden` for hidden ones. |
| `ynab_list_payees` | Payees, for resolving payee IDs. |
| `ynab_list_months` | Every plan month since the plan began, with raw income, budgeted, activity, Ready to Assign, age-of-money and note fields. For recent income versus spending, use `ynab_cash_flow`. |
| `ynab_list_scheduled_transactions` | The scheduled transactions set up in YNAB, optionally limited to one `accountId`. Pass `scheduledTransactionId` to fetch just that one; `accountId` is then ignored. For recurring charges found in transaction history, see `ynab_detect_recurring`; for a projected balance, `ynab_balance_forecast`. |
| `ynab_get_transactions` | Transactions optionally filtered to `sinceDate`–`untilDate` (without `sinceDate`, the whole history), a plan `month` (`YYYY-MM-01` or `current`; not combinable with `accountId`/`categoryId`/`payeeId`), by `type` (`all`/`uncategorized`/`unapproved`), and by at most one of `accountId`, `categoryId` or `payeeId` (the first in that order wins). To search, add `payeeContains`, `memoContains` (case-insensitive), `minAmount`/`maxAmount` (ignoring sign) or `direction` (`outflow`/`inflow`/`any`); any search option or `untilDate` adds a `totals` block (`count`, `inflow`, `outflow`, `net`) over every match, including transfers between accounts, and `totalsOnly: true` returns only that. Without `categoryId` or `payeeId`, splits are matched leg by leg and the totals count only the matching legs; with them, rows are matched as YNAB returns them, so a split's parent row in the payee listing counts at its full amount. Imported rows also carry `import_payee_name` (YNAB's cleaned-up payee) and `import_payee_name_original` (the bank's raw text). Rows include `account_id`, `payee_id`, `category_id` and `import_id`. Pass `transactionId` to get just that one transaction; every other filter is ignored and a missing or deleted transaction is an error. Rows come back newest first; `limit` defaults to 100, keeps the most recent rows, and does not affect the totals. |
| `ynab_suggest_categories` | Opt-in, read-only category previews for unapproved, uncategorized ordinary outflows. Deleted and categorized rows are dropped in default mode; approved, reconciled, balance-adjustment, transfer, split, and inflow rows are skipped as applicable. |

### Reporting

In the spending reports, splits are counted through their subtransactions and
transfers between your own accounts are excluded, so they report spending rather
than money movement.

| Tool | What it does |
| --- | --- |
| `ynab_spending_by_category` | Total spend per category over a date range, biggest first, with share of total. Defaults to the last 30 days. With `monthly: true`, each category also gets spend per calendar month, its mean over the full months, and its last full month's change against the earlier full months, over the last `months` months (default 6, at most 24) or from `sinceDate`, which overrides `months`; `untilDate` then defaults to today. Totals are gross outflows, so refunds aren't netted; starting balances and balance adjustments are left out. |
| `ynab_spending_by_payee` | The same, grouped by merchant, including `monthly`. |
| `ynab_cash_flow` | Income vs spending per month with the running net, from YNAB's own monthly totals. Defaults to the last 6 months, the current one included and marked `partial`; `average_monthly_net` averages only the full months among them. |
| `ynab_balance_forecast` | The combined balance of your accounts over the next `days` (default 30, max 365, from today in UTC), projected from scheduled transactions only: starting balance, the scheduled events, the end-of-day running balance, the lowest point and the ending balance. `accountIds` picks the accounts; the default is every open on-budget account. `limit` caps the events (default 100, `0` leaves them out); `event_count`, the running balance, low point and ending balance always cover every event. Transfers between two included accounts (credit card payments too) net to zero; a transfer to an account outside the forecast counts as money leaving, and one from such an account as money arriving. Splits are counted leg by leg. Occurrences whose date has passed but that YNAB hasn't entered yet count on the first day, marked `overdue` with their `scheduled_date` and summarised in `overdue_schedules`. A twice-a-month schedule's second date is approximated as 15 days after the first when YNAB doesn't give it, and marked `approximate`. |
| `ynab_year_in_review` | A year of one plan in one call: income, spending and savings, top categories and payees, best and toughest months, plan against actual, recurring charges, the same period a year earlier, plain-language facts and a share card without amounts or payee names. Any year, including the one still running. At most 16 YNAB requests. See [an example on sample data](./docs/year-in-review-example.md). |
| `ynab_detect_recurring` | Recurring outflows such as subscriptions and bills: a payee's charges of a similar amount at a regular interval (weekly to yearly), with typical amount, yearly cost at the latest amount, next expected date, whether it seems to have stopped, and whether a scheduled transaction has the same payee name. Loan and mortgage payments are transfers, so they are not included, and refunds are not netted. A heuristic; defaults to the last 365 days. |

### Writing

| Tool | What it does |
| --- | --- |
| `ynab_create_transaction` | Creates a transaction. Needs `date`, `amount`, an account (`accountId` or `accountName`) and a payee (`payeeId` or `payeeName`); category optional as `categoryId` or `categoryName`, or `subtransactions` to split it. A credit card payment category is refused, since YNAB would save the transaction uncategorized; on a transfer (paying the card) it is left off and the transfer goes through. |
| `ynab_update_transaction` | Updates any subset of an existing transaction's fields, or splits an unsplit one with `subtransactions`. A `payeeName` alone moves the transaction to that payee (found or created by name). On a split, a new amount, date or category is refused, since YNAB ignores it. |
| `ynab_delete_transaction` | Deletes a transaction. Not undoable. |
| `ynab_update_payee` | Renames a payee. |
| `ynab_reconcile_account` | Reconciles an account against a statement balance. Dry run by default; on a mismatch it changes nothing unless `createAdjustment` is set. The adjustment is categorized to Ready to Assign on a budget account and left uncategorized on a tracking account. |
| `ynab_manage_scheduled_transaction` | Creates, updates or deletes a scheduled transaction with `action`. Create needs `date`, `amount` and an account (`accountId` or `accountName`), with optional `frequency` (default `never`), payee, category, `memo` and `flagColor`; update needs `scheduledTransactionId` and changes only the fields given; delete needs `scheduledTransactionId` and is not undoable. YNAB only accepts a date in the future, at most 5 years ahead, and does not support split scheduled transactions here. |
| `ynab_bulk_approve_transactions` | Approves an array of transaction IDs in one API call, or un-approves them with `approved: false`. Deprecated: use `ynab_bulk_update_transactions` with `approved` instead. It still works, and no removal date is set. |
| `ynab_bulk_update_transactions` | Updates amount, memo, category, payee, cleared, approved or flag on up to 500 transactions in one API call, reporting per-transaction results. Changing the category of a split is rejected per item. |
| `ynab_apply_category_suggestions` | Applies up to 25 explicit category suggestions with refetch and stale-data checks, dry-run support, and a pre-write undo manifest. Never auto-applies or approves transactions. |
| `ynab_update_category_budget` | Sets the total budgeted amount for one category in a month. Not an increment; use `ynab_move_money` to move money between categories. |
| `ynab_create_category` | Creates a category in a group given as `categoryGroupId` or `categoryGroupName`, with an optional `note`, `goalTarget` and `goalTargetDate`. Group names match exactly (case, spacing and a leading emoji ignored); a miss writes nothing and returns the closest names. `createGroupIfMissing: true` creates the group when no group has that name. Refuses a name already used in the group, and never uses a hidden, internal or ambiguous group found by name. |
| `ynab_update_category` | Renames a category, moves it to another existing group, or changes its note or target. Finds it by `categoryId` or `categoryName` (exact match; a miss changes nothing and returns the closest names), hidden categories included; only the fields passed change, and `note: ""` clears the note. |
| `ynab_import_transactions` | Deprecated: imports nothing. YNAB deprecated the API call behind it and now imports transactions on linked accounts by itself, so this tool no longer calls YNAB and only says so. It will be removed in a following release; use `ynab_get_transactions` to see what YNAB imported. |
| `ynab_move_money` | Moves budgeted money between two categories in a month, for covering overspending. |
| `ynab_auto_assign` | Spreads Ready to Assign over categories with unmet monthly goals, largest shortfall first. `dryRun` to preview, `maxTotal` to cap it. |

YNAB's API cannot hide, delete or reorder categories or groups, so those still happen in the YNAB app.

#### Names instead of IDs

`ynab_create_transaction` and `ynab_manage_scheduled_transaction` accept
`accountName` and `categoryName` and match them loosely against the plan, so
"ally checking" finds *Ally Checking*. Closed accounts and hidden categories are
never matched. If a name is ambiguous or unrecognised the call fails and names
the near misses rather than guessing, and successful calls echo back
`matchedAccount` / `matchedCategory` so a wrong guess is visible.

Three read tools take account names too: `ynab_balance_forecast` in `accountIds`
(a list, or one name as plain text), and `ynab_get_transactions` and
`ynab_list_scheduled_transactions` in `accountId`. A value equal to an
account's ID always wins, and the reply says which account a name was taken
to mean.

#### Split transactions

`ynab_create_transaction` and `ynab_update_transaction` split a transaction
across categories when given `subtransactions`: two or more entries of
`{ amount, category_name, payee_name, memo }`, the same shape
`ynab_get_transactions` returns for a split. Amounts are in dollars and must add
up to the transaction amount exactly (on update, the new `amount` if given,
otherwise the current one); categories go on the splits, not on the parent.
Split category names are matched like `categoryName` and echoed back as
`matchedSplitCategories`.

YNAB cannot change the splits of a transaction that is already split, so
`ynab_update_transaction` refuses rather than silently dropping the change.
Delete and recreate the transaction to re-split it.

#### Writes that can half-succeed

YNAB has no endpoint for moving money between categories, so `ynab_move_money`
rewrites both categories' budgeted amounts in two calls. It takes from the
source first, so a failure in between leaves the money in Ready to Assign rather
than double-counted. When that happens the response sets `partial: true` and
carries a `recovery` line with the original amount to restore. `ynab_auto_assign`
behaves the same way: on failure it reports which categories were already funded
and which were left alone.

`ynab_reconcile_account` with `createAdjustment` creates the adjustment first,
then marks transactions reconciled. If the second step fails the response sets
`partial: true` and names the adjustment; running the same call again finds no
difference and only finishes the reconciliation. If creating the adjustment
fails, it re-reads the account and marks nothing reconciled. If the balance now
matches the statement the adjustment was likely created; otherwise the outcome is
reported as unknown, so check YNAB or run a dry run before retrying.

Tools never throw at the protocol level. Failures come back as an MCP error
result (`isError: true`) with `{ "success": false, "error": "..." }` in the
text content, so a failed write is never mistaken for a successful one.

#### Tool annotations

Every tool advertises MCP annotations (`readOnlyHint`, `destructiveHint`,
`idempotentHint`, `openWorldHint`) alongside its schema. Tools that change
neither YNAB nor the Worker's service state are `readOnlyHint: true`; among the
YNAB writing tools, only `ynab_delete_transaction` and
`ynab_manage_scheduled_transaction` (whose `delete` action cannot be undone) set
`destructiveHint: true`.
A client may use these hints to decide which calls need a confirmation prompt.

#### `cleared` and `flagColor`

`ynab_create_transaction`, `ynab_update_transaction` and
`ynab_bulk_update_transactions` accept `cleared` as
one of `cleared`, `uncleared`, or `reconciled`. They and
`ynab_manage_scheduled_transaction` accept `flagColor` as one of `red`,
`orange`, `yellow`, `green`, `blue`, `purple`, or `""` to clear an existing
flag.

</details>

### Category suggestions (optional)

An opt-in, read-only preview that proposes categories for uncategorized
transactions from your plan's own history first, and only then from a
third-party model. Off by default; applying a suggestion is always a separate,
explicit step.

<details>
<summary>How it works, what it sends, and how to turn it on</summary>

`ynab_apply_category_suggestions` is a separate write tool that is available
without enabling the TypeSafe preview. Provide up to 25 explicit
`transaction_id`, `category_id`, and `expected_content_fingerprint` rows. The
tool refetches each transaction and rejects stale or ineligible changes; a retry
whose category is already applied is a no-op. It supports validation-only dry
runs and returns a pre-write undo manifest, but does not perform the undo. It
never auto-applies suggestions, calls TypeSafe, or approves transactions.

`ynab_suggest_categories` is off by default. To expose it, set both an
operator-owned `TYPESAFE_API_KEY` and `YNAB_AI_CATEGORIZATION=true`, then restart
the server. The API key is read from the environment (or a Worker secret), never
from a tool argument. Omit `transactionIds`, pass `null`, or pass an empty
array to fetch unapproved transactions and retain only uncategorized rows;
provide IDs to inspect only those transactions. In default mode, the tool
checks every retained row for deterministic eligibility and then applies
`limit` to the first eligible outflows in YNAB's returned order. Skipped rows
do not consume the limit.

This tool sends the transactions it can't place from your own history to
TypeSafe's hosted model. To keep your transactions away from any hosted model,
leave it off and run the server with a model on your own computer: see
[Using a local model](./docs/local-models.md).

The tool is a dry-run preview: it never writes to YNAB, approves a transaction,
or changes the behavior of `ynab_update_transaction`. It first handles exact
facts in code—dropping deleted rows and handling approved or reconciled rows,
YNAB balance adjustments, transfers, splits, inflows, existing categories, and
hidden/internal categories. In default mode, `transactions` contains only the
eligible rows inspected, `transaction_count` is that row count, and
`eligible_transaction_count` reports all eligible rows available before the
limit. The top-level `skipped` object reports `total_count` and a `count` plus
`transaction_ids` for each reason: `skipped_approved`, `skipped_reconciled`,
`skipped_balance_adjustment`, `skipped_transfer`, `skipped_split`,
`skipped_inflow`, and `skipped_already_categorized`. With explicit
`transactionIds`, every non-deleted fetched row remains an individual result,
including rows carrying a `skipped_*` status; deleted rows are omitted.
Payee history uses the latest 12 months, capped at 50 qualifying rows. When the
payee has no qualifying rows with the same payee ID, history falls back to rows
from payees with a similar name: after Unicode NFC normalization, lowercasing,
and removing everything except letters and numbers, one name begins the other
and the shorter is at least six characters, so a truncated bank payee such as
"Better Bl" draws on "Better Blend" history. Each history summary reports
`match` (`payee`, `similar_payee_name`, or `null`) and
`matched_payee_names`.

Each eligible row is then routed in this order, and `source` names the step
that answered:

1. **Exact-payee history (`history_rule`).** When at least one qualifying row
   has the same payee ID and every such row uses the same still-eligible
   category, that category is `suggested`. When those rows disagree, the row is
   `needs_review` and proposes the most recently used category, with the
   others as `top_alternatives` carrying their `history_count`. No model call is
   made for either case.
2. **Personal prior (`personal_prior`).** A naive-Bayes classifier is trained
   for each request on the plan's own categorized ordinary outflows from the
   same 12-month history, using payee and bank-import name tokens, the account,
   and a coarse amount bucket. It is used when history contains categorized
   rows across at least two categories; a single-category prior cannot rank
   alternatives. Name tokens never seen in training are ignored rather than
   scored. When its top category reaches probability 0.9, the row is
   `suggested` without a model call. The probability is reported under
   `personal_prior.ranking`, never as `model_confidence`. Below 0.9 the prior
   only ranks: its top three appear on the model's row for comparison.
3. **Model (`jev`).** Every remaining row goes to TypeSafe's pinned
   `jev-1.13.0` System One model in batches of ten. A model answer is a ranked
   shortlist, never a suggestion: every answer that names a category is
   `needs_review`, while an explicit model abstention is `left_uncategorized`.
   The pinned model's stored review threshold is therefore 0; thresholds stay
   model-specific because confidence scales differ between models.

Similar-name history is never a rule; when a row reaches the model, it is
included as suggestive evidence. The history summary's `reference_category_id` is the category a
proposal is compared with: the most recently used one for exact-payee history,
and the plurality for similar-name history. A similar-name disagreement is
reported as `conflict` but does not change the status, because a prefix match
does not establish merchant identity. Every inspected eligible row includes a
status, source, content fingerprint, proposed category, model confidence and
winning probability (model rows only), up to three alternatives, the history
summary, and the personal-prior ranking where one was computed. The response's
`thresholds` object reports the values in force, and `personal_prior` reports
how many rows trained the prior and whether it was available for routing.
Applying a suggestion remains a separate, explicit human decision using
`ynab_apply_category_suggestions` (or the general `ynab_update_transaction`
tool).

Why this order: households file payees their own way, such as restaurants
under a groceries category or clinics under a savings category. A
general-purpose model cannot know that, but the plan's own history encodes it.
On real household history, history rules and the personal prior were much more
accurate than a model on the same rows. The model's high-confidence answers
were wrong far more often than on synthetic fixtures, which is why they are
review-only. To evaluate your own plan, or a local model, see
[Evaluating categorization and local decision models](./docs/local-decision-model.md).

Enabling this feature sends the transaction's display payee, imported/original
payee, memo, amount, date, and account name/type/on-budget status, plus visible
category group and category names, to **TypeSafe as a third-party processor**.
For model-bound rows with similar-name matches, it also sends the matched payee
names and per-category key, group, name, and count. When
`YNAB_AI_TYPICAL_PAYEES=true`, each model request also lists up to eight of each
category's most frequent payee names from the last 12 months
(`typical_payees`), and the response sets
`typical_payees_sent: true`. This makes the model noticeably more accurate on a
household's own filing habits, but it discloses aggregated payee history, so it
is off by default. It does not send YNAB UUIDs, balances, goals,
approval/cleared state, or raw transaction history. Rows answered by history or
the personal prior are never sent. TypeSafe's published
Jev 1.13 price at the time of this release is **$0.042 per million input tokens;
output tokens are free**. The tool returns preflight estimates, actual token
usage, and projected cost on each run
and refuses requests over its per-call token/cost ceilings. Pricing and
provider limits can change; check <https://docs.typesafe.ai/models>.

The prototype is intentionally narrow and not default-on. Its original
98.3% exact-label, 98.9% top-three, and 60/60 expected-abstention results came
from 40 synthetic, single-evaluator fixtures, not a production accuracy claim.
Real household history is much harder, as described above.

</details>

## Other ways to run it

The Quick start runs the server on your own machine as a child process of your
MCP client (stdio). It only works on that machine while it is running. Two
other entry points ship in the same package and repository:

- **Self-hosted streamable HTTP**, for a container or your own reverse proxy
  or MCP gateway.
- **Remote Cloudflare Worker**, behind a sign-in of your choice, so it works
  from claude.ai, the Claude mobile app or any MCP client that supports remote
  servers, with your computer switched off. The Worker can also run an optional
  scheduled [auto-budget service](./DEPLOY.md#auto-budget-service-optional)
  that records what it would categorize, approve and assign without changing
  your plan, and delivers spending alerts.

### Self-hosted: streamable HTTP

To run the server in a container or behind your own reverse proxy or MCP
gateway, start the HTTP entry point instead of the stdio one.

> **It does no authentication of its own.** Anyone who can reach `/mcp` uses
> your YNAB token with every tool you expose, including the write tools
> if you set `YNAB_READ_ONLY=false`. It listens on `127.0.0.1` unless you set
> `YNAB_MCP_HOST`; only widen that on a private network or behind a proxy
> that authenticates callers. For a hosted endpoint with sign-in built in,
> use the Worker below.

On this machine only, in a clone of this repository:

```sh
npm install
npm run build
YNAB_API_TOKEN=your-token npm run start:http
```

Outside a checkout, name the package as well as the command, so npm never
looks up a package called `ynab-mcp-server-http`:

```sh
YNAB_API_TOKEN=your-token npx --package ynab-mcp-server ynab-mcp-server-http
```

In a container, where it must listen on every interface, leave it read-only
(the default) unless whatever sits in front of it authenticates callers:

```sh
YNAB_API_TOKEN=your-token YNAB_MCP_HOST=0.0.0.0 PORT=3000 node dist/http.js
```

It serves stateless [streamable HTTP](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports#streamable-http)
at `POST /mcp` and a health check at `GET /healthz`, with the same tools and
environment variables as the stdio server. It holds one YNAB client for the
life of the process, so the plan-settings cache is shared across requests.
Bound to a non-loopback address with the write tools on, it prints a warning
at startup.

To stop a web page reaching it through DNS rebinding, `/mcp` refuses with a
403 any request that carries an `Origin` header not listed in
`YNAB_MCP_ALLOWED_ORIGINS`. Browsers always send `Origin` on a POST;
gateways and server-side MCP clients do not, so they are unaffected. While it
listens on a loopback address it also refuses any request whose `Host` is not
`localhost`, `127.0.0.1` or `[::1]`.

A reverse proxy on the same machine usually forwards the client's `Host`
(Caddy and Traefik by default, nginx with `proxy_set_header Host $host`), which
that check refuses with `403 Host not allowed`. Either have the proxy send the
upstream address as `Host` (Caddy: `header_up Host {upstream_hostport}`;
nginx's default `$proxy_host` already does), or list the public hostname in
`YNAB_MCP_ALLOWED_HOSTS`.

### Remote: Cloudflare Worker

The stdio server above cannot be reached from a phone. To use these tools from
claude.ai, the Claude mobile app, or another MCP client that supports remote
servers, deploy `src/worker/` to Cloudflare Workers and add its `/mcp` URL to
the client. The Worker is not tied to Claude.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/calebl/ynab-mcp-server)

The quickest way is the button: follow the five steps in
[Deploy to Cloudflare](./docs/deploy-to-cloudflare.md). It puts your own copy
of the server on your Cloudflare account, with GitHub sign-in and the write
tools off, in about ten minutes.

The manual route gives you every option. [DEPLOY.md](./DEPLOY.md) has the
full walk through; the shape of it:

1. Copy `wrangler.example.jsonc` to the git-ignored `wrangler.jsonc`, remove
   the optional placeholder `AUTOBUDGET_DB` block unless you are configuring
   the [auto-budget service](./DEPLOY.md#auto-budget-service-optional), and
   run `npx wrangler login`
2. Set up one of the two sign-ins below
3. Use `npx wrangler secret put` for `YNAB_API_TOKEN`, and optionally
   `YNAB_PLAN_ID`. `TYPESAFE_API_KEY` is optional too, needed only for
   [category suggestions](./DEPLOY.md#3-set-deployment-values-and-secrets)
4. Run `npm run deploy`
5. Add `https://<host>/mcp` to your MCP client, for example as a custom
   connector in claude.ai, and complete the sign-in it opens

#### Sign-in: Cloudflare Access

For a Cloudflare account that uses Access. Access signs the client in at
Cloudflare's edge, so no GitHub OAuth app or `OAUTH_KV` namespace is needed.
Full steps: [Cloudflare Access](./DEPLOY.md#cloudflare-access).

1. Remove the `kv_namespaces` block from `wrangler.jsonc`, and deploy once
   so the Worker exists
2. Create an Access application for the Worker with an Allow policy for your
   email and Managed OAuth on, listing each client's callback URI, with
   `npm run cf-access` ([setup script](./DEPLOY.md#setup-script)) or in the
   dashboard
3. Use `npx wrangler secret put` for `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`,
   and `CF_ACCESS_ALLOWED_EMAIL`, and leave `ALLOWED_REDIRECT_URIS` unset

#### Sign-in: GitHub

The Worker runs its own OAuth flow with GitHub as the identity provider.
Full steps: [GitHub sign-in](./DEPLOY.md#github-sign-in).

1. Create the `OAUTH_KV` namespace and put its ID in `wrangler.jsonc`
2. `npm run deploy` once to learn your `*.workers.dev` hostname
3. Create a GitHub OAuth app whose callback is `https://<host>/callback`
4. Use `npx wrangler secret put` for `ALLOWED_GITHUB_LOGIN`,
   `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET`

#### Who may connect

The YNAB token stays a Worker secret and never reaches the client. The sign-in
controls **who may connect** to the remote Worker; the YNAB Personal Access
Token controls **which YNAB account it reaches**. They answer different
questions, and neither substitutes for the other. The Worker uses one
server-wide YNAB token, so anyone admitted through the sign-in reaches the
deployer's YNAB account, money, and every plan available to that token—not
their own YNAB account.
`ynab_list_plans` lists all of those plans, and a caller-supplied `planId`
overrides the optional `YNAB_PLAN_ID` default. This matters because the tool
set can create and delete transactions—an unauthenticated endpoint would grant
access to those plans to anyone who found the URL. Each sign-in admits one
account:

- **Cloudflare Access** admits only `CF_ACCESS_ALLOWED_EMAIL`; the Access
  application's allowed redirect URIs decide which clients can connect. See
  [Cloudflare Access](./DEPLOY.md#cloudflare-access) for its configuration and
  client compatibility notes.
- **GitHub** admits only `ALLOWED_GITHUB_LOGIN`. Each sign-in shows an approval
  page naming the client and callback address, and `ALLOWED_REDIRECT_URIS` can
  restrict clients to exact callbacks. See
  [Approving MCP clients](./DEPLOY.md#approving-mcp-clients).

Any MCP client that supports remote servers with OAuth can connect, for
example Claude, ChatGPT connectors, Claude Code, or the MCP Inspector.

## Configuration

Only `YNAB_API_TOKEN` is required (none at all in sample mode). Rows marked *HTTP server only* or
*Worker only* matter only for those ways of running it; Worker-specific
settings are in [DEPLOY.md](./DEPLOY.md).

| Variable | Required | Purpose |
| --- | --- | --- |
| `YNAB_API_TOKEN` | yes | Personal Access Token used for every API call |
| `YNAB_PLAN_ID` | no | Default plan, so tools can omit `planId`. Find it with `ynab_list_plans`. |
| `TYPESAFE_API_KEY` | no | Operator-owned TypeSafe credential. Required, but not sufficient, to enable category suggestions. |
| `YNAB_AI_CATEGORIZATION` | no | Set to `"true"` together with `TYPESAFE_API_KEY` to expose the opt-in suggestion tool. |
| `YNAB_AI_TYPICAL_PAYEES` | no | Set to `"true"` to send each category's most frequent payee names from the last 12 months with each model request. Off by default because it discloses aggregated payee history to TypeSafe. |
| `YNAB_SAMPLE_DATA` | no | stdio server only; the HTTP server refuses to start with it. `"true"` (or `1`, `yes`, `on`), like the `--sample` flag, serves a made-up sample plan instead of YNAB: no token needed, any token set is ignored, YNAB is never called, and write tools refuse. See [Try it with sample data](#try-it-with-sample-data-no-ynab-account). |
| `YNAB_READ_ONLY` | no | Read-only by default: tools that write to YNAB are registered only when this is `"false"` (case-insensitive; surrounding whitespace is ignored). Unset, empty or any other value leaves them out, in the stdio server, the HTTP server and the Worker. |
| `YNAB_HIDE_STAR_LINE` | no | stdio and HTTP servers. When they start, they write one line to stderr asking for a GitHub star; `"true"` (or `1`, `yes`, `on`) leaves it out. It never goes to stdout, a tool result or the assistant. |
| `YNAB_MCP_HOST`, `PORT` | no | HTTP server only. Address and port to listen on; default `127.0.0.1` and `3000`. |
| `YNAB_MCP_ALLOWED_ORIGINS` | no | HTTP server only. Comma-separated browser origins allowed to call `/mcp` (e.g. `https://app.example.com`). Each entry is reduced to scheme, host and port, so a trailing slash is ignored. Empty by default, which refuses every request that carries an `Origin` header. |
| `YNAB_MCP_ALLOWED_HOSTS` | no | HTTP server only. Comma-separated extra `Host` hostnames accepted while listening on a loopback address, for a reverse proxy on the same machine that forwards the client's `Host` (e.g. `mcp.example.com`). |
| `ALLOWED_GITHUB_LOGIN` | no | Worker only. The single GitHub login allowed through [GitHub sign-in](./DEPLOY.md#github-sign-in). Required for GitHub sign-in. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | no | Worker only. The GitHub OAuth app's credentials. Required for GitHub sign-in. |
| `ALLOWED_REDIRECT_URIS` | no | Worker only. Exact OAuth callback URIs that GitHub sign-in may deliver grants to. See [Restricting redirects](./DEPLOY.md#restricting-redirects-optional). Must be unset with Cloudflare Access. |
| `CF_ACCESS_TEAM_DOMAIN` | no | Worker only. Your Cloudflare Access team domain (`<team>.cloudflareaccess.com`). Setting any `CF_ACCESS_*` value replaces GitHub sign-in with [Cloudflare Access](./DEPLOY.md#cloudflare-access), which needs all three. |
| `CF_ACCESS_AUD` | no | Worker only. The Access application's Audience (AUD) tag. |
| `CF_ACCESS_ALLOWED_EMAIL` | no | Worker only. The single email allowed through Access. Any other identity, including a service token, is refused. |

## Why not YNAB OAuth?

YNAB OAuth is deliberately not supported. Its token exchange requires a client
secret even with PKCE; an open-source package cannot ship a secret, so a local
package cannot honestly implement the authorization-code flow
([OAuth application requirements](https://api.ynab.com/#oauth-applications)).
The only secretless flow YNAB documents is the implicit grant, which expires in
two hours with no refresh
([OAuth application requirements](https://api.ynab.com/#oauth-applications)).
YNAB recommends a Personal Access Token for an individual accessing their own
account
([Personal Access Tokens](https://api.ynab.com/#personal-access-tokens)).

The server is read-only unless you opt in: every YNAB write tool is left out
of the tool list until you set `YNAB_READ_ONLY` to `"false"`. Keeping it
read-only is worth considering for a connector you will mostly use on a phone.

## Development

```bash
npm install            # install dependencies (run this first)
npm run build          # compile to dist/
npm run watch          # rebuild on change
npm test               # vitest (watch mode)
npm run test:run       # vitest, single run
npm run test:coverage  # coverage report
npm run typecheck      # typecheck both the node and Worker targets
npm run debug          # build, then open the MCP inspector
npm run dev:worker     # run the Worker locally with wrangler
npm run deploy         # deploy the Worker to Cloudflare
```

The server talks to the YNAB API through the official
[`ynab` SDK](https://github.com/ynab/ynab-sdk-js). Every entry point (stdio,
HTTP and the Worker) registers the same tools from `src/registry.ts`.

`dist/` is a build artifact and is not tracked in git; `npm run build` regenerates it.

To try your checkout in an MCP client, build it and point the client at the
built file instead of `npx`: `"command": "node"` with
`"args": ["/absolute/path/to/ynab-mcp-server/dist/index.js"]`.

To check raw YNAB API responses directly when a tool's output looks wrong, run
the standalone scripts in `debugging/` with `YNAB_API_TOKEN` set in your shell:
`YNAB_API_TOKEN=your-token node debugging/getBudgetMonth.js <planId>` prints the
current month's active categories, and
`YNAB_API_TOKEN=your-token node debugging/getCategory.js <planId> <categoryId>`
prints a single category's details. Redact any category names and amounts before
pasting their output into an issue.

### Releasing

Follow [RELEASING.md](./RELEASING.md) for the full, ordered release steps, including the one-time npm Trusted Publisher setup.

### Adding a tool

Each tool is a self-contained module in `src/tools/` exporting `name`,
`description`, `inputSchema` (a Zod shape) and `execute(input, api)`. See
the [ynab-tool-development skill](./.agents/skills/ynab-tool-development/SKILL.md)
for the full template, then add the module to the `tools` array in
`src/registry.ts` and write a test in `src/tests/`. Registering it there serves
it from all four entry points (the stdio server, the HTTP server, the Worker and
the public demo Worker); mark `writes: true` if the tool changes data, which is
what `YNAB_READ_ONLY` filters on. A read tool must also work in sample mode,
which answers only the YNAB routes `src/sample/sampleApi.ts` serves.

Useful references:
- YNAB SDK types: `node_modules/ynab/dist/index.d.ts`
- YNAB OpenAPI spec: <https://api.ynab.com/papi/open_api_spec.yaml>

## Contributing

Pull requests are welcome. For a new tool or a larger change, please open an
issue first so we can agree on the scope. [CONTRIBUTING.md](./CONTRIBUTING.md)
has the details, and security problems are reported privately as
[SECURITY.md](./SECURITY.md) says.

1. Fork the repository and create a branch from `main`.
2. Make your change and add or update tests in `src/tests/`. New tools follow
   the pattern in [Adding a tool](#adding-a-tool).
3. Run `npm run test:run` and `npm run typecheck`.
4. Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
   for commit messages and the pull request title.
5. Open a pull request against `main`.

Every pull request runs the test suite on Node.js 22, 24 and 26 and receives an
automated code review. Both checks must pass and review conversations must be
resolved before the pull request can be merged.

## Contributors

Thank you to everyone who has improved this server with code, docs and fixes:

- [@alogrek0](https://github.com/alogrek0): creating and editing categories ([#89](https://github.com/calebl/ynab-mcp-server/pull/89), carried in [#132](https://github.com/calebl/ynab-mcp-server/pull/132))
- [@anhnt256](https://github.com/anhnt256): moved the release steps into RELEASING.md ([#161](https://github.com/calebl/ynab-mcp-server/pull/161))
- [@bobbyhyam](https://github.com/bobbyhyam): the streamable-HTTP entry point for self-hosting, and transactions newest first ([#108](https://github.com/calebl/ynab-mcp-server/pull/108), [#109](https://github.com/calebl/ynab-mcp-server/pull/109))
- [@calclavia](https://github.com/calclavia): the Dockerfile and the first deployment config ([#2](https://github.com/calebl/ynab-mcp-server/pull/2))
- [@dhiyafaris](https://github.com/dhiyafaris): tests for the calendar helpers behind the balance forecast and the recurring-charge finder ([#169](https://github.com/calebl/ynab-mcp-server/pull/169))
- [@dyndragon](https://github.com/dyndragon): the balance forecast, the recurring-charge finder, monthly spending breakdowns, budget versus actuals, and transaction search with totals ([#79](https://github.com/calebl/ynab-mcp-server/pull/79), [#84](https://github.com/calebl/ynab-mcp-server/pull/84), [#85](https://github.com/calebl/ynab-mcp-server/pull/85), [#86](https://github.com/calebl/ynab-mcp-server/pull/86), [#87](https://github.com/calebl/ynab-mcp-server/pull/87), [#88](https://github.com/calebl/ynab-mcp-server/pull/88))
- [@effectustasi](https://github.com/effectustasi): a fix so that applying category suggestions refuses balance adjustments and transfers ([#130](https://github.com/calebl/ynab-mcp-server/pull/130))
- [@fdatoo](https://github.com/fdatoo): fixes from their fork for credit card payment categories and for starting balances counted as spending
- [@grandcamel](https://github.com/grandcamel): the tools for accounts, categories, payees, months, scheduled transactions and bulk edits ([#18](https://github.com/calebl/ynab-mcp-server/pull/18))
- [@ianthebeard](https://github.com/ianthebeard): the shared tool registry, the Cloudflare Worker, the money-movement and reporting tools, and the calendar reminder ([#38](https://github.com/calebl/ynab-mcp-server/pull/38))
- [@issmirnov](https://github.com/issmirnov): fixes from their fork for transactions older than a year and for changing a transaction's payee by name
- [@jdmadison](https://github.com/jdmadison): spotting the mismatch in the `cleared` and `flagColor` inputs ([#27](https://github.com/calebl/ynab-mcp-server/pull/27), fixed in [#46](https://github.com/calebl/ynab-mcp-server/pull/46))
- [@jebakishore509-sys](https://github.com/jebakishore509-sys): fixes to the debugging scripts, and their steps under Development ([#171](https://github.com/calebl/ynab-mcp-server/pull/171))
- [@LandonSchropp](https://github.com/LandonSchropp): sign-in with Cloudflare Access for the Worker ([#104](https://github.com/calebl/ynab-mcp-server/pull/104))
- [@lwsinclair](https://github.com/lwsinclair): the MseeP.ai badge ([#12](https://github.com/calebl/ynab-mcp-server/pull/12))
- [@m-roberts](https://github.com/m-roberts): a fix to an environment variable's spelling ([#3](https://github.com/calebl/ynab-mcp-server/pull/3))
- [@mattcoleanderson](https://github.com/mattcoleanderson): the fix that makes the local server honor read-only mode ([#55](https://github.com/calebl/ynab-mcp-server/pull/55), carried in [#66](https://github.com/calebl/ynab-mcp-server/pull/66))
- [@matthauck](https://github.com/matthauck): split transactions ([#54](https://github.com/calebl/ynab-mcp-server/pull/54))
- [@nils-friedrichs](https://github.com/nils-friedrichs): a fix for a broken badge ([#35](https://github.com/calebl/ynab-mcp-server/pull/35))
- [@PirateIncognito](https://github.com/PirateIncognito): import payee names on transactions ([#119](https://github.com/calebl/ynab-mcp-server/pull/119))
- [@punkpeye](https://github.com/punkpeye): the Glama directory badge ([#1](https://github.com/calebl/ynab-mcp-server/pull/1))
- [@securityvoid](https://github.com/securityvoid): account reconciliation and payee renames, transaction lookup and bulk updates, creating and editing categories, goal fields and plan details ([#122](https://github.com/calebl/ynab-mcp-server/pull/122), [#123](https://github.com/calebl/ynab-mcp-server/pull/123), [#124](https://github.com/calebl/ynab-mcp-server/pull/124), [#125](https://github.com/calebl/ynab-mcp-server/pull/125), [#126](https://github.com/calebl/ynab-mcp-server/pull/126), [#128](https://github.com/calebl/ynab-mcp-server/pull/128), [#132](https://github.com/calebl/ynab-mcp-server/pull/132))
- [@yashgupta-11](https://github.com/yashgupta-11): a fix for YNAB errors with an empty error field

Want to join them? The issues labelled [good first issue](https://github.com/calebl/ynab-mcp-server/labels/good%20first%20issue) are small, self-contained starting points, and [Contributing](#contributing) has the steps.

## Listed on

<a href="https://glama.ai/mcp/servers/@calebl/ynab-mcp-server">
  <img width="380" height="200" src="https://glama.ai/mcp/servers/@calebl/ynab-mcp-server/badge" alt="YNAB Server MCP server" />
</a>

[![LightNow](https://lightnow.ai/badge/io.github.calebl/ynab-mcp-server)](https://lightnow.ai/servers/io.github.calebl/ynab-mcp-server)

## Compatibility

`budgetId` and `YNAB_BUDGET_ID` are deprecated but still
accepted; there is no removal date. Use `planId` and `YNAB_PLAN_ID` for new
integrations.

## License

See [LICENSE](./LICENSE).

## Star History

[![Star History Chart](https://api.star-history.com/chart?repos=calebl/ynab-mcp-server&type=date&legend=top-left)](https://www.star-history.com/?repos=calebl%2Fynab-mcp-server&type=date&legend=top-left)

## Not affiliated with YNAB

We are not affiliated, associated, or in any way officially connected with
YNAB or any of its subsidiaries or affiliates. The official YNAB website can
be found at [https://www.ynab.com](https://www.ynab.com).

The names YNAB and You Need A Budget, as well as related names, tradenames,
marks, trademarks, emblems, and images are registered trademarks of YNAB.
