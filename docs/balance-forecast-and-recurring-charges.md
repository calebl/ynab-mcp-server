# See where your YNAB balance is heading, and every recurring charge

YNAB asks you to plan with the money you have, not money you hope to get.
Two questions still come up: will my checking account dip too low before
payday, and what am I paying for on repeat? This open-source MCP server lets
an AI assistant such as Claude answer both from your YNAB data. It doesn't
forecast income you haven't scheduled: it projects only the scheduled
transactions already in your plan, and it reads your past transactions to
find the charges that repeat.

ynab-mcp-server is a community project, not affiliated with, endorsed by or
supported by YNAB ([notice](#not-affiliated-with-ynab)).

## Where your balance is heading

Ask: "Will my checking account dip below $500 in the next 30 days?"

The `ynab_balance_forecast` tool walks your scheduled transactions forward,
day by day, from today's balance. It returns each scheduled transaction, the
running balance, the lowest point and its date, and the balance at the end.
By default it looks 30 days ahead (up to 365) across every open on-budget
account, or only the accounts you name, such as "checking".

On the made-up sample budget, on 14 December 2026, it answered:

| Date | What | Checking after |
|---|---|---|
| 14 Dec | Starting balance | $1,840.27 |
| 20 Dec | Card payment | $990.27 |
| 23 Dec | Car insurance | **$450.27, the lowest point** |
| 25 Dec | Payday | $2,900.27 |
| 1 Jan | Rent | $1,250.27 |
| 2 Jan | To savings | $1,050.27 |
| 8 Jan | Power bill and payday | $3,402.27 |
| 13 Jan | End of the 30 days | $3,402.27 |

What it can't see: anything you haven't scheduled in YNAB. It says so in
every answer.

## Every recurring charge, scheduled or not

Ask: "What am I paying for on repeat, and what does it cost a year?"

The `ynab_detect_recurring` tool reads your transactions from the last 365
days and finds payees that charge a similar amount at a steady rhythm, on at
least three different dates. For each one it gives how often, the usual
amount, the yearly cost, when the next charge is likely, whether it seems to
have stopped, and whether a scheduled transaction in YNAB has the same payee.

On the same sample budget it found 10 recurring charges. The 9 still active
come to about $23,371 a year, most of it rent. Five of the 10 were never
scheduled in the plan:

| Payee (made up) | Usual amount | A year | Note |
|---|---|---|---|
| StreamBox | $15.49 | $185.88 | |
| Daily Ledger News | $12.00 | $144.00 | |
| TuneWave Music | $10.99 | $131.88 | |
| PuzzleDaily | $4.99 | $59.88 | seems to have stopped |
| CloudVault Storage | $2.99 | $35.88 | |

The server does the arithmetic, so the assistant reads totals instead of
adding up rows. It is a heuristic: check what it finds before you cancel
anything. Loan and credit card payments are transfers, so it leaves them out.

## Try it on a made-up budget first

No YNAB account or token needed. With Node.js installed:

- Claude Code: `claude mcp add ynab-sample -s user -- npx -y ynab-mcp-server --sample`
- Claude Desktop, in `claude_desktop_config.json`:
  `"ynab-sample": { "command": "npx", "args": ["-y", "ynab-mcp-server", "--sample"] }`
- Any other MCP app: run `npx -y ynab-mcp-server --sample`.

Every answer says the data is made up, and nothing can be changed. The
sample's dates move with today, so your figures will differ from the tables
above. More in the README's
[Try it with sample data](../README.md#try-it-with-sample-data-no-ynab-account).

## Use it with your own budget

Create a personal access token in YNAB (Account Settings, Developer Settings)
and give it to the server as `YNAB_API_TOKEN`. The [README](../README.md)
shows the setup for Claude Desktop, Claude Code, VS Code and other apps. The
server is read-only unless you set `YNAB_READ_ONLY=false`, and the token is
never shown to the model. What the tools return about your budget does go to
the AI company that runs your assistant, as with any assistant.

## And YNAB's own MCP server?

YNAB launched its own hosted MCP server on 19 November 2026. For everyday
questions it is the simpler pick: it's official, you sign in with YNAB in
Claude, ChatGPT or Gemini, and there is nothing to install. Its
[tool list](https://api.ynab.com/#mcp-tools) (read 14 December 2026) shows
monthly totals, per-payee totals and scheduled transactions; it doesn't list
a balance forecast or a recurring-charge finder. You can use both side by
side. [How to use YNAB with Claude, ChatGPT, Gemini or another AI assistant](./ynab-with-ai.md)
compares the two.

## Not affiliated with YNAB

We are not affiliated, associated, or in any way officially connected with
YNAB or any of its subsidiaries or affiliates. The official YNAB website can be
found at [https://www.ynab.com](https://www.ynab.com).

The names YNAB and You Need A Budget, as well as related names, tradenames,
marks, trademarks, emblems, and images are registered trademarks of YNAB.
