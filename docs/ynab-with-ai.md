# How to use YNAB with Claude, ChatGPT, Gemini or another AI assistant

You can ask an AI assistant, such as Claude, ChatGPT or Gemini, about your
[YNAB](https://www.ynab.com) budget in plain English, through
[MCP](https://modelcontextprotocol.io), the standard way AI apps connect to
other services. There are two ways to do it:

- **YNAB's own MCP server**, which YNAB hosts. You sign in with your YNAB
  account, and there is nothing to install or run.
- **An open-source MCP server you run yourself**, such as
  **ynab-mcp-server**, the one in this repository. You give it a YNAB
  Personal Access Token, and it runs on your own computer or on your own
  Cloudflare account.

This page compares the two, then shows how to connect each assistant.

> **Not YNAB's server.** ynab-mcp-server is a community project. It is not
> affiliated with, endorsed by or supported by YNAB. See the
> [notice](#not-affiliated-with-ynab) at the end of this page.

Checked on 13 December 2026 against this repository's code and YNAB's own
pages: its [help page on its MCP server](https://support.ynab.com/en_us/mcp-S1wvNaXAMe)
and the [MCP section of its API documentation](https://api.ynab.com/#mcp-tools).
Everything this page says about YNAB's server comes from those two pages. If
they change, they are right and this page is out of date.

## YNAB's server or this one?

**Start with YNAB's own server if** you use Claude, ChatGPT or Gemini and
want the quickest setup, on the web or your phone. You sign in with YNAB,
pick a default plan, and choose read-only or read-and-write access as you
connect. There is no token to create and nothing to host. Follow
[YNAB's help page](https://support.ynab.com/en_us/mcp-S1wvNaXAMe).

**Use this one if** you want any of these:

- **To run it yourself.** It runs on your own computer, started with `npx`,
  or as your own copy on Cloudflare. It is MIT licensed, so you can read
  every line it runs and change it.
- **To try it before you connect your budget.** Sample mode (`--sample`)
  answers from a made-up plan built into the package, with no YNAB account
  and no token. See [Try it without a YNAB account](#try-it-without-a-ynab-account).
- **A balance forecast and a list of what you pay on repeat.** Besides
  spending by category or payee with month-by-month trends, cash flow and a
  year in review, it projects your balance from your scheduled transactions
  and finds subscriptions and bills in your transaction history. YNAB's tool
  list for its server has monthly totals, per-category history and per-payee
  totals, but doesn't list a balance forecast or a recurring-charge finder.
  [See both on sample figures](./balance-forecast-and-recurring-charges.md).
- **An assistant YNAB doesn't name.** It works in Cursor, VS Code and any
  other app that runs MCP servers, as well as Claude, ChatGPT and Gemini.
  YNAB's API documentation names Claude (including Claude Code), ChatGPT
  (including Codex) and Gemini (including Antigravity) as the apps it supports.

YNAB's server also does things this one doesn't. Its tool list can hide
categories, which YNAB's public API doesn't allow, so this server can't, and
it can snooze targets and offer guides YNAB wrote for tasks such as a monthly
review. You can connect both at once.

| | YNAB's own server | ynab-mcp-server (this repository) |
| --- | --- | --- |
| Who runs it | YNAB, at `https://api.ynab.com/mcp` | You: on your computer, in a container, or on your own Cloudflare account |
| Signing in | Your YNAB login (OAuth); YNAB says your credentials aren't shared with the AI app | A YNAB [Personal Access Token](https://api.ynab.com/#personal-access-tokens) you create; it stays in your settings or a Worker secret and goes only to YNAB's API, never to the model ([why not YNAB's OAuth](../README.md#why-not-ynab-oauth)) |
| Read-only | You choose read-only or read-and-write when you connect; a read-only connection gets only the read tools | Read-only unless you set `YNAB_READ_ONLY=false`; until then the tools that change your plan aren't offered at all |
| Plans | Plans you own, including ones you share through YNAB Together, not plans someone else owns and shares with you | Every plan your token can reach |
| Apps | Claude, ChatGPT and Gemini, as YNAB lists them | Any MCP client; claude.ai, ChatGPT and Gemini on the web through your own Cloudflare copy |
| Without a YNAB account | No: you sign in with YNAB | Sample mode, on made-up data |
| Source code | YNAB's pages don't mention it | [This repository](https://github.com/calebl/ynab-mcp-server), MIT |
| Requests | YNAB's API limit of 200 an hour applies to each connection | The same limit, 200 an hour per token |

Either way, what the assistant reads about your budget goes to the AI
company as part of your chat, under its privacy terms. Running the server
yourself keeps the token and the connection in your hands; it doesn't keep
your budget out of the chat. YNAB's help page has more on this, including
each app's training and history settings.

## Connect your assistant

Each path below uses this server. For YNAB's own server, follow
[YNAB's help page](https://support.ynab.com/en_us/mcp-S1wvNaXAMe) instead.

Every path with your own budget needs a YNAB **Personal Access Token**: in
YNAB, open **Account Settings → Developer Settings → New Token**, and copy it.
The paths that run on your computer also need [Node.js](https://nodejs.org)
22 or 24+. To try it first on made-up data, see
[Try it without a YNAB account](#try-it-without-a-ynab-account).

| You use | How this server connects | Steps |
| --- | --- | --- |
| Claude Code | On your computer | [Quick start](../README.md#quick-start), one command, or the Claude Code plugin |
| Claude Desktop | On your computer | [Quick start](../README.md#quick-start), a settings entry |
| claude.ai on the web, or the Claude phone app | Your own copy on Cloudflare | [Deploy to Cloudflare](./deploy-to-cloudflare.md), about ten minutes |
| ChatGPT desktop app or Codex | On your computer | [ChatGPT desktop app or Codex](./chatgpt-and-gemini.md#chatgpt-desktop-app-or-codex) |
| ChatGPT on the web | Your own copy on Cloudflare | [ChatGPT on the web](./chatgpt-and-gemini.md#chatgpt-on-the-web) |
| Antigravity or Gemini CLI | On your computer | [Antigravity](./chatgpt-and-gemini.md#antigravity-cli-app-or-ide), [Gemini CLI](./chatgpt-and-gemini.md#gemini-cli) |
| Gemini on the web or phone | Your own copy on Cloudflare | [Gemini on the web and phone](./chatgpt-and-gemini.md#gemini-on-the-web-and-phone) |
| Cursor, VS Code or another MCP client | On your computer | [Quick start](../README.md#quick-start), under "Cursor, VS Code and other MCP clients" |
| Your own server, container or MCP gateway | Streamable HTTP, behind your own sign-in | [Self-hosted: streamable HTTP](../README.md#self-hosted-streamable-http) |

### Claude

**Claude Code**, in one line:

```bash
claude mcp add ynab -s user -e YNAB_API_TOKEN=your-token -- npx -y ynab-mcp-server
```

Then start a new Claude Code session and ask *"What are my YNAB plans?"*

**Claude Desktop**: open **Settings → Developer → Edit Config**, add this, and
restart Claude:

```json
{
  "mcpServers": {
    "ynab": {
      "command": "npx",
      "args": ["-y", "ynab-mcp-server"],
      "env": { "YNAB_API_TOKEN": "your-token" }
    }
  }
}
```

**claude.ai and the Claude phone app** can't start a program on your
computer, so they need a server at a public address. Deploy your own copy
with [Deploy to Cloudflare](./deploy-to-cloudflare.md), which gives it GitHub
sign-in so only you can connect. Then, in claude.ai, open **Customize →
Connectors → Add custom connector**, paste your copy's address (it ends in
`/mcp`) and sign in. The connector then works in the phone app too. The full
manual route, with every option, is in [DEPLOY.md](../DEPLOY.md).

In Claude Code and Claude Desktop, this server also offers five ready-made
check-ups (monthly review, overspending check, subscription audit, cash-flow
check and spending trends), in the / menu of Claude Code and the + menu of
Claude Desktop.

### ChatGPT and Gemini

[Use YNAB with ChatGPT or Gemini](./chatgpt-and-gemini.md) has the steps for
each app: the ChatGPT desktop app, Codex, Antigravity and Gemini CLI run this
server on your computer, and ChatGPT and Gemini on the web use your own copy
on Cloudflare.

### Other MCP clients

Any app that runs local (stdio) MCP servers can start this one with the
command `npx -y ynab-mcp-server` and `YNAB_API_TOKEN` in its environment. The
[Quick start](../README.md#quick-start) has the exact settings for Cursor and
VS Code. Apps that only connect to remote servers need your own copy on
Cloudflare, as for claude.ai above.

## Try it without a YNAB account

Add `--sample` and the server answers from a made-up plan built into the
package: about 13 months of paychecks, bills, subscriptions and everyday
spending. It needs no YNAB account and no token, and sends nothing to YNAB.
The tools that would change data are listed but refuse, and every answer
says the figures are made up. Sample mode needs version 0.13.0 or newer
(`npx -y` fetches the newest).

```bash
claude mcp add ynab-sample -s user -- npx -y ynab-mcp-server --sample
```

The README's [sample data section](../README.md#try-it-with-sample-data-no-ynab-account)
has the same for Claude Desktop and other apps, and how to switch to your own
budget afterwards.

To try it from claude.ai or ChatGPT on the web, the
[public demo](./public-demo.md) serves the same made-up plan as a small
Cloudflare Worker with no sign-in, which you deploy to a free Cloudflare
account of your own, then add as a custom connector in claude.ai or, on
ChatGPT Pro, Business or Enterprise/Edu, a custom MCP server in ChatGPT
([ChatGPT steps](./chatgpt-and-gemini.md#try-it-in-chatgpt-on-sample-data));
on Free, Go or Plus, use the local sample mode above instead.
It is for the sample plan only, never for a real budget.

## What you can ask

- "Which categories am I overspent in this month, and what's left in Ready to Assign?"
- "How much did I spend on dining out each month this year, and is it going up?"
- "What subscriptions and bills am I paying, and what do they cost me a year?"
- "Will my checking account dip below $500 in the next 30 days?"
- "Give me my 2026 budget year in review." ([an example on sample data](./year-in-review-example.md))
- With changes turned on: "Move $50 from Groceries to Dining Out."

Every tool is listed in the README's [Tools](../README.md#tools) section.

## Not affiliated with YNAB

We are not affiliated, associated, or in any way officially connected with
YNAB or any of its subsidiaries or affiliates. The official YNAB website can be
found at [https://www.ynab.com](https://www.ynab.com).

The names YNAB and You Need A Budget, as well as related names, tradenames,
marks, trademarks, emblems, and images are registered trademarks of YNAB.

This project is not affiliated with Anthropic, OpenAI or Google either.
