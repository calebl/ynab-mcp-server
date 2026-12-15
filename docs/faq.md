# Frequently asked questions

Short answers to what people ask first about ynab-mcp-server. Each one links
to the page with the details. Checked against this repository's code on
14 December 2026.

- [Is this YNAB's official MCP server?](#is-this-ynabs-official-mcp-server)
- [Does YNAB have an AI assistant?](#does-ynab-have-an-ai-assistant)
- [Can ChatGPT read my YNAB budget?](#can-chatgpt-read-my-ynab-budget)
- [How is it different from YNAB's own MCP server?](#how-is-it-different-from-ynabs-own-mcp-server)
- [Where is my YNAB token kept, and what can it do?](#where-is-my-ynab-token-kept-and-what-can-it-do)
- [What data leaves my computer, and to whom?](#what-data-leaves-my-computer-and-to-whom)
- [Can the assistant change my budget?](#can-the-assistant-change-my-budget)
- [Can I try it without a YNAB account?](#can-i-try-it-without-a-ynab-account)
- [Which apps does it work with?](#which-apps-does-it-work-with)
- [Does it work with a local model?](#does-it-work-with-a-local-model)
- [AI models are bad at arithmetic. Can I trust the numbers?](#ai-models-are-bad-at-arithmetic-can-i-trust-the-numbers)
- [What about prompt injection?](#what-about-prompt-injection)
- [What does it cost?](#what-does-it-cost)
- [How do I report a bug or contribute?](#how-do-i-report-a-bug-or-contribute)

## Is this YNAB's official MCP server?

No. It is a community project, MIT licensed, and it is not affiliated with,
endorsed by or supported by YNAB. YNAB runs its own hosted MCP server; see the
next questions. The full notice is [at the end of this page](#not-affiliated-with-ynab).

## Does YNAB have an AI assistant?

YNAB has an official MCP server, which connects your YNAB account to an AI
assistant you already use. YNAB hosts it at `https://api.ynab.com/mcp`, and
[YNAB's API documentation](https://api.ynab.com/#mcp-tools) (read
13 December 2026) lists Claude (with Claude Code), ChatGPT (with Codex) and
Gemini (with Antigravity) as the apps it supports. You sign in with your YNAB
account and choose read-only or read-and-write access as you connect.

This repository is a different thing: an independent, open-source MCP server,
not made by YNAB, that you run yourself on your own computer or your own
Cloudflare account. It starts read-only, and can change your budget only once
you set `YNAB_READ_ONLY=false`. You can use either, or both:
[how they differ](#how-is-it-different-from-ynabs-own-mcp-server).

## Can ChatGPT read my YNAB budget?

Yes, two ways. YNAB's own MCP server lists ChatGPT as a supported app; you
sign in with your YNAB account. Or use this server: the ChatGPT desktop app
and Codex run it on your own computer, and ChatGPT on the web connects to your
own copy on Cloudflare. [Use YNAB with ChatGPT or Gemini](./chatgpt-and-gemini.md)
has the steps for each, from OpenAI's own docs; they haven't been tried end to
end with a real account. Gemini, Antigravity and Gemini CLI are on the same
page, and [YNAB with Claude, ChatGPT, Gemini or another AI assistant](./ynab-with-ai.md)
covers Claude too.

## How is it different from YNAB's own MCP server?

YNAB's server is hosted by YNAB: you sign in with your YNAB account and pick
read-only or read-and-write as you connect. Its tool list has monthly totals
and per-payee totals, but doesn't list a balance forecast or a recurring-charge
finder. This server is open source and you run it yourself, with `npx` on your
own computer or as your own Cloudflare Worker. It adds a balance forecast from
your scheduled transactions and finds subscriptions and bills in your history.
It also has a year in review, reconciles accounts and deletes transactions,
and has a sample mode with no YNAB account; YNAB's pages list none of these.
YNAB's server lists things this one has no tool for: hiding categories,
snoozing targets, editing category groups and guides YNAB wrote for tasks such
as a monthly review. If you just want to ask about your budget in Claude,
ChatGPT or Gemini, YNAB's server is the simpler start, and you can use both.
[YNAB with Claude, ChatGPT, Gemini or another AI assistant](./ynab-with-ai.md) compares
the two, from YNAB's own pages, and says when to pick each.

## Where is my YNAB token kept, and what can it do?

It stays in your settings: the `env` block of your app's MCP config, Claude
Code's credential store if you use the plugin, or a Worker secret on
Cloudflare. The server sends it only to YNAB's API, at `api.ynab.com`. The
tools never return it, so it never reaches the model. A YNAB Personal Access
Token can read and change everything in your account, and it can't be limited
to reading, which is why the server's own read-only mode matters. Revoke it
any time in YNAB under **Account Settings → Developer Settings**. [Why a token, not YNAB's OAuth](../README.md#why-not-ynab-oauth).

## What data leaves my computer, and to whom?

The server itself talks to YNAB's API and nothing else, and it has no telemetry.
The one exception is opt-in: [category suggestions](../README.md#category-suggestions-optional)
send transactions your own history can't place to TypeSafe's hosted model, only
when you set both `TYPESAFE_API_KEY` and `YNAB_AI_CATEGORIZATION=true`. What the
tools return (balances, payees, memos) becomes part of your chat, so it goes to
your AI company, as it would with any connector. Only a
[local model](#does-it-work-with-a-local-model) keeps the chat on your
computer. On your own Cloudflare Worker, requests pass through Cloudflare. Unless
you use Cloudflare Access, you sign in through GitHub, which sees the sign-in
but no budget data, and tells the Worker only your username and name. The
optional alerts and reminders in [DEPLOY.md](../DEPLOY.md) send data to
Pushover or Google Calendar only if you set them up.

## Can the assistant change my budget?

Not unless you turn that on. It is read-only by default: the 15 tools that
change your plan aren't even offered to the assistant until you set
`YNAB_READ_ONLY` to `false` (any case). With writes on, every tool tells your
app whether it reads, writes or can't be undone, so keep your app's approval
prompt on. Deleting a transaction can't be undone.
[Writing tools](../README.md#writing).

## Can I try it without a YNAB account?

Yes, from version 0.13.0: `npx -y ynab-mcp-server --sample` (or
`YNAB_SAMPLE_DATA=true`) answers from a made-up plan of about 13 months that is
built into the package. It needs no token, ignores one that is set, and never
calls YNAB. The write tools are listed but refuse, and every answer says the
data is made up. [Try it with sample data](../README.md#try-it-with-sample-data-no-ynab-account).

## Which apps does it work with?

Any app that runs MCP servers. Claude Code and Claude Desktop take one line or
one config entry ([Quick start](../README.md#quick-start)); Cursor and VS Code
use the same entry. For claude.ai on the web or Claude's phone app, deploy your
own copy to Cloudflare ([Deploy to Cloudflare](./deploy-to-cloudflare.md)).
ChatGPT, Gemini, Codex, Antigravity and Gemini CLI have a guide,
[Use YNAB with ChatGPT or Gemini](./chatgpt-and-gemini.md), built from each
app's own docs, but not yet tried end to end with a real account.

## Does it work with a local model?

Yes, slowly, and it was tested only on made-up data. With Ollama on a 4-core
computer with no GPU, the best of four small models tried, Qwen3 4B, got 3 of 7 answers
right, and an answer took about 4½ minutes. Your questions and the model's
answers stay on your computer; the server still fetches your budget from YNAB.
[Using a local model](./local-models.md) has the setup, the results and what
was seen leaving the machine.

## AI models are bad at arithmetic. Can I trust the numbers?

The reports do the arithmetic in code. Spending by category or payee, cash
flow, the balance forecast, recurring charges and the year in review hand the
model totals, trends and averages, not raw transactions to add up. Amounts go
in and out as plain currency, never YNAB's milliunits. Sums the model works out
itself can still be wrong, so check those. [Reports](../README.md#reporting).

## What about prompt injection?

The server doesn't filter text that comes from YNAB: payee names and memos
reach the model as they are. In the default read-only mode there is no tool
that changes your YNAB data for such text to trigger; on a Worker with
auto-budget set up, two tools still change the Worker's own state: one pauses
the service, one refreshes its stored copy of your plan from YNAB. With
writes on, your app's approval prompt is the guard. If your app also has a tool that can send data
out, such as web fetch or email, the server can't stop a model from being
steered into using it.

## What does it cost?

The server is free (MIT). You need your own YNAB subscription and whatever AI
app you use. A Cloudflare Worker for one person should fit within Cloudflare's
free plan. Category suggestions, if you turn them on, are billed by TypeSafe to
your own key; the tool shows the cost of each run and refuses a call projected
over $0.01.

## How do I report a bug or contribute?

Open an [issue](https://github.com/calebl/ynab-mcp-server/issues/new/choose),
and never paste your YNAB token in it. Report security problems privately, as
[SECURITY.md](../SECURITY.md) says. Pull requests are welcome:
[CONTRIBUTING.md](../CONTRIBUTING.md) has the setup, the tests, and issues
labelled `good first issue`.

## Not affiliated with YNAB

We are not affiliated, associated, or in any way officially connected with
YNAB or any of its subsidiaries or affiliates. The official YNAB website can be
found at [https://www.ynab.com](https://www.ynab.com).

The names YNAB and You Need A Budget, as well as related names, tradenames,
marks, trademarks, emblems, and images are registered trademarks of YNAB.
