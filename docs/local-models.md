# Using a local model

You can ask questions about your budget with a model that runs on your own
computer, so the conversation never goes to an AI company. The server is the
same one you would use with Claude: only the chat app and the model change.

This page is the setup that was tested, with what it can and can't do, and
what leaves your machine. Two steps were not run as written, because the test
machine couldn't reach Ollama's website: installing Ollama (step 1) and
downloading the model with `ollama pull` (step 3).

## What was tested

On 12 and 13 December 2026, on Linux (4 CPU cores, 16 GB of memory, no GPU):

- [Ollama](https://ollama.com) 0.40.22 to run the model: the Linux program
  from Ollama's official Docker image, started by hand with `ollama serve`;
- [`ollmcp`](https://github.com/jonigl/mcp-client-for-ollama) 0.35.1, an
  open-source terminal chat app for Ollama that can use MCP servers;
- `ynab-mcp-server` 0.12.0 from npm, in its default read-only mode, and for
  the later runs noted below a development build that takes account names, a
  change released in 0.13.0. Neither offered `ynab_year_in_review`, which came
  in 0.13.0, so the model saw 13 tools, not today's 14. The model runs were
  not repeated on 0.13.0 or later;
- the model Qwen3 4B Instruct 2507 (Q4_K_M), imported into Ollama from a
  GGUF file (see the note under "Which models work").

No YNAB account was used. The server ran unchanged, but its requests to the
YNAB API were answered by a stand-in serving a made-up budget, so the answers
below are about sample data.

## Set it up

You need a YNAB personal access token (YNAB: **Account Settings** →
**Developer Settings** → **New Token**), [Node.js](https://nodejs.org) 22, or
24 or newer, and Python 3.11 or newer.

1. **Install Ollama** from [ollama.com/download](https://ollama.com/download).

2. **Give the model room for the tool list.** On 0.12.0 the server's
   read-only tools and a question took about 4,000 tokens before any answer,
   and Ollama's default context on a machine without a large GPU is 4,096
   tokens. With that default the first tool call fit, but the next turn,
   carrying the tool's result, was refused: `request (5135 tokens) exceeds the
   available context size (4096 tokens)`. The tool list is longer now: on
   14 December 2026 the read-only tool list the server sends measured about
   38,200 characters, against about 29,600 on 0.12.0, so expect roughly 5,000
   tokens before the first answer. That figure is scaled from the size of the
   list, not counted by a model, so the default 4,096 tokens is likely too
   small even for the first question. Give Ollama a bigger context, and turn its
   cloud features off (see [What leaves your computer](#what-leaves-your-computer)).

   After installing, Ollama is usually already running: as a background
   service on Linux, or as the desktop app on Mac and Windows. Running
   `ollama serve` a second time then fails ("address already in use"), so
   change the copy that is running:

   - **Desktop app (Mac, Windows):** in Ollama's settings, set **Context
     length** to 16k or more, and switch **Cloud** off.
   - **Linux service:** run `sudo systemctl edit ollama.service`, add these
     lines, then restart it with `sudo systemctl daemon-reload` and
     `sudo systemctl restart ollama`:

     ```ini
     [Service]
     Environment="OLLAMA_CONTEXT_LENGTH=16384"
     Environment="OLLAMA_NO_CLOUD=1"
     ```

     The service runs as its own `ollama` user, so a `~/.ollama/server.json`
     in your home folder does not reach it.
   - **Not running** (for example, Ollama unpacked by hand, as in the test):
     start it yourself, and leave that terminal open:

     ```sh
     OLLAMA_CONTEXT_LENGTH=16384 OLLAMA_NO_CLOUD=1 ollama serve
     ```

   Ollama's log should then say `Ollama cloud disabled: true` (on Linux:
   `journalctl -u ollama`). Only the last of these three ways was tested here;
   the other two follow Ollama's own documentation.

3. **Download the model** (not run here; see above):

   ```sh
   ollama pull qwen3:4b-instruct-2507-q4_K_M
   ```

4. **Install the server and the chat app:**

   ```sh
   npm install -g ynab-mcp-server
   pipx install ollmcp       # or: pip install ollmcp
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

   It lists the YNAB tools it found (14 from 0.13.0 on). Ask a question in
   plain words. Before each tool call it shows the tool and its arguments and
   asks you to approve it; type `y`.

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

| Model (Q4_K_M), and its name in Ollama's library | Spending trend | Recurring costs | Checking dip |
| --- | --- | --- | --- |
| Qwen3 4B Instruct 2507, `qwen3:4b-instruct-2507-q4_K_M` | right, 2 of 2 | right, 1 of 2 | wrong, 0 of 3 |
| Qwen2.5 7B, `qwen2.5:7b` | wrong | right | wrong |
| Qwen3 1.7B, `qwen3:1.7b` | wrong | wrong | wrong |
| Llama 3.2 3B, `llama3.2:3b` | wrong | not asked | not asked |

The checking column was run on 0.12.0, before the server took account names.
Once `ynab_balance_forecast` accepted a name such as `"checking"` (in a
development build of what became 0.13.0), the same
question, asked three more times, got checking's real low point ($450.27 on
22 December in the sample budget) from Qwen3 4B every time, and from Qwen3
1.7B in its one run. The models still judged the number oddly: Qwen3 4B said
a $450 low was nothing to worry about, and once gave the wrong payday.

**Use Qwen3 4B Instruct 2507, and check its answers.** It got 3 of its 7
answers right, the most of any model tried, and beat the larger Qwen2.5 7B
(1 of 3). It was the only one to get the spending question right. Its
mistakes:

- **Questions about one account.** Asked whether *checking* would run low, it
  either asked the forecast for an account called `checking` (the server
  then wanted an ID and refused it), or ran the forecast over all accounts
  together and reported that total as the checking balance. In the sample
  budget, checking alone drops to about $450 before payday; the model said it
  would stay above $1,700. The forecast now takes the account's name, which
  fixed this in every run since. In two of those runs it sent the name as
  plain text rather than a list and had to try again; the server now takes
  that too. Still check that the answer names the account you meant.
- **Placeholder values.** Sometimes it sent the literal text `YNAB_PLAN_ID` as
  the plan, and the server answered "Plan not found". Setting `YNAB_PLAN_ID`
  in step 5 did not prevent this. The server now reads that text as your
  default plan when `YNAB_PLAN_ID` is set, and otherwise says to pick a plan
  from `ynab_list_plans`.
- **Its own arithmetic.** Totals the server computes are exact; sums the model
  works out itself can be wrong. In one answer it added up phone and
  subscriptions as $1,352.88 a year; the real figure was $1,337.52. The same
  answer, scored right above for its list, put the subscriptions at
  "~$200/year"; they add up to $557.52.

The weaker models failed in plainer ways: Qwen3 1.7B sent `YNAB_PLAN_ID`
as the plan in both calls it made; Llama 3.2 3B sent numbers and true/false values as
text, which the server rejects, and repeated the call until the chat app's
limit of 7 tool calls stopped it; Qwen2.5 7B answered the spending question
from the wrong report and the wrong year. (Llama got no further questions
after it hit that limit.)

None of the models came from Ollama's library, which the test machine
couldn't reach. Each was imported with `ollama create` from a Q4_K_M GGUF file
in Docker Hub's `ai/` catalogue. The names above are what Ollama's library
calls these models; its builds were not compared with the files tested, and
may behave slightly differently.

## What leaves your computer

In short: your questions and the model's answers stay on your computer. The
server still fetches your budget from YNAB over the internet, as it does with
any chat app.

What was observed, by recording every network connection each program opened
during the test sessions (about two hours in all, with Ollama's cloud features
off; with them on, only Ollama's start-up was recorded):

| Program | Talked to | What that means for you |
| --- | --- | --- |
| The model (Ollama) | only the chat app, on your own computer | Questions, your budget data and answers never left the machine. |
| `ynab-mcp-server` | `api.ynab.com` only (every request it made was addressed there) | With a real token it sends that token and downloads your budget from YNAB, over HTTPS. YNAB already holds this data. |
| Ollama itself | `ollama.com`, twice at start-up, with default settings; nothing with cloud features off | Background requests, made at start-up before any chat. |
| `ollmcp` | `pypi.org`, once at each start | It checks for a newer version of itself. No chat content is sent. |

Not observed, but in Ollama's source code: with default settings, Ollama
fetches a list of recommended models from `ollama.com` at start-up and then
about every four hours for as long as it runs. Turning cloud features off, as
in step 2, stops this. Downloading a model with `ollama pull` fetches it from
Ollama's servers, and the desktop app also checks `ollama.com` for updates to
itself.

Things to keep it that way:

- Leave the server read-only (the default). The model can then look but not
  change anything in YNAB.
- Turn Ollama's cloud features off (step 2).
- Keep `ynab_suggest_categories` off: don't set `TYPESAFE_API_KEY` or
  `YNAB_AI_CATEGORIZATION`. That tool sends uncategorized transactions to
  TypeSafe's hosted model.
- Approve each tool call. `ollmcp` asks by default; leave that on.
- `ollmcp` keeps logs of the server's messages in `~/.config/ollmcp/logs/`, and
  Ollama keeps its own logs. They stay on your disk.

Not verified: macOS and Windows, the Ollama desktop app, and a real YNAB
account. The test checked where connections went, not what was inside the
encrypted ones; the descriptions of Ollama's and `ollmcp`'s requests come from
their source code.

## Other chat apps

Any app that runs local models and can start a "stdio" MCP server can use the
same `command` and `env` as step 5. LM Studio, for example, reads the same
`mcpServers` block from its `mcp.json`. Only the setup above was tested; with
another app, check that it sends the tool list to the model (some cap the
context or the number of tools) and that it asks before each tool call.
