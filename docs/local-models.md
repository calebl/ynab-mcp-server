# Using a local model

You can ask questions about your budget with a model that runs on your own
computer, so the conversation never goes to an AI company. The server is the
same one you would use with Claude: only the chat app and the model change.

This page is the setup that was tested end to end, step by step, with what it
can and can't do, and exactly what leaves your machine.

## What was tested

On 12 and 13 December 2026, on Linux (4 CPU cores, 16 GB of memory, no GPU):

- [Ollama](https://ollama.com) 0.40.22 to run the model;
- [`ollmcp`](https://github.com/jonigl/mcp-client-for-ollama) 0.35.1, an
  open-source terminal chat app for Ollama that can use MCP servers;
- `ynab-mcp-server` 0.12.0 from npm, in its default read-only mode;
- the model Qwen3 4B Instruct 2507 (Q4_K_M, a 2.5 GB download).

No YNAB account was used. The server ran unchanged, but its requests to the
YNAB API were answered by a stand-in serving a made-up budget, so the answers
below are about sample data. Everything else ran as it would for you.

## Set it up

You need a YNAB personal access token (YNAB: **Account Settings** →
**Developer Settings** → **New Token**), [Node.js](https://nodejs.org) 22 or
newer, and Python 3.11 or newer.

1. **Install Ollama** from [ollama.com/download](https://ollama.com/download).

2. **Give the model room for the tool list.** The server's 13 read-only
   tools and a question take about 4,000 tokens before any answer, and
   Ollama's default context on a machine without a large GPU is 4,096 tokens.
   With that default the first tool call fit, but the next turn, carrying the
   tool's result, was refused: `request (5135 tokens) exceeds the available
   context size (4096 tokens)`. Start Ollama with a bigger context, and with
   its own cloud features off:

   ```sh
   OLLAMA_CONTEXT_LENGTH=16384 OLLAMA_NO_CLOUD=1 ollama serve
   ```

   If you use the Ollama desktop app instead of `ollama serve`, set the
   context length in its settings (not tested here).

3. **Download the model** (in a second terminal):

   ```sh
   ollama pull qwen3:4b-instruct-2507-q4_K_M
   ```

4. **Install the server and the chat app:**

   ```sh
   npm install -g ynab-mcp-server
   pip install ollmcp        # or: pipx install ollmcp
   ```

   Installing the server once, rather than starting it with `npx`, means
   nothing is fetched from npm each time it starts.

5. **Tell the chat app about the server.** Save this as `ynab-local.json`, with
   your own token:

   ```json
   {
     "mcpServers": {
       "ynab": {
         "command": "ynab-mcp-server",
         "env": {
           "YNAB_API_TOKEN": "your-token"
         }
       }
     }
   }
   ```

   Add `"YNAB_PLAN_ID": "your-plan-id"` to `env` if you have more than one
   plan. Leave out `YNAB_READ_ONLY`, so the server stays read-only, and leave
   out `TYPESAFE_API_KEY` and `YNAB_AI_CATEGORIZATION` (see the privacy notes
   below).

6. **Start chatting:**

   ```sh
   ollmcp -j ynab-local.json -m qwen3:4b-instruct-2507-q4_K_M
   ```

   It lists the 13 YNAB tools it found. Ask a question in plain words. Before
   each tool call it shows the tool and its arguments and asks you to approve
   it; type `y`.

## What it looked like

The first question, as the model and the server handled it (Qwen3 4B, sample
data):

> **You:** How much have I spent on groceries and dining out in each of the
> last three months? Is either going up?
>
> *The model calls* `ynab_spending_by_category` *with* `{"monthly": true, "months": 3}`
> *and you approve it.*
>
> **Model:** … **Groceries** — total spent (3 months): $1,360.22; October 2026:
> $539.73; November 2026: $664.77; December 2026: $155.72 … change compared
> to the earlier full month: **+23.17%** … **Dining out** — total $648.05 …
> **+63.89%** … Yes, both groceries and dining out have increased.

Every figure in that answer is the server's own, copied correctly. The model
took about 4½ minutes on this CPU-only machine, most of it writing the answer
at 2 to 4 tokens (pieces of words) a second. A recent laptop with a GPU or Apple silicon should be
much faster, but that was not measured here.

## Which models work

Each model got the same three questions about the sample budget: spending
by category with trends, recurring costs per year, and whether the checking
account dips before the next paycheck. "Right" means it called a fitting tool
and its answer matched what the tool returned.

| Model, as named in Ollama | Download | Spending trend | Recurring costs | Checking dip |
| --- | --- | --- | --- | --- |
| `qwen3:4b-instruct-2507-q4_K_M` | 2.5 GB | right, 2 of 2 | right, 1 of 2 | wrong, 0 of 3 |
| `qwen2.5:7b` | 4.7 GB | wrong | right | wrong |
| `qwen3:1.7b` | 1.1 GB | wrong | wrong | wrong |
| `llama3.2:3b` | 2.0 GB | wrong | not asked | not asked |

**Use Qwen3 4B Instruct 2507.** It was the smallest model that answered from
the reports reliably, and it beat the larger Qwen2.5 7B. Even so, expect
mistakes, and check anything you act on:

- **Questions about one account.** Asked whether *checking* would run low, it
  either asked the forecast for an account called `checking` (the server
  wants an ID and refused it), or ran the forecast over all accounts together
  and reported that total as the checking balance. In the sample budget,
  checking alone drops to about $450 before payday; the model said it would
  stay above $1,700. Ask about all accounts, or list your accounts first and
  name the one you mean.
- **Placeholder values.** Sometimes it sent the literal text `YNAB_PLAN_ID` as
  the plan, and the server answered "Plan not found". Setting `YNAB_PLAN_ID`
  in step 5 did not prevent this.
- **Its own arithmetic.** Totals the server computes are exact; sums the model
  works out itself can be wrong. In one answer it added up phone and
  subscriptions as $1,352.88 a year; the real figure was $1,337.52.

The weaker models failed in plainer ways: Qwen3 1.7B sent `YNAB_PLAN_ID`
as the plan in both calls it made; Llama 3.2 3B sent numbers and true/false values as
text, which the server rejects, and repeated the call until the chat app's
limit of 7 tool calls stopped it; Qwen2.5 7B answered the spending question
from the wrong report and the wrong year. (Llama got no further questions
after it hit that limit.)

Models were imported from the same GGUF weights that Ollama's library offers
under these names, as Ollama's own download site was not reachable from the
test machine; Ollama's library builds may differ slightly.

## What leaves your computer

In short: your questions and the model's answers stay on your computer. The
server still fetches your budget from YNAB over the internet, as it does with
any chat app.

What was observed, by recording every network connection each program opened
during the test sessions (about two hours in all):

| Program | Talked to | What that means for you |
| --- | --- | --- |
| The model (Ollama) | only the chat app, on your own computer | Questions, your budget data and answers never left the machine. |
| `ynab-mcp-server` | `api.ynab.com` only (every request it made was addressed there) | With a real token it sends that token and downloads your budget from YNAB, over HTTPS. YNAB already holds this data. |
| Ollama itself | `ollama.com`, twice at start-up, by default | Background requests for its model catalogue and cloud features, made at start-up before any chat. With `OLLAMA_NO_CLOUD=1`, it made none. Downloading a model also contacts Ollama's servers, once. |
| `ollmcp` | `pypi.org`, once at each start | It checks for a newer version of itself. No chat content is sent. |

Things to keep it that way:

- Leave the server read-only (the default). The model can then look but not
  change anything in YNAB.
- Keep `ynab_suggest_categories` off: don't set `TYPESAFE_API_KEY` or
  `YNAB_AI_CATEGORIZATION`. That tool sends uncategorized transactions to
  TypeSafe's hosted model.
- Approve each tool call. `ollmcp` asks by default; leave that on.
- `ollmcp` keeps logs of the server's messages in `~/.config/ollmcp/logs/`, and
  Ollama keeps its own logs. They stay on your disk.

Not verified: macOS and Windows, the Ollama desktop app, and a real YNAB
account. The test checked where connections went, not what was inside the
encrypted ones; the descriptions of Ollama's and `ollmcp`'s requests come from
Ollama's log and `ollmcp`'s source code.

## Other chat apps

Any app that runs local models and can start a "stdio" MCP server can use the
same `command` and `env` as step 5. LM Studio, for example, reads the same
`mcpServers` block from its `mcp.json`. Only the setup above was tested; with
another app, check that it sends the tool list to the model (some cap the
context or the number of tools) and that it asks before each tool call.
